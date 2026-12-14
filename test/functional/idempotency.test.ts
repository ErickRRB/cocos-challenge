import { afterAll, assert, beforeAll, expect, it } from 'vitest'
import { buildApp } from '../../src/app.js'
import { placeOrder } from '../../src/orders/place-order.js'
import { testDatabase } from '../fixtures/database.js'
import { copyAccount, market, limit, orderCount, portfolio, submit } from '../fixtures/orders.js'

const db = testDatabase()
const first = buildApp(db)
const second = buildApp(testDatabase())
beforeAll(async () => {
  await Promise.all([first.ready(), second.ready()])
})
afterAll(async () => {
  await Promise.all([first.close(), second.close()])
})

it.each([
  { payload: { ...market, amount: '10000' }, status: 'FILLED', available: '618241.50' },
  { payload: { ...limit, quantity: 500 }, status: 'NEW', available: '152500.00' },
  { payload: { ...market, quantity: 1000 }, status: 'REJECTED', available: '627500.00' },
])(
  'persists exactly one $status for twelve concurrent retries across two servers',
  async ({ payload, status, available }) => {
    const id = await copyAccount(db)
    const responses = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        submit(index % 2 ? second : first, id, payload, 'batch-1'),
      ),
    )
    const [original] = responses.filter((r) => r.headers['idempotency-replayed'] === 'false')
    expect(original?.json()).toMatchObject({ status })
    expect(responses.filter((r) => r.headers['idempotency-replayed'] === 'true')).toHaveLength(11)
    for (const response of responses) {
      expect(response.statusCode).toBe(201)
      expect(response.payload).toBe(original?.payload)
      expect(response.headers.location).toBe(original?.headers.location)
    }
    expect(await orderCount(db, id)).toBe(12)
    expect((await portfolio(first, id)).cash.available).toBe(available)
  },
)

it('returns a conflict for simultaneous different bodies even if they buy the same quantity', async () => {
  const id = await copyAccount(db)
  const results = await Promise.all([
    submit(first, id, { ...market, amount: '950' }, 'same-key'),
    submit(second, id, { ...market, amount: '1000' }, 'same-key'),
  ])
  expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409])
  expect(results.find((r) => r.statusCode === 409)?.json()).toMatchObject({
    error: { code: 'IDEMPOTENCY_KEY_CONFLICT' },
  })
  expect(await orderCount(db, id)).toBe(12)
})

it('replays a committed rejection after closing the original server even when funds change', async () => {
  const id = await copyAccount(db)
  const original = buildApp(testDatabase())
  const rejected = await submit(original, id, { ...market, amount: '630000' }, 'retry')
  await original.close()
  expect(rejected.json()).toMatchObject({
    status: 'REJECTED',
    rejectionReason: 'INSUFFICIENT_FUNDS',
  })
  await submit(second, id, { ...market, side: 'SELL', quantity: 10 })
  const retry = await submit(second, id, { amount: '630000.00', ...market }, 'retry')
  expect(retry.headers['idempotency-replayed']).toBe('true')
  expect(retry.payload).toBe(rejected.payload)
  const independent = await submit(first, id, { ...market, amount: '630000' }, 'new-order')
  expect(independent.json()).toMatchObject({ status: 'FILLED' })
  expect(await orderCount(db, id)).toBe(14)
})

it('scopes keys per user, preserves distinct requests without a key and normalizes price', async () => {
  const id = await copyAccount(db)
  const other = await copyAccount(db)
  const payload = { ...limit, quantity: 1 }
  const created = await submit(first, id, payload, 'one')
  expect((await submit(first, id, { ...payload, price: '950' }, 'one')).payload).toBe(
    created.payload,
  )
  expect((await submit(second, other, payload, 'one')).headers['idempotency-replayed']).toBe(
    'false',
  )
  expect((await submit(first, id, { ...payload, price: '951' }, 'one')).statusCode).toBe(409)
  await submit(first, id, payload)
  await submit(first, id, payload)
  expect(await orderCount(db, id)).toBe(14)
  expect(await orderCount(db, other)).toBe(12)
})

it('leaves the key free after invalid requests and unavailable prices', async () => {
  const id = await copyAccount(db)
  const payload = { ...market, quantity: 1 }
  for (const key of ['', 'with spaces', 'a'.repeat(129)]) {
    expect((await submit(first, id, payload, key)).statusCode).toBe(400)
  }
  expect((await submit(first, id, market, 'valid')).statusCode).toBe(400)
  expect((await submit(first, id, { ...payload, instrumentId: 3 }, 'valid')).statusCode).toBe(422)
  expect((await submit(first, id, payload, 'valid')).statusCode).toBe(201)
  expect(await orderCount(db, id)).toBe(12)
})

it('never reprices a market retry after a new close changes the affordable quantity', async () => {
  const id = await copyAccount(db)
  const [instrument] = await db.query<{ id: number }[]>(
    "INSERT INTO instruments (ticker,name,type) VALUES ('RTRY','Retry','ACCIONES') RETURNING id",
  )
  assert(instrument)
  const payload = { ...market, instrumentId: instrument.id, amount: '100.00' }
  await db.query(
    "INSERT INTO marketdata (instrumentid, date, close) VALUES ($1, '2023-07-13', 50)",
    [instrument.id],
  )
  const original = await submit(first, id, payload, 'same')
  expect(original.json()).toMatchObject({ price: '50.00', quantity: 2 })
  await db.query(
    "INSERT INTO marketdata (instrumentid, date, close) VALUES ($1, '2023-07-14', 100)",
    [instrument.id],
  )
  expect((await submit(second, id, payload, 'same')).payload).toBe(original.payload)
  expect((await submit(second, id, payload, 'new')).json()).toMatchObject({
    price: '100.00',
    quantity: 1,
  })
  expect(await orderCount(db, id)).toBe(13)
})

it('rolls back the order if PostgreSQL cannot store the replay record', async () => {
  const id = await copyAccount(db)
  // Bypass the HTTP schema to force a real varchar(128) failure after the order insert.
  await expect(
    placeOrder(
      db,
      id,
      { instrumentId: 47, type: 'MARKET', side: 'BUY', quantity: 1 },
      'a'.repeat(129),
    ),
  ).rejects.toMatchObject({ code: '22001' })
  expect(await orderCount(db, id)).toBe(11)
  expect((await portfolio(first, id)).cash.available).toBe('627500.00')
})
