import { beforeAll, afterAll, it, expect } from 'vitest'
import { buildApp } from '../../src/app.js'
import { testDatabase } from '../fixtures/database.js'
import { copyAccount, market, limit, orderCount, portfolio, submit } from '../fixtures/orders.js'

const db = testDatabase()
const app = buildApp(db)
beforeAll(async () => {
  await app.ready()
})
afterAll(async () => {
  await app.close()
})

it('buys whole shares, stores the execution and updates the moving average', async () => {
  const userId = await copyAccount(db)
  const response = await submit(app, userId, { ...market, amount: '10000' })
  const { id } = response.json<{ id: number }>()
  expect(response.statusCode).toBe(201)
  expect(response.headers.location).toBe('/users/' + userId + '/orders/' + id)
  expect(response.json()).toEqual({
    id,
    userId,
    ...market,
    status: 'FILLED',
    requestedAmount: '10000.00',
    quantity: 10,
    price: '925.85',
    orderValue: '9258.50',
    rejectionReason: null,
  })
  expect(await db.query('SELECT price, size, status FROM orders WHERE id=$1', [id])).toEqual([
    { price: '925.85', size: 10, status: 'FILLED' },
  ])
  const state = await portfolio(app, userId)
  expect(state.cash.available).toBe('618241.50')
  expect(state.totalValue).toBe('889756.00')
  expect(state.positions.find((p) => p.ticker === 'PAMP')).toMatchObject({
    quantity: 50,
    averageCost: '929.17',
  })
})

it('checks requested pesos before rounding and reserves only whole units', async () => {
  const id = await copyAccount(db)
  const first = await submit(app, id, {
    ...limit,
    instrumentId: 45,
    quantity: 500,
    price: '1253.10',
  })
  expect(first.json()).toMatchObject({ status: 'NEW', orderValue: '626550.00' })
  for (const payload of [
    { ...market, amount: '1000' },
    { ...limit, price: '925.85', amount: '950.01' },
  ]) {
    const rejected = await submit(app, id, payload)
    expect(rejected.statusCode).toBe(201)
    expect(rejected.json()).toMatchObject({
      status: 'REJECTED',
      quantity: 1,
      orderValue: '925.85',
      rejectionReason: 'INSUFFICIENT_FUNDS',
    })
    expect((await portfolio(app, id)).cash.available).toBe('950.00')
  }
  expect(
    (await submit(app, id, { ...limit, price: '925.85', amount: '950' })).json(),
  ).toMatchObject({ status: 'NEW', quantity: 1 })
  expect((await portfolio(app, id)).cash.available).toBe('24.15')
  expect(await orderCount(db, id)).toBe(15)
})

it.each([
  ['1255', 'NEW', '0.00'],
  ['1255.01', 'REJECTED', '627500.00'],
])('checks an exact limit price of %s', async (price, status, available) => {
  const id = await copyAccount(db)
  expect((await submit(app, id, { ...limit, quantity: 500, price })).json()).toMatchObject({
    status,
  })
  expect(await portfolio(app, id)).toMatchObject({ cash: { available }, totalValue: '889756.00' })
})

it('reserves shares without crediting cash and allows only the remaining units', async () => {
  const id = await copyAccount(db)
  const sell = { ...market, side: 'SELL' }
  expect((await submit(app, id, { ...limit, side: 'SELL', amount: '28500' })).json()).toMatchObject(
    { status: 'NEW', quantity: 30 },
  )
  const state = await portfolio(app, id)
  expect(state.cash.balance).toBe('753000.00')
  expect(state.positions.find((p) => p.ticker === 'PAMP')).toMatchObject({
    quantity: 40,
    availableQuantity: 10,
  })
  expect((await submit(app, id, { ...sell, quantity: 11 })).json()).toMatchObject({
    status: 'REJECTED',
    rejectionReason: 'INSUFFICIENT_SHARES',
  })
  expect((await submit(app, id, { ...sell, amount: '9258.50' })).json()).toMatchObject({
    status: 'FILLED',
    quantity: 10,
  })
  expect((await portfolio(app, id)).cash.balance).toBe('762258.50')
})

