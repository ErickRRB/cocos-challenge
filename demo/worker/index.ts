import { AsyncLocalStorage } from 'node:async_hooks'
import { handleAsNodeRequest } from 'cloudflare:node'
import { DurableObject } from 'cloudflare:workers'
import type { DataSource } from 'typeorm'
import { createHttpApi } from '../../src/app'
import { createDataSource } from '../../src/db/data-source'
import { searchInstruments } from '../../src/instruments/search-instruments'

// Keep only the expiry handler for sessions created by the previous version.
export class DemoAccount extends DurableObject {
  async alarm() {
    await this.ctx.storage.deleteAll()
  }
}

const context = new AsyncLocalStorage<DataSource>()
function database() {
  const db = context.getStore()
  if (!db) throw new Error('Missing database context')
  return db
}

// Fastify compiles route schemas at Worker startup, before request processing.
const app = createHttpApi(database, { pluginTimeout: 0 })
app.get('/demo/catalog', () => searchInstruments(database().manager, ''))
app.get<{ Params: { id: string } }>('/demo/history/:id', (request) =>
  database().query(
    `SELECT id, instrumentid AS "instrumentId", side, type, size AS quantity, price, status
     FROM orders WHERE userid=$1 AND side IN ('BUY','SELL') ORDER BY datetime DESC, id DESC`,
    [request.params.id],
  ),
)
await app.ready()
app.server.listen(8080)

type Bindings = { DATABASE?: Hyperdrive }
const failure = (status: number, message: string) =>
  Response.json({ error: { message } }, { status, headers: { 'Cache-Control': 'no-store' } })

export default {
  async scheduled(_event, env) {
    if (!env.DATABASE) throw new Error('Missing database')
    const db = createDataSource(env.DATABASE.connectionString)
    await db.initialize()
    try {
      await db.query('SELECT api.expire_demo_sessions()')
    } finally {
      await db.destroy()
    }
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const path = url.pathname
    const writing = request.method === 'POST'
    const account = path === '/api/users/1/portfolio' || path === '/api/demo/history'
    if (
      writing
        ? path !== '/api/users/1/orders'
        : request.method !== 'GET' ||
          (!account && path !== '/api/instruments' && path !== '/api/demo/catalog')
    )
      return failure(404, 'Ruta inexistente.')
    const session = request.headers.get('X-Demo-Session')
    if ((account || writing) && !session?.match(/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i))
      return failure(400, 'Sesión inválida.')
    if (writing && Number(request.headers.get('Content-Length') ?? Infinity) > 1024)
      return failure(413, 'Solicitud demasiado grande.')
    if (!env.DATABASE) return failure(503, 'Falta configurar PostgreSQL.')
    const db = createDataSource(env.DATABASE.connectionString)
    try {
      await db.initialize()
      url.pathname = path.slice(4)
      if (account || writing) {
        const [row] = await db.query<{ id: number }[]>('SELECT api.demo_user($1,$2) AS id', [
          session,
          writing,
        ])
        if (!row || (writing && row.id === 1)) throw new Error('Missing demo account')
        url.pathname =
          path === '/api/demo/history'
            ? '/demo/history/' + row.id
            : url.pathname.replace('/users/1/', '/users/' + row.id + '/')
      }
      const response = await context.run(db, () =>
        handleAsNodeRequest(8080, new Request(url, request), env, ctx),
      )
      const headers = new Headers(response.headers)
      headers.set('Cache-Control', 'no-store')
      headers.set('X-Demo-Backend', 'Fastify / TypeORM / PostgreSQL')
      if (headers.has('Location'))
        headers.set(
          'Location',
          '/api' + headers.get('Location')!.replace(/^\/users\/\d+\//, '/users/1/'),
        )
      return new Response(response.body, { status: response.status, headers })
    } catch (error) {
      console.error('Demo request failed', error instanceof Error ? error.name : 'unknown')
      return failure(503, 'No se pudo conectar a la cuenta de prueba.')
    } finally {
      if (db.isInitialized) ctx.waitUntil(db.destroy())
    }
  },
} satisfies ExportedHandler<Bindings>
