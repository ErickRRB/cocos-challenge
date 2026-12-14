import type { EntityManager } from 'typeorm'
import { latestInstruments, type Instrument } from '../db/market-queries.js'

export function searchInstruments(manager: EntityManager, query: string) {
  return manager.query<Instrument[]>(
    latestInstruments +
      `
    WHERE i.type = 'ACCIONES'
      AND (strpos(lower(i.ticker), lower($1)) > 0 OR strpos(lower(i.name), lower($1)) > 0)
    ORDER BY i.ticker, i.id`,
    [query],
  )
}
