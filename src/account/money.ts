import { Decimal } from 'decimal.js'
import { Fraction } from 'fraction.js'

export const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP })

export function fixed(value: Decimal | Fraction): string {
  // roundTo compares the exact remainder against half a cent, including negative ties.
  if (value instanceof Fraction) return new Money(value.roundTo('0.01').toString()).toFixed(2)
  const rounded = value.toDecimalPlaces(2)
  return rounded.isZero() ? '0.00' : rounded.toFixed(2)
}
