import Fastify from 'fastify'
import type { DataSource } from 'typeorm'
import { registerErrors } from './http.js'
import { portfolioRoutes } from './portfolio/routes.js'
import { instrumentRoutes } from './instruments/routes.js'
import { orderRoutes } from './orders/routes.js'

export function buildApp(database: DataSource, logger = false) {
  const app = createHttpApi(() => database, { logger })
  app.addHook('onReady', async () => {
    await database.initialize()
  })
  app.addHook('onClose', async () => {
    if (database.isInitialized) await database.destroy()
  })
  return app
}

// Node shares a pool. Workers supply a request-scoped connection to the same routes.
export function createHttpApi(
  database: () => DataSource,
  options: { logger?: boolean; pluginTimeout?: number } = {},
) {
  const app = Fastify({
    ...options,
    ajv: {
      customOptions: { coerceTypes: false, removeAdditional: false, useDefaults: false },
    },
  })

  registerErrors(app)
  portfolioRoutes(app, database)
  instrumentRoutes(app, database)
  orderRoutes(app, database)
  return app
}
