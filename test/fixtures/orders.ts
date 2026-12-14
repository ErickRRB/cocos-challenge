import type { FastifyInstance } from 'fastify'
import type { DataSource } from 'typeorm'
import { assert, expect } from 'vitest'

export const market = { instrumentId: 47, side: 'BUY', type: 'MARKET' }
export const limit = { ...market, type: 'LIMIT', price: '950.00' }

// Each scenario gets an independent copy so suites can run in parallel.
export async function copyAccount(db: DataSource) {
  const [user] = await db.query<{ id: number }[]>('INSERT INTO users DEFAULT VALUES RETURNING id')
  assert(user)
  await db.query(
    `
    INSERT INTO orders(userid,instrumentid,side,type,size,price,status,datetime)
    SELECT $1,instrumentid,side,type,size,price,status,datetime FROM orders
    WHERE userid = 1 ORDER BY datetime, id`,
    [user.id],
  )
  return user.id
}

export async function orderCount(db: DataSource, userId: number) {
  const [row] = await db.query<{ n: number }[]>(
    'SELECT count(*)::int AS n FROM orders WHERE userid=$1',
    [userId],
  )
  return row?.n
}

export function submit(
  app: FastifyInstance,
  userId: number,
  payload: Record<string, unknown>,
  key?: string,
) {
  return app.inject({
    method: 'POST',
    url: '/users/' + userId + '/orders',
    payload,
    headers: key === undefined ? {} : { 'idempotency-key': key },
  })
}

export async function portfolio(app: FastifyInstance, userId: number) {
  const response = await app.inject('/users/' + userId + '/portfolio')
  expect(response.statusCode).toBe(200)
  return response.json<{
    totalValue: string | null
    cash: { balance: string; reserved: string; available: string }
    positions: {
      ticker: string
      quantity: number
      availableQuantity: number
      averageCost: string | null
    }[]
  }>()
}
