import { readFileSync } from 'node:fs'
import { Decimal } from 'decimal.js'
import type { Instrument } from '../src/db/market-queries'
import type { Movement } from '../src/account/account-state'

// Build-time projection of the bundled fixture. No database connection or user emails.
const sql = readFileSync(new URL('../db/database.sql', import.meta.url), 'utf8')
const instruments: Instrument[] = Array.from(
  sql.matchAll(/\('([^']+)','([^']+)','ACCIONES'\)/g),
  ([, ticker, name], index) => ({
    id: index + 1,
    ticker,
    name,
    type: 'ACCIONES',
    lastPrice: null,
    previousClose: null,
    priceDate: null,
  }),
)
for (const [, id, date, close, previous] of sql.matchAll(
  /\((\d+),'(\d{4}-\d\d-\d\d)',[^,]+,[^,]+,[^,]+,([\d.]+),([\d.]+)\)/g,
)) {
  const item = instruments[Number(id) - 1]
  if (!item.priceDate || date > item.priceDate) {
    item.priceDate = date
    item.lastPrice = new Decimal(close).toFixed(2)
    item.previousClose = new Decimal(previous).toFixed(2)
  }
}
const movements: Movement[] = Array.from(
  sql.matchAll(/\((\d+),1,(\d+),([\d.]+),'(\w+)','(\w+)','\w+','[^']+'\)/g),
  ([, id, size, price, side, status]) => ({
    instrumentId: Number(id),
    size: Number(size),
    price,
    side,
    status,
  }),
)
if (
  instruments.length !== 65 ||
  movements.length !== 11 ||
  instruments.filter((i) => i.lastPrice).length !== 63
) {
  throw new Error('Unexpected shape of db/database.sql. Review the demo projection.')
}
export const seed = {
  instruments: instruments.sort((a, b) => a.ticker.localeCompare(b.ticker)),
  movements,
}