it('prevents further sales of negative BMA but lets a purchase cover the shortfall', async () => {
  const id = await copyAccount(db)
  const bma = { ...market, instrumentId: 31 }
  expect((await submit(app, id, { ...bma, side: 'SELL', quantity: 1 })).json()).toMatchObject({
    status: 'REJECTED',
  })
  expect((await submit(app, id, { ...bma, quantity: 15 })).json()).toMatchObject({
    status: 'FILLED',
    orderValue: '22542.00',
  })
  const state = await portfolio(app, id)
  expect(state.positions.find((p) => p.ticker === 'BMA')).toMatchObject({
    quantity: 5,
    averageCost: '1502.80',
  })
  expect(state.cash.available).toBe('604958.00')
  expect(state.totalValue).toBe('889756.00')
})

it('supports LIMIT for PGR and distinguishes unprocessable requests from persisted rejections', async () => {
  const id = await copyAccount(db)
  const buy = { ...market, quantity: 10 }
  for (const [payload, http, code] of [
    [{ ...buy, instrumentId: 3 }, 422, 'MARKET_PRICE_UNAVAILABLE'],
    [{ ...buy, instrumentId: 66 }, 422, 'INSTRUMENT_NOT_TRADABLE'],
    [{ ...buy, instrumentId: 99999 }, 404, 'INSTRUMENT_NOT_FOUND'],
    [{ ...market, amount: '0.01' }, 422, 'QUANTITY_OUT_OF_RANGE'],
    [{ ...limit, amount: '21474836.48', price: '0.01' }, 422, 'QUANTITY_OUT_OF_RANGE'],
  ] as const) {
    const result = await submit(app, id, payload)
    expect(result.statusCode).toBe(http)
    expect(result.json()).toMatchObject({ error: { code } })
  }
  expect((await submit(app, 999999, buy)).statusCode).toBe(404)
  expect(await orderCount(db, id)).toBe(11)
  expect(
    (await submit(app, id, { ...limit, instrumentId: 3, price: '100', quantity: 10 })).json(),
  ).toMatchObject({ status: 'NEW' })
  expect((await portfolio(app, id)).cash.available).toBe('626500.00')
})

it.each([
  [{ ...market, type: 'LIMIT', quantity: 1 }, 'price', /LIMIT/],
  [{ ...market, quantity: 1, price: '1.00' }, 'price', /MARKET/],
  [{ ...market, quantity: 1, amount: '100' }, 'amount', /quantity.*amount.*ambos/],
  [market, null, /quantity.*amount/],
  [{ ...market, quantity: 1.5 }, 'quantity', /entero/],
  [{ ...market, quantity: 1, extra: true }, 'extra', /no permitido/],
  [{ ...market, amount: 1000 }, 'amount', /texto/],
  [{ ...market, side: 'UNKNOWN', quantity: 1 }, 'side', /BUY.*SELL/],
  [{ ...market, type: 'UNKNOWN', quantity: 1 }, 'type', /MARKET.*LIMIT/],
] as const)('explains invalid order %j', async (payload, field, rule) => {
  const response = await submit(app, await copyAccount(db), payload)
  expect(response.statusCode).toBe(400)
  const { error } = response.json<{
    error: { code: string; field: string | null; message: string }
  }>()
  expect(error).toMatchObject({ code: 'VALIDATION_ERROR', field })
  expect(error.message).toMatch(rule)
})

it('rejects malformed requests before writing', async () => {
  const id = await copyAccount(db)
  const buy = { ...market, quantity: 1 }
  for (const payload of [
    market,
    { ...buy, amount: '50' },
    { ...buy, price: '100' },
    { ...buy, type: 'LIMIT' },
    { ...buy, quantity: 0 },
    { ...buy, quantity: 1.5 },
    { ...buy, quantity: '1' },
    { ...buy, side: 'CASH_IN' },
    { ...buy, userId: 1 },
    { ...market, amount: 1000 },
    { ...market, amount: '1e4' },
    { ...market, amount: '0.00' },
    { ...limit, quantity: 1, price: '1.123' },
    { ...limit, quantity: 1, price: '100000000' },
  ]) {
    const response = await submit(app, id, payload)
    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } })
  }
  const url = '/users/' + id + '/orders'
  expect(
    (
      await app.inject({
        method: 'POST',
        url,
        payload: '{}',
        headers: { 'content-type': 'text/plain' },
      })
    ).statusCode,
  ).toBe(415)
  expect(
    (
      await app.inject({
        method: 'POST',
        url,
        payload: '{',
        headers: { 'content-type': 'application/json' },
      })
    ).statusCode,
  ).toBe(400)
  expect(await orderCount(db, id)).toBe(11)
})
