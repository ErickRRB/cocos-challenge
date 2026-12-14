import { buildApp } from './app.js'
import { createDataSource } from './db/data-source.js'

const database = createDataSource(
  process.env.DATABASE_URL ?? 'postgresql://cocos:cocos@127.0.0.1:5433/cocos',
)
const app = buildApp(database, true)

try {
  await app.listen({
    host: process.env.HOST ?? '127.0.0.1',
    port: Number(process.env.PORT ?? 3000),
  })
  const shutdown = () => {
    app.close().catch((error: unknown) => {
      app.log.error(error)
      process.exitCode = 1
    })
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
} catch (error) {
  app.log.error(error)
  await app.close()
  process.exitCode = 1
}
