import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { buildApp } from '../../src/app.js'
import { testDatabase } from '../fixtures/database.js'
import { copyAccount, market, limit, orderCount, portfolio, submit } from '../fixtures/orders.js'

const db = testDatabase()
const apps = [buildApp(db), buildApp(testDatabase())] as const
beforeAll(async () => {
  await Promise.all(
    apps.map(async (app) => {
      await app.ready()
    }),
  )
})
afterAll(async () => {
  await Promise.all(
    apps.map(async (app) => {
      await app.close()
    }),
  )
})

it('waits on the user row and reads freshly committed reservations without blocking other accounts', async () => {
  const id = await copyAccount(db)
  const other = await copyAccount(db)
  const blocked = db.createQueryRunner()
  await blocked.startTransaction()
  let pending
  try {
    await blocked.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [id])
    // Start the request while a separate connection owns the row lock.
    pending = submit(apps[1], id, { ...market, quantity: 1 }).then((response) => response)
    await vi.waitFor(
      async () => {
        const [row] = await blocked.manager.query<{ waiting: boolean }[]>(`
        SELECT EXISTS(SELECT FROM pg_stat_activity
                      WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS waiting`)
        expect(row?.waiting).toBe(true)
      },
      { timeout: 2500 },
    )
    const independent = await submit(apps[0], other, { ...market, quantity: 1 })
    expect(independent.json()).toMatchObject({ status: 'FILLED' })
    await blocked.query(
      `
      INSERT INTO orders (userid,instrumentid,size,price,side,status,type,datetime)
      VALUES ($1,47,500,1255,'BUY','NEW','LIMIT',clock_timestamp())`,
      [id],
    )
    await blocked.commitTransaction()
  } finally {
    if (blocked.isTransactionActive) await blocked.rollbackTransaction()
    await blocked.release()
  }
  expect((await pending).json()).toMatchObject({
    status: 'REJECTED',
    rejectionReason: 'INSUFFICIENT_FUNDS',
  })
  expect((await portfolio(apps[0], id)).cash.available).toBe('0.00')
})

it.each([
  { side: 'BUY', quantity: 500, reason: 'INSUFFICIENT_FUNDS' },
  { side: 'SELL', quantity: 30, reason: 'INSUFFICIENT_SHARES' },
])(
  'allows only one competing $side across two independent connection pools',
  async ({ side, quantity, reason }) => {
    const id = await copyAccount(db)
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        submit(index % 2 ? apps[1] : apps[0], id, {
          ...(index % 2 ? limit : market),
          side,
          quantity,
        }),
      ),
    )
    const orders = results.map((response) => {
      expect(response.statusCode).toBe(201)
      return response.json<{ id: number; status: string; rejectionReason: string | null }>()
    })
    expect(new Set(orders.map((o) => o.id)).size).toBe(8)
    expect(
      orders.filter((o) => o.status === 'REJECTED' && o.rejectionReason === reason),
    ).toHaveLength(7)
    const accepted = orders.filter((o) => o.status === 'FILLED' || o.status === 'NEW')
    expect(accepted).toHaveLength(1)
    expect(await orderCount(db, id)).toBe(19)
    const state = await portfolio(apps[0], id)
    if (side === 'BUY')
      expect(state.cash.available).toBe(accepted[0]?.status === 'NEW' ? '152500.00' : '164575.00')
    else expect(state.positions.find((p) => p.ticker === 'PAMP')?.availableQuantity).toBe(10)
  },
)
