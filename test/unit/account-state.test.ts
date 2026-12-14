import { describe, expect, it } from 'vitest'
import { accountState, sellable, type Movement } from '../../src/account/account-state.js'
import { fixed } from '../../src/account/money.js'

function trade(
  side: Movement['side'],
  size: number,
  price: string,
  status: Movement['status'] = 'FILLED',
  instrumentId = 47,
): Movement {
  return { instrumentId, side, size, price, status }
}

describe('account state', () => {
  it('reconciles user 1 including cancelled and rejected orders', () => {
    const state = accountState([
      trade('CASH_IN', 1000000, '1', 'FILLED', 66),
      trade('BUY', 50, '930'),
      trade('BUY', 50, '920', 'CANCELLED'),
      trade('SELL', 10, '940'),
      trade('BUY', 50, '710', 'NEW', 45),
      trade('SELL', 100, '950', 'REJECTED'),
      trade('BUY', 60, '1500', 'NEW', 31),
      trade('CASH_OUT', 100000, '1', 'FILLED', 66),
      trade('BUY', 20, '1540', 'FILLED', 31),
      trade('BUY', 500, '250', 'FILLED', 54),
      trade('SELL', 30, '1530', 'FILLED', 31),
    ])
    expect(fixed(state.balance)).toBe('753000.00')
    expect(fixed(state.reserved)).toBe('125500.00')
    expect(fixed(state.available)).toBe('627500.00')
    expect(state.positions.get(47)?.quantity).toBe(40)
    expect(state.positions.get(54)?.quantity).toBe(500)
    expect(state.positions.get(31)).toMatchObject({ quantity: -10, averageCost: null })
    expect(sellable(state.positions.get(31))).toBe(0)
    expect(state.positions.has(45)).toBe(false)
  })

  it('weights only the remaining units and resets after closing', () => {
    const history = [
      trade('BUY', 10, '100'),
      trade('BUY', 10, '200'),
      trade('SELL', 15, '300'),
      trade('BUY', 5, '250'),
    ]
    expect(accountState(history).positions.get(47)?.averageCost?.toString()).toBe('200')
    history.push(trade('SELL', 10, '300'), trade('BUY', 2, '0.10'), trade('BUY', 1, '0.20'))
    const state = accountState(history)
    expect(state.positions.get(47)?.averageCost?.toFixed(5)).toBe('0.13333')
    expect(fixed(state.balance)).toBe('3249.60')
  })

  it.each([
    [6, -4, null],
    [10, 0, null],
    [15, 5, '12'],
  ] as const)('covers a negative with %i shares', (size, quantity, cost) => {
    const state = accountState([trade('SELL', 10, '15'), trade('BUY', size, '12')])
    expect(state.positions.get(47)?.quantity).toBe(quantity)
    expect(state.positions.get(47)?.averageCost?.toString() ?? null).toBe(cost)
  })
})
