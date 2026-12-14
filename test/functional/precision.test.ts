import { afterAll, beforeAll, expect, it } from 'vitest'
import { buildApp } from '../../src/app.js'
import { testDatabase } from '../fixtures/database.js'
import { copyAccount, market, portfolio, submit } from '../fixtures/orders.js'

const db = testDatabase()
const app = buildApp(db)
beforeAll(async () => {
  await app.ready()
})
afterAll(async () => {
  await app.close()
})

async function tradeMetr(trades: [side: 'BUY' | 'SELL', quantity: number][]) {
  const userId = await copyAccount(db)
  for (const [side, quantity] of trades) {
    const response = await submit(app, userId, { ...market, instrumentId: 54, side, quantity })
    expect(response.statusCode).toBe(201)
    expect(response.json()).toMatchObject({ status: 'FILLED', price: '229.50' })
  }
  const state = await portfolio(app, userId)
  expect(state.totalValue).toBe('889756.00')
  return state.positions.find((p) => p.ticker === 'METR')
}

it('rounds the exact METR return of -3.125% away from zero', async () => {
  // Remaining cost = 459 * 250 + 812 * 229.50 = 301104.
  const position = await tradeMetr([
    ['SELL', 41],
    ['BUY', 812],
  ])
  expect(position).toMatchObject({
    quantity: 1271,
    marketValue: '291694.50',
    openReturnPct: '-3.13',
  })
})

it('rounds the exact METR average of 245.125 after a partial sale', async () => {
  // 131 of 524 shares remain after the sale, preserving exactly 1/4 of the cost.
  const position = await tradeMetr([
    ['BUY', 24],
    ['SELL', 393],
    ['BUY', 33],
  ])
  expect(position).toMatchObject({ quantity: 164, averageCost: '245.13' })
})
