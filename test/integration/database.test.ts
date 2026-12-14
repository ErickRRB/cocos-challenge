import { Decimal } from 'decimal.js'
import { assert, expect, it } from 'vitest'
import { buildApp } from '../../src/app.js'
import { testDatabase } from '../fixtures/database.js'

it('connects to the isolated seed, keeps decimal precision and closes the pool', async () => {
  const db = testDatabase()
  const app = buildApp(db)
  try {
    await app.ready()
    const [row] = await db.query<{ database: string; price: string; orders: number }[]>(`
      SELECT current_database() AS database, m.close AS price,
             (SELECT count(*)::int FROM orders WHERE userid = 1) AS orders
      FROM marketdata m
      JOIN instruments i ON i.id = m.instrumentid
      WHERE i.ticker = 'PAMP'
      ORDER BY m.date DESC
      LIMIT 1
    `)
    assert(row)
    expect(row).toEqual({ database: 'cocos_test', price: '925.85', orders: 11 })
    expect(new Decimal(row.price).times(10).toFixed(2)).toBe('9258.50')
  } finally {
    await app.close()
  }
  expect(db.isInitialized).toBe(false)
})
