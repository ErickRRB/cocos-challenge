import type { DataSource } from 'typeorm'
import { loadAccount, requireUser } from '../db/account-queries.js'
import { instrumentsById } from '../db/market-queries.js'
import { valuePortfolio } from './valuation.js'

export function getPortfolio(db: DataSource, userId: number) {
  return db.transaction('REPEATABLE READ', async (manager) => {
    await requireUser(manager, userId)
    const account = await loadAccount(manager, userId)
    const instruments = await instrumentsById(manager, [...account.positions.keys()])
    return valuePortfolio(userId, account, instruments)
  })
}
