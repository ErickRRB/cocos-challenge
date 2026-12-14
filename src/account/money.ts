import { Decimal } from 'decimal.js'

// Keep extra precision for weighted averages. Only round at the HTTP boundary.
export const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP })

export function fixed(value: Decimal): string {
  const rounded = value.toDecimalPlaces(2)
  return rounded.isZero() ? '0.00' : rounded.toFixed(2)
}
