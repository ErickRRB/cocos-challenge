import { Fraction } from 'fraction.js'
import { DomainError } from '../domain.js'
import { Money } from './money.js'

// The original table allows NULLs and does not constrain side or status.
export interface Movement {
  instrumentId: number | null
  side: string | null
  status: string | null
  size: number | null
  price: string | null
}

export interface Position {
  quantity: number
  reserved: number
  averageCost: Fraction | null
}

export function sellable(position: Position | undefined) {
  return position ? Math.max(0, position.quantity - position.reserved) : 0
}

function invalidHistory(reason: string): never {
  throw new DomainError('INVALID_ACCOUNT_HISTORY', reason)
}

// Replay in execution order (datetime, then id). Pending sales may precede fills.
export function accountState(movements: Movement[]) {
  let balance = new Money(0)
  let reserved = new Money(0)
  const positions = new Map<number, Position>()

  for (const { side, status, instrumentId, size, price } of movements) {
    if (status === 'CANCELLED' || status === 'REJECTED') continue
    if (status !== 'FILLED' && status !== 'NEW')
      invalidHistory('Hay un movimiento con estado desconocido.')
    if (size === null || !Number.isSafeInteger(size) || size <= 0)
      invalidHistory('Hay un movimiento con cantidad inválida.')

    switch (side) {
      case 'CASH_IN':
      case 'CASH_OUT':
        if (status === 'FILLED') balance = balance.plus(side === 'CASH_IN' ? size : -size)
        continue
      case 'BUY':
      case 'SELL':
        break
      default:
        invalidHistory('Hay un movimiento de tipo desconocido en la cuenta.')
    }

    if (!instrumentId) invalidHistory('Hay una orden sin instrumento.')
    if (price === null) invalidHistory('Hay una orden sin precio en el historial.')
    const unitPrice = new Money(price)
    if (!unitPrice.isFinite() || !unitPrice.gt(0))
      invalidHistory('Hay una orden con precio inválido en el historial.')
    const value = unitPrice.times(size)
    if (status === 'NEW' && side === 'BUY') {
      reserved = reserved.plus(value)
      continue
    }
    const position = positions.get(instrumentId) ?? { quantity: 0, reserved: 0, averageCost: null }
    positions.set(instrumentId, position)
    if (status === 'NEW') {
      position.reserved += size
    } else if (side === 'BUY') {
      balance = balance.minus(value)
      const previous = position.quantity
      position.quantity += size
      // A buy covering a negative balance starts a new cost basis only for the excess.
      if (position.quantity > 0) {
        const unitCost = new Fraction(price)
        position.averageCost = position.averageCost
          ? position.averageCost.mul(previous).add(unitCost.mul(size)).div(position.quantity)
          : unitCost
      }
    } else {
      balance = balance.plus(value)
      position.quantity -= size
      if (position.quantity <= 0) position.averageCost = null
    }
  }

  return { balance, reserved, available: balance.minus(reserved), positions }
}

export type AccountState = ReturnType<typeof accountState>
