import type { EntityManager } from 'typeorm'
import { accountState, type Movement } from '../account/account-state.js'
import { ApiError } from '../http.js'

export async function requireUser(manager: EntityManager, userId: number, lock = false) {
  const users = await manager.query<{ id: number }[]>(
    'SELECT id FROM users WHERE id = $1' + (lock ? ' FOR UPDATE' : ''),
    [userId],
  )
  if (!users.length) throw new ApiError(404, 'USER_NOT_FOUND', 'El usuario no existe.', 'userId')
}

export async function loadAccount(manager: EntityManager, userId: number) {
  const movements = await manager.query<Movement[]>(
    `
    SELECT instrumentid AS "instrumentId", side, status, size, price
    FROM orders WHERE userid = $1 AND status IN ('FILLED','NEW')
    ORDER BY datetime, id`,
    [userId],
  )
  return accountState(movements)
}
