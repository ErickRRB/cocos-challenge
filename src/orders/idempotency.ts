import type { EntityManager } from 'typeorm'
import { fixed, Money } from '../account/money.js'
import { ApiError } from '../http.js'
import type { OrderInput, evaluateOrder } from './evaluate-order.js'

export type StoredOrder = ReturnType<typeof evaluateOrder> & { id: number; userId: number }

// Compare the request, never the current market price or the calculated quantity.
// JSONB ignores property order. Equivalent decimal spellings share one value.
export function canonicalRequest(input: OrderInput) {
  return JSON.stringify({
    ...input,
    ...('amount' in input ? { amount: fixed(new Money(input.amount)) } : {}),
    ...(input.type === 'LIMIT' ? { price: fixed(new Money(input.price)) } : {}),
  })
}

export async function replay(manager: EntityManager, userId: number, key: string, body: string) {
  const [saved] = await manager.query<{ matches: boolean; response: StoredOrder }[]>(
    `SELECT request_body = $3::jsonb AS matches, response_body AS response
     FROM api.order_requests WHERE user_id=$1 AND request_key=$2`,
    [userId, key, body],
  )
  if (saved && !saved.matches)
    throw new ApiError(
      409,
      'IDEMPOTENCY_KEY_CONFLICT',
      'La clave ya se usó para otra solicitud.',
      'Idempotency-Key',
    )
  return saved?.response
}

export async function remember(
  manager: EntityManager,
  key: string,
  body: string,
  order: StoredOrder,
) {
  await manager.query(
    `
    INSERT INTO api.order_requests (user_id,request_key,request_body,response_body)
    VALUES ($1,$2,$3::jsonb,$4::jsonb)`,
    [order.userId, key, body, JSON.stringify(order)],
  )
}
