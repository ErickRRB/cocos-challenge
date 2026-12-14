import { DurableObject } from 'cloudflare:workers'
import { accountState } from '../../src/account/account-state'
import { valuePortfolio } from '../../src/portfolio/valuation'
import { evaluateOrder, type OrderInput } from '../../src/orders/evaluate-order'
import { canonicalRequest, type StoredOrder } from '../../src/orders/idempotency'
import { DomainError, maxInt } from '../../src/domain'
import type { seed } from '../seed'

declare const __SEED__: typeof seed
const { instruments, movements } = __SEED__
const lifetime = 24 * 60 * 60 * 1000

function failure(status: number, message: string) {
  return { status, body: { error: message } }
}

function valid(value: unknown): value is OrderInput {
  if (!value || typeof value !== 'object') return false
  const data = value as Record<string, unknown>
  if (
    Object.keys(data).some(
      (k) => !['side', 'type', 'instrumentId', 'quantity', 'amount', 'price'].includes(k),
    )
  )
    return false
  const int = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= maxInt
  const money = (v: unknown): v is string =>
    typeof v === 'string' && /^\d{1,18}(?:\.\d{1,2})?$/.test(v) && /[1-9]/.test(v)
  return (
    int(data.instrumentId) &&
    (data.side === 'BUY' || data.side === 'SELL') &&
    (data.type === 'MARKET'
      ? !('price' in data)
      : data.type === 'LIMIT' && money(data.price) && data.price.split('.')[0].length <= 8) &&
    ('quantity' in data ? !('amount' in data) && int(data.quantity) : money(data.amount))
  )
}

export class DemoAccount extends DurableObject {
  private sql = this.ctx.storage.sql

  constructor(state: DurableObjectState, env: Env) {
    super(state, env)
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, key TEXT UNIQUE, request TEXT, result TEXT)',
    )
  }

  private history() {
    const rows = this.sql
      .exec<{ result: string }>('SELECT result FROM orders ORDER BY id')
      .toArray()
    return rows.map((row) => JSON.parse(row.result) as StoredOrder)
  }

  private snapshot() {
    const orders = this.history()
    const state = accountState([...movements, ...orders.map((o) => ({ ...o, size: o.quantity }))])
    return { orders, state }
  }

  portfolio() {
    const { orders, state } = this.snapshot()
    const original = movements
      .map((row, i) => ({ id: i + 1, quantity: row.size, ...row }))
      .filter((row) => row.side === 'BUY' || row.side === 'SELL')
    return { ...valuePortfolio(1, state, instruments), orders: [...original, ...orders].reverse() }
  }

  async place(input: OrderInput, key: string) {
    const body = JSON.stringify(JSON.parse(canonicalRequest(input)), Object.keys(input).sort())
    const saved = this.sql
      .exec<{ request: string; result: string }>(
        'SELECT request,result FROM orders WHERE key=?',
        key,
      )
      .toArray()[0]
    if (saved)
      return saved.request === body
        ? { status: 201, body: JSON.parse(saved.result) as StoredOrder, replayed: true }
        : failure(409, 'Esta clave ya se usó para otra orden.')
    const asset = instruments.find((item) => item.id === input.instrumentId)
    if (!asset) return failure(404, 'El activo no existe.')
    const { orders, state } = this.snapshot()
    if (orders.length >= 100)
      return failure(409, 'Llegaste a 100 órdenes. Reiniciá la demo para seguir operando.')
    try {
      const result = {
        id: movements.length + orders.length + 1,
        userId: 1,
        ...evaluateOrder(input, asset, state),
      }
      this.sql.exec(
        'INSERT INTO orders VALUES(?,?,?,?)',
        result.id,
        key,
        body,
        JSON.stringify(result),
      )
      await this.ctx.storage.setAlarm(Date.now() + lifetime)
      return { status: 201, body: result, replayed: false }
    } catch (error) {
      if (error instanceof DomainError) return failure(422, error.message)
      throw error
    }
  }

  alarm() {
    this.sql.exec('DELETE FROM orders')
  }
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

export default {
  async fetch(request, _env, ctx): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url)
    if (request.method === 'GET' && pathname === '/api/instruments') {
      const query = (searchParams.get('query') ?? '').trim().toLowerCase()
      return json(
        instruments.filter(
          (i) => i.ticker.toLowerCase().includes(query) || i.name.toLowerCase().includes(query),
        ),
      )
    }
    if (!['/api/users/1/portfolio', '/api/users/1/orders'].includes(pathname))
      return json({ error: 'Ruta inexistente.' }, 404)
    const session = request.headers.get('X-Demo-Session')
    if (!session || !/^[0-9a-f-]{36}$/.test(session))
      return json({ error: 'Sesión inválida.' }, 400)
    const account = ctx.exports.DemoAccount.getByName(session)
    if (request.method === 'GET' && pathname.endsWith('/portfolio'))
      return json(await account.portfolio())
    if (request.method !== 'POST' || !pathname.endsWith('/orders'))
      return json({ error: 'Método inválido.' }, 405)
    const key = request.headers.get('Idempotency-Key') ?? crypto.randomUUID()
    if (!/^[a-zA-Z0-9_.:-]{1,128}$/.test(key)) return json({ error: 'Clave inválida.' }, 400)
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      return json({ error: 'Se requiere JSON.' }, 415)
    if (Number(request.headers.get('content-length') ?? Infinity) > 1024)
      return json({ error: 'Solicitud demasiado grande.' }, 413)
    const input: unknown = await request.json().catch(() => null)
    if (!valid(input)) return json({ error: 'Revisá la cantidad, el monto y el precio.' }, 400)
    const result = await account.place(input, key)
    return json(
      result.body,
      result.status,
      'replayed' in result ? { 'Idempotency-Replayed': String(result.replayed) } : {},
    )
  },
} satisfies ExportedHandler
