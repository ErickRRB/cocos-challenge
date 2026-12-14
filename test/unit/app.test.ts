import { describe, expect, it, vi } from 'vitest'
import { buildApp } from '../../src/app.js'
import { createDataSource } from '../../src/db/data-source.js'

describe('Fastify setup', () => {
  it('rejects unexpected fields and implicit conversions in JSON bodies', async () => {
    const db = createDataSource('postgresql://localhost/cocos_test')
    const initialize = vi.spyOn(db, 'initialize').mockResolvedValue(db)
    const app = buildApp(db)
    app.post(
      '/probe',
      {
        schema: {
          body: {
            type: 'object',
            properties: { amount: { type: 'string' } },
            additionalProperties: false,
            required: ['amount'],
          },
        },
      },
      () => ({ ok: true }),
    )

    try {
      const send = (payload: Record<string, unknown>) =>
        app.inject({ method: 'POST', url: '/probe', payload })
      expect((await send({ amount: '10.00' })).statusCode).toBe(200)
      expect((await send({ amount: 10 })).statusCode).toBe(400)
      expect((await send({ amount: '10.00', extra: true })).statusCode).toBe(400)
      expect(initialize).toHaveBeenCalledOnce()
    } finally {
      await app.close()
    }
  })
})
