import { beforeAll, afterAll, it, expect } from 'vitest'
import { buildApp } from '../../src/app.js'
import { testDatabase } from '../fixtures/database.js'

const app = buildApp(testDatabase())
beforeAll(async () => {
  await app.ready()
})
afterAll(async () => {
  await app.close()
})

it('reconciles the 11 seed movements with the last prices, including negative BMA', async () => {
  const response = await app.inject('/users/1/portfolio')
  expect(response.statusCode).toBe(200)
  expect(response.json()).toEqual({
    userId: 1,
    currency: 'ARS',
    totalValue: '889756.00',
    cash: { balance: '753000.00', reserved: '125500.00', available: '627500.00' },
    positions: [
      {
        instrumentId: 31,
        ticker: 'BMA',
        quantity: -10,
        availableQuantity: 0,
        averageCost: null,
        lastPrice: '1502.80',
        priceDate: '2023-07-14',
        marketValue: '-15028.00',
        dailyChangePct: '-1.15',
        openReturnPct: null,
      },
      {
        instrumentId: 54,
        ticker: 'METR',
        quantity: 500,
        availableQuantity: 500,
        averageCost: '250.00',
        lastPrice: '229.50',
        priceDate: '2023-07-14',
        marketValue: '114750.00',
        dailyChangePct: '-1.08',
        openReturnPct: '-8.20',
      },
      {
        instrumentId: 47,
        ticker: 'PAMP',
        quantity: 40,
        availableQuantity: 40,
        averageCost: '930.00',
        lastPrice: '925.85',
        priceDate: '2023-07-14',
        marketValue: '37034.00',
        dailyChangePct: '0.44',
        openReturnPct: '-0.45',
      },
    ],
  })
})

it('distinguishes empty, missing and invalid accounts', async () => {
  expect((await app.inject('/users/2/portfolio')).json()).toEqual({
    userId: 2,
    currency: 'ARS',
    totalValue: '0.00',
    cash: { balance: '0.00', reserved: '0.00', available: '0.00' },
    positions: [],
  })
  const missing = await app.inject('/users/999999/portfolio')
  expect(missing.statusCode).toBe(404)
  expect(missing.json()).toMatchObject({ error: { code: 'USER_NOT_FOUND' } })
  for (const id of ['-1', '0', '2147483648', 'abc'])
    expect((await app.inject('/users/' + id + '/portfolio')).statusCode).toBe(400)
})
