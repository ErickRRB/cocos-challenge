import { afterAll, assert, beforeAll, expect, it } from 'vitest'
import { buildApp } from '../../src/app.js'
import { testDatabase } from '../fixtures/database.js'
import { market, orderCount, portfolio, submit } from '../fixtures/orders.js'

const db = testDatabase()
const app = buildApp(db)
beforeAll(async () => {
  await app.ready()
})
afterAll(async () => {
  await app.close()
})

async function emptyAccount() {
  const [user] = await db.query<{ id: number }[]>('INSERT INTO users DEFAULT VALUES RETURNING id')
  assert(user)
  return user.id
}

it.each([
  ['ADJUSTMENT', 'FILLED', '1000.00'],
  ['ADJUSTMENT', 'NEW', '1000.00'],
  ['BUY', 'FILLED', null],
  ['SELL', 'FILLED', null],
  ['BUY', 'NEW', null],
  ['SELL', 'NEW', null],
  ['BUY', 'FILLED', '0.00'],
  [null, 'FILLED', '1000.00'],
  ['SELL', 'UNKNOWN', '1000.00'],
  ['BUY', null, '1000.00'],
] as const)(
  'blocks unreliable balances for side=%s status=%s price=%s',
  async (side, status, price) => {
    const id = await emptyAccount()
    await db.query(
      'INSERT INTO orders(userid,instrumentid,size,side,status,price) VALUES ($1,47,1,$2,$3,$4)',
      [id, side, status, price],
    )
    const read = await app.inject('/users/' + id + '/portfolio')
    const buy = await submit(app, id, { ...market, instrumentId: 54, quantity: 1 }, 'retry')
    for (const result of [read, buy]) {
      expect(result.statusCode).toBe(409)
      expect(result.json()).toMatchObject({
        error: { code: 'INVALID_ACCOUNT_HISTORY', field: null },
      })
    }
    expect(await orderCount(db, id)).toBe(1)
    expect(await db.query('SELECT 1 FROM api.order_requests WHERE user_id=$1', [id])).toEqual([])
  },
)

it('uses size for cash transfers and ignores rejected or cancelled records without prices', async () => {
  const id = await emptyAccount()
  await db.query(
    `INSERT INTO orders(userid,instrumentid,size,side,status,price) VALUES
    ($1,66,1500,'CASH_IN','FILLED',NULL),
    ($1,66,500,'CASH_OUT','FILLED',NULL),
    ($1,47,1,'BUY','CANCELLED',NULL),
    ($1,47,1,'SELL','REJECTED',NULL)`,
    [id],
  )
  expect(await portfolio(app, id)).toMatchObject({
    totalValue: '1000.00',
    cash: { available: '1000.00' },
    positions: [],
  })
  expect((await submit(app, id, { ...market, quantity: 1 })).json()).toMatchObject({
    status: 'FILLED',
  })
})
