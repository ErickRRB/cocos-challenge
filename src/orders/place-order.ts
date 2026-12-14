import type { DataSource } from 'typeorm'
import { loadAccount, requireUser } from '../db/account-queries.js'
import { instrumentsById } from '../db/market-queries.js'
import { ApiError } from '../http.js'
import { evaluateOrder, type OrderInput } from './evaluate-order.js'
import { canonicalRequest, remember, replay } from './idempotency.js'

export function placeOrder(db: DataSource, userId: number, input: OrderInput, key?: string) {
  return db.transaction('READ COMMITTED', async (manager) => {
    // Read the ledger in a new statement AFTER obtaining the per-account lock.
    await requireUser(manager, userId, true)
    const body = key ? canonicalRequest(input) : undefined
    if (key && body) {
      const saved = await replay(manager, userId, key, body)
      if (saved) return { order: saved, replayed: true }
    }
    const [instrument] = await instrumentsById(manager, [input.instrumentId])
    if (!instrument)
      throw new ApiError(404, 'INSTRUMENT_NOT_FOUND', 'El instrumento no existe.', 'instrumentId')
    const account = await loadAccount(manager, userId)
    const order = evaluateOrder(input, instrument, account)
    const [created] = await manager.query<{ id: number }[]>(
      `
      INSERT INTO orders (userid,instrumentid,side,type,size,price,status,datetime)
      VALUES ($1,$2,$3,$4,$5,$6,$7,clock_timestamp() AT TIME ZONE 'UTC')
      RETURNING id`,
      [
        userId,
        order.instrumentId,
        order.side,
        order.type,
        order.quantity,
        order.price,
        order.status,
      ],
    )
    if (!created) throw new Error('Order insert returned no id')
    const result = { id: created.id, userId, ...order }
    if (key && body) await remember(manager, key, body, result)
    return { order: result, replayed: false }
  })
}
