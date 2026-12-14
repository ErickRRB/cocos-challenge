import type { Decimal } from 'decimal.js'
import { Money } from './money.js'

export interface Movement {
  instrumentId: number
  side: 'BUY' | 'SELL' | 'CASH_IN' | 'CASH_OUT'
  status: 'FILLED' | 'NEW' | 'CANCELLED' | 'REJECTED'
  size: number
  price: string
}

export interface Position {
  quantity: number
  reserved: number
  averageCost: Decimal | null
}

export function sellable(position: Position | undefined) {
  return position ? Math.max(0, position.quantity - position.reserved) : 0
}

// Replay in execution order (datetime, then id). Pending sales may precede fills.
export function accountState(movements: Movement[]) {
  let balance = new Money(0)
  let reserved = new Money(0)
  const positions = new Map<number, Position>()

  for (const { side, status, instrumentId, size, price } of movements) {
    if (status !== 'FILLED' && status !== 'NEW') continue
    if (side === 'CASH_IN' || side === 'CASH_OUT') {
      if (status === 'FILLED') balance = balance.plus(side === 'CASH_IN' ? size : -size)
      continue
    }

    const value = new Money(price).times(size)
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
        position.averageCost = position.averageCost
          ? position.averageCost.times(previous).plus(value).div(position.quantity)
          : new Money(price)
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
