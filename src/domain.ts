// Both identifiers and order sizes are PostgreSQL int4 values.
export const maxInt = 2147483647

export type DomainErrorCode =
  | 'USER_NOT_FOUND'
  | 'INSTRUMENT_NOT_FOUND'
  | 'INSTRUMENT_NOT_TRADABLE'
  | 'MARKET_PRICE_UNAVAILABLE'
  | 'QUANTITY_OUT_OF_RANGE'
  | 'IDEMPOTENCY_KEY_CONFLICT'
  | 'INVALID_ACCOUNT_HISTORY'

export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message)
  }
}
