import type { FastifyInstance } from 'fastify'
import type { DataSource } from 'typeorm'
import { integer, nullableString, objectSchema, string } from '../http.js'
import { searchInstruments } from './search-instruments.js'

const instrument = objectSchema({
  id: integer,
  ticker: string,
  name: string,
  lastPrice: nullableString,
  priceDate: nullableString,
})

export function instrumentRoutes(app: FastifyInstance, database: () => DataSource) {
  app.get<{ Querystring: { query: string } }>(
    '/instruments',
    {
      schema: {
        querystring: objectSchema({
          query: { type: 'string', pattern: '\\S', not: { pattern: '\\u0000' } },
        }),
        response: { 200: { type: 'array', items: instrument } },
      },
    },
    (request) => searchInstruments(database().manager, request.query.query.trim()),
  )
}
