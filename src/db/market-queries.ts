import type { EntityManager } from 'typeorm'

export interface Instrument {
  id: number
  ticker: string
  name: string
  type: string
  lastPrice: string | null
  priceDate: string | null
  previousClose: string | null
}

export const latestInstruments = `
  SELECT i.id, i.ticker, i.name, i.type, m.close AS "lastPrice",
         m.date::text AS "priceDate", m.previousclose AS "previousClose"
  FROM instruments i
  LEFT JOIN LATERAL (
    SELECT close, previousclose, date FROM marketdata
    WHERE instrumentid = i.id AND date IS NOT NULL
    ORDER BY date DESC, id DESC LIMIT 1
  ) m ON m.close > 0
`

export function instrumentsById(manager: EntityManager, ids: number[]) {
  return manager.query<Instrument[]>(
    latestInstruments + ' WHERE i.id = ANY($1::int[]) ORDER BY i.ticker, i.id',
    [ids],
  )
}
