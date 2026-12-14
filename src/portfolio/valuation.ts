import type { Decimal } from 'decimal.js'
import { Fraction } from 'fraction.js'
import { sellable, type AccountState } from '../account/account-state.js'
import { fixed, Money } from '../account/money.js'
import type { Instrument } from '../db/market-queries.js'

function change(price: Fraction | null, reference: Fraction | null) {
  return price && reference?.gt(0) ? fixed(price.sub(reference).mul(100).div(reference)) : null
}

export function valuePortfolio(userId: number, account: AccountState, instruments: Instrument[]) {
  let total: Decimal | null = account.balance
  const positions = []
  for (const { id, ticker, lastPrice, priceDate, previousClose } of instruments) {
    const position = account.positions.get(id)
    if (!position?.quantity) continue
    const price = lastPrice ? new Fraction(lastPrice) : null
    const marketValue = lastPrice ? new Money(lastPrice).times(position.quantity) : null
    total = total && marketValue ? total.plus(marketValue) : null
    positions.push({
      instrumentId: id,
      ticker,
      quantity: position.quantity,
      availableQuantity: sellable(position),
      averageCost: position.averageCost ? fixed(position.averageCost) : null,
      lastPrice,
      priceDate,
      marketValue: marketValue ? fixed(marketValue) : null,
      dailyChangePct: change(price, previousClose ? new Fraction(previousClose) : null),
      openReturnPct: change(price, position.averageCost),
    })
  }
  return {
    userId,
    currency: 'ARS',
    totalValue: total ? fixed(total) : null,
    cash: {
      balance: fixed(account.balance),
      reserved: fixed(account.reserved),
      available: fixed(account.available),
    },
    positions,
  }
}
