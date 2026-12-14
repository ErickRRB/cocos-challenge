import Fastify from 'fastify'
import type { DataSource } from 'typeorm'
import { registerErrors } from './http.js'
import { portfolioRoutes } from './portfolio/routes.js'
import { instrumentRoutes } from './instruments/routes.js'
import { orderRoutes } from './orders/routes.js'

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

  registerErrors(app)
  portfolioRoutes(app, database)
  instrumentRoutes(app, database)
  orderRoutes(app, database)
  return app
}
