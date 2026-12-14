import { expect, it } from 'vitest'
import { accountState } from '../../src/account/account-state.js'
import { evaluateOrder } from '../../src/orders/evaluate-order.js'

const account = accountState([
  { instrumentId: 66, side: 'CASH_IN', size: 950, price: '1', status: 'FILLED' },
])
const pamp = {
  id: 47,
  ticker: 'PAMP',
  name: 'Pampa Holding S.A.',
  type: 'ACCIONES',
  lastPrice: '925.85',
  priceDate: '2023-07-14',
  previousClose: '921.80',
}
const market = { instrumentId: 47, side: 'BUY', type: 'MARKET' } as const

it.each([
  ['950', 'FILLED'],
  ['950.01', 'REJECTED'],
  ['1000', 'REJECTED'],
])('compares %s to the available balance before rounding down', (amount, status) => {
  expect(evaluateOrder({ ...market, amount }, pamp, account)).toMatchObject({
    quantity: 1,
    orderValue: '925.85',
    status,
  })
})

it('takes an integer quotient even when binary floating point would drop a unit', () => {
  expect(
    evaluateOrder({ ...market, type: 'LIMIT', price: '0.10', amount: '0.30' }, pamp, account),
  ).toMatchObject({ quantity: 3, orderValue: '0.30', status: 'NEW' })
})

it('preserves cents for the largest quantity and limit price in the database schema', () => {
  expect(
    evaluateOrder(
      { ...market, type: 'LIMIT', price: '99999999.99', quantity: 2147483647 },
      pamp,
      account,
    ),
  ).toMatchObject({
    orderValue: '214748364678525163.53',
    status: 'REJECTED',
  })
})
