import type { FastifyInstance } from 'fastify'
import type { DataSource } from 'typeorm'
import {
  emptyQuery,
  integer,
  nullableString,
  objectSchema,
  parseUserId,
  string,
  userParams,
} from '../http.js'
import { getPortfolio } from './get-portfolio.js'

const position = objectSchema({
  instrumentId: integer,
  ticker: string,
  quantity: integer,
  availableQuantity: integer,
  averageCost: nullableString,
  lastPrice: nullableString,
  priceDate: nullableString,
  marketValue: nullableString,
  dailyChangePct: nullableString,
  openReturnPct: nullableString,
})
const portfolio = objectSchema({
  userId: integer,
  currency: string,
  totalValue: nullableString,
  cash: objectSchema({ balance: string, reserved: string, available: string }),
  positions: { type: 'array', items: position },
})

export function portfolioRoutes(app: FastifyInstance, database: () => DataSource) {
  app.get<{ Params: { userId: string } }>(
    '/users/:userId/portfolio',
    {
      schema: { params: userParams, querystring: emptyQuery, response: { 200: portfolio } },
    },
    (request) => getPortfolio(database(), parseUserId(request.params.userId)),
  )
}
