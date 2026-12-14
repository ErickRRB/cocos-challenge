import Fastify from 'fastify'
import type { DataSource } from 'typeorm'

export function buildApp(database: DataSource, logger = false) {
  const app = Fastify({
    logger,
    ajv: {
      customOptions: { coerceTypes: false, removeAdditional: false, useDefaults: false },
    },
  })

  app.addHook('onReady', async () => {
    await database.initialize()
  })
  app.addHook('onClose', async () => {
    if (database.isInitialized) await database.destroy()
  })

  return app
}
