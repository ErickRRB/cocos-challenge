import type { FastifyInstance } from 'fastify'
import type { DataSource } from 'typeorm'
import { maxInt } from '../domain.js'
import {
  ApiError,
  emptyQuery,
  integer,
  nullableString,
  objectSchema,
  parseUserId,
  string,
  userParams,
} from '../http.js'
import type { OrderInput } from './evaluate-order.js'
import { placeOrder } from './place-order.js'

const positiveInt = { type: 'integer', minimum: 1, maximum: maxInt }
const amount = { type: 'string', pattern: '^(?!0+(?:\\.0{1,2})?$)[0-9]+(?:\\.[0-9]{1,2})?$' }
const body = {
  type: 'object',
  additionalProperties: false,
  required: ['instrumentId', 'side', 'type'],
  properties: {
    instrumentId: positiveInt,
    side: { enum: ['BUY', 'SELL'] },
    type: { enum: ['LIMIT', 'MARKET'] },
    quantity: positiveInt,
    amount,
    price: { ...amount, maxLength: 11, allOf: [{ pattern: '^[0-9]{1,8}(?:\\.[0-9]{1,2})?$' }] },
  },
  oneOf: [{ required: ['quantity'] }, { required: ['amount'] }],
  if: { properties: { type: { const: 'LIMIT' } } },
  then: { required: ['price'] },
  else: { not: { required: ['price'] } },
}
const order = objectSchema({
  id: integer,
  userId: integer,
  instrumentId: integer,
  side: string,
  type: string,
  status: string,
  requestedAmount: nullableString,
  quantity: integer,
  price: string,
  orderValue: string,
  rejectionReason: nullableString,
})

export function orderRoutes(app: FastifyInstance, database: () => DataSource) {
  app.post<{
    Params: { userId: string }
    Body: OrderInput
    Headers: { 'idempotency-key'?: string }
  }>(
    '/users/:userId/orders',
    {
      schema: {
        params: userParams,
        querystring: emptyQuery,
        body,
        response: { 201: order },
        headers: {
          type: 'object',
          properties: {
            'idempotency-key': { type: 'string', pattern: '^[A-Za-z0-9._:-]{1,128}$' },
          },
        },
      },
      onRequest: (request, _reply, done) => {
        if (
          request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !==
          'application/json'
        ) {
          return done(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Se requiere application/json.'))
        }
        done()
      },
    },
    async (request, reply) => {
      const userId = parseUserId(request.params.userId)
      const key = request.headers['idempotency-key']
      const { order: result, replayed } = await placeOrder(database(), userId, request.body, key)
      if (key) reply.header('Idempotency-Replayed', String(replayed))
      return reply
        .code(201)
        .header('Location', '/users/' + userId + '/orders/' + result.id)
        .send(result)
    },
  )
}
