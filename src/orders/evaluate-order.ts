import { sellable, type AccountState } from '../account/account-state.js'
import { fixed, Money } from '../account/money.js'
import type { Instrument } from '../db/market-queries.js'
import { DomainError, maxInt } from '../domain.js'

export type OrderInput = {
  instrumentId: number
  side: 'BUY' | 'SELL'
} & ({ type: 'MARKET' } | { type: 'LIMIT'; price: string }) &
  ({ quantity: number } | { amount: string })

export function evaluateOrder(input: OrderInput, instrument: Instrument, account: AccountState) {
  if (instrument.type !== 'ACCIONES')
    throw new DomainError('INSTRUMENT_NOT_TRADABLE', 'El instrumento no es una acción.')
  const reference = input.type === 'LIMIT' ? input.price : instrument.lastPrice
  if (!reference)
    throw new DomainError(
      'MARKET_PRICE_UNAVAILABLE',
      instrument.ticker + ' no tiene un cierre válido para ejecutar una orden de mercado.',
    )

  const price = new Money(reference)
  const requested = 'amount' in input ? new Money(input.amount) : null
  const units =
    'quantity' in input ? new Money(input.quantity) : new Money(input.amount).divToInt(price)
  if (units.lt(1) || units.gt(maxInt))
    throw new DomainError(
      'QUANTITY_OUT_OF_RANGE',
      'El monto debe representar entre 1 y 2147483647 acciones.',
    )
  const quantity = units.toNumber()
  const value = price.times(quantity)
  let rejectionReason: string | null = null
  if (input.side === 'BUY' && (requested ?? value).gt(account.available))
    rejectionReason = 'INSUFFICIENT_FUNDS'
  if (input.side === 'SELL' && quantity > sellable(account.positions.get(instrument.id)))
    rejectionReason = 'INSUFFICIENT_SHARES'

  return {
    instrumentId: instrument.id,
    side: input.side,
    type: input.type,
    status: rejectionReason ? 'REJECTED' : input.type === 'MARKET' ? 'FILLED' : 'NEW',
    requestedAmount: requested ? fixed(requested) : null,
    quantity,
    price: fixed(price),
    orderValue: fixed(value),
    rejectionReason,
  }
}
