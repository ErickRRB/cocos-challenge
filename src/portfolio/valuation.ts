import type { Decimal } from 'decimal.js'
import { sellable, type AccountState } from '../account/account-state.js'
import { fixed, Money } from '../account/money.js'
import type { Instrument } from '../db/market-queries.js'

function change(price: Decimal | null, reference: Decimal | null) {
  return price && reference?.gt(0) ? fixed(price.minus(reference).times(100).div(reference)) : null
}

export function valuePortfolio(userId: number, account: AccountState, instruments: Instrument[]) {
  let total: Decimal | null = account.balance
  const positions = []
  for (const { id, ticker, lastPrice, priceDate, previousClose } of instruments) {
    const position = account.positions.get(id)
    if (!position?.quantity) continue
    const price = lastPrice ? new Money(lastPrice) : null
    const marketValue = price?.times(position.quantity)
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
      dailyChangePct: change(price, previousClose ? new Money(previousClose) : null),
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
