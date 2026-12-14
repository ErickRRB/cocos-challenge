import { expect, it } from 'vitest'
import { accountState } from '../../src/account/account-state.js'
import { valuePortfolio } from '../../src/portfolio/valuation.js'

const account = accountState([
  { instrumentId: 3, side: 'BUY', price: '5.00', size: 3, status: 'FILLED' },
])
const instrument = {
  id: 3,
  ticker: 'PGR',
  name: 'Phoenix',
  type: 'ACCIONES',
  priceDate: null,
  lastPrice: null,
  previousClose: null,
}

it('keeps known values when an open position cannot be priced', () => {
  expect(valuePortfolio(1, account, [instrument])).toMatchObject({
    totalValue: null,
    cash: { balance: '-15.00' },
    positions: [
      {
        quantity: 3,
        averageCost: '5.00',
        marketValue: null,
        openReturnPct: null,
        dailyChangePct: null,
      },
    ],
  })
})
it('can value an instrument without a valid previous close', () => {
  expect(
    valuePortfolio(1, account, [{ ...instrument, lastPrice: '6.00', previousClose: '0.00' }]),
  ).toMatchObject({
    totalValue: '3.00',
    positions: [{ marketValue: '18.00', dailyChangePct: null, openReturnPct: '20.00' }],
  })
})
