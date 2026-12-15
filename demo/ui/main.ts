import '@fontsource-variable/inter'
import './style.css'
import { Decimal } from 'decimal.js'
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChartPie,
  ChevronDown,
  createElement,
  createIcons,
  Eye,
  EyeOff,
  FlaskConical,
  LockKeyhole,
  Minus,
  Plus,
  RotateCcw,
  Search,
  UserRound,
  Wallet,
  X,
} from 'lucide'
import type { Instrument } from '../../src/db/market-queries'
import type { valuePortfolio } from '../../src/portfolio/valuation'
import type { StoredOrder } from '../../src/orders/idempotency'

type Portfolio = ReturnType<typeof valuePortfolio>
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const btn = (id: string) => $<HTMLButtonElement>(id)
const units = $<HTMLInputElement>('units')
const price = $<HTMLInputElement>('price')
const picker = $<HTMLDialogElement>('picker')
const query = $<HTMLInputElement>('query')
const confirm = $<HTMLDialogElement>('confirm')
createIcons({
  icons: {
    ArrowLeftRight,
    ArrowRight,
    ArrowUpRight,
    CalendarDays,
    ChartPie,
    ChevronDown,
    Eye,
    FlaskConical,
    LockKeyhole,
    Minus,
    Plus,
    RotateCcw,
    Search,
    UserRound,
    Wallet,
    X,
  },
})
$('waves').innerHTML = Array.from(
  { length: 48 },
  (_, i) =>
    '<path d="M 245 ' +
    (170 + i * 2) +
    ' C 440 ' +
    (115 + i * 3) +
    ' 425 ' +
    (-70 + i * 4) +
    ' 590 ' +
    (38 + i * 2) +
    ' S 775 ' +
    (2 - i * 6) +
    ' 830 0" />',
).join('')

function sessionId(fresh = false) {
  const id = crypto.randomUUID()
  try {
    const session = (!fresh && sessionStorage.getItem('cocos-session')) || id
    sessionStorage.setItem('cocos-session', session)
    return session
  } catch {
    return id
  }
}
let session = sessionId()
let assets: Instrument[] = []
let data: Portfolio
let orders: StoredOrder[] = []
let selected: Instrument
let hidden = false,
  history = false,
  buy = true,
  limit = false,
  byAmount = false,
  sending = false
let retryOrder: { body: string; key: string } | undefined
let noticeTimer = 0

const formatter = new Intl.NumberFormat('es-AR')
const money = (amount: string | null | undefined) => {
  if (amount == null) return '—'
  const value = new Decimal(amount)
  const [whole, cents] = value.abs().toFixed(2).split('.')
  return (value.isNegative() ? '−$ ' : '$ ') + formatter.format(BigInt(whole)) + ',' + cents
}
const privateAmount = (amount: string | null) => (hidden ? '••••••' : money(amount))
const percent = (s: string | null) =>
  s == null
    ? '—'
    : '<span class="' +
      (s.startsWith('-') ? 'negative' : 'positive') +
      '">' +
      (Number(s) > 0 ? '+' : '') +
      s.replace('.', ',') +
      '%</span>'
const names: Record<string, string> = {
  PAMP: 'Pampa Holding',
  BMA: 'Banco Macro',
  METR: 'MetroGAS',
}
const logo = (ticker: string) =>
  '<span aria-hidden="true" class="logo ' +
  ticker +
  '">' +
  ({ PAMP: 'P', BMA: 'M', METR: 'M' }[ticker] ?? ticker.slice(0, 2)) +
  '</span>'
const assetName = (asset: Instrument) =>
  '<span class="assetName">' +
  logo(asset.ticker) +
  '<span><b>' +
  asset.ticker +
  '</b><small>' +
  (names[asset.ticker] ?? asset.name) +
  '</small></span></span>'
const statusText: Record<string, string> = {
  FILLED: 'Ejecutada',
  NEW: 'Pendiente',
  REJECTED: 'Rechazada',
  CANCELLED: 'Cancelada',
}
const fmtInput = (s: string) => s.replace('.', ',')
const normalized = (s: string) => s.trim().replace(',', '.')
function notify(message: string, error = false, retry?: () => void) {
  clearTimeout(noticeTimer)
  const notice = $('notice')
  notice.hidden = false
  notice.classList.toggle('error', error)
  notice.querySelector('span')!.textContent = message
  $('retry').hidden = !retry
  btn('retry').onclick = retry ?? null
  if (!retry) noticeTimer = window.setTimeout(() => (notice.hidden = true), 5500)
}
$('dismiss').onclick = () => {
  $('notice').hidden = true
}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/api/' + path, {
    ...init,
    headers: { 'X-Demo-Session': session, ...init?.headers },
    signal: AbortSignal.timeout(22000),
  })
  if (!response.ok) {
    if (response.status >= 500) throw new Error()
    const result = await response.json<{ error: { message: string } }>()
    throw new RequestError(result.error.message)
  }
  return response.json<T>()
}
class RequestError extends Error {}

function showAccount() {
  $('total').textContent = privateAmount(data.totalValue)
  $('free').textContent = privateAmount(data.cash.available)
  $('held').textContent = privateAmount(data.cash.reserved)
  $('invested').textContent = privateAmount(
    data.totalValue ? new Decimal(data.totalValue).minus(data.cash.balance).toFixed(2) : null,
  )
  renderTable()
  estimate()
}

function renderTable() {
  pressed('holdings', !history)
  pressed('history', history)
  const headings = history
    ? ['Activo', 'Orden', 'Cantidad', 'Precio', 'Estado']
    : ['Activo', 'Cantidad', 'Precio / Día', 'Valuación', 'Rendimiento']
  const rows = history
    ? orders.map((o) => {
        const asset = assets.find((a) => a.id === o.instrumentId)!
        return (
          '<tr data-id="' +
          asset.id +
          '"><td><button>' +
          assetName(asset) +
          '</button></td><td>' +
          (o.side === 'BUY' ? 'Compra' : 'Venta') +
          '<small>' +
          (o.type === 'LIMIT' ? 'Límite' : 'Mercado') +
          ' · #' +
          o.id +
          '</small></td><td>' +
          o.quantity +
          '</td><td>' +
          money(o.price) +
          '</td><td><span class="badge ' +
          o.status +
          '">' +
          statusText[o.status] +
          '</span></td></tr>'
        )
      })
    : data.positions.map((p) => {
        const asset = assets.find((a) => a.id === p.instrumentId)!
        return (
          '<tr data-id="' +
          asset.id +
          '"><td><button>' +
          assetName(asset) +
          '</button></td><td>' +
          p.quantity +
          '<small>' +
          (p.availableQuantity !== p.quantity ? p.availableQuantity + ' disp.' : '') +
          '</small></td><td>' +
          money(p.lastPrice) +
          '<small>' +
          percent(p.dailyChangePct) +
          '</small></td><td>' +
          privateAmount(p.marketValue) +
          '</td><td>' +
          percent(p.openReturnPct) +
          '</td></tr>'
        )
      })
  $('table').innerHTML =
    '<table class="' +
    (history ? 'orders' : '') +
    '"><thead><tr>' +
    headings.map((h) => '<th>' + h + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.join('') +
    '</tbody></table>'
  if (!rows.length) $('table').textContent = 'No tenés posiciones abiertas.'
  document.querySelectorAll<HTMLTableRowElement>('#table tr[data-id]').forEach((row) => {
    row.onclick = () =>
      choose(
        assets.find((a) => a.id === Number(row.dataset.id))!,
        true,
      )
  })
}
function pressed(id: string, active: boolean) {
  $(id).setAttribute('aria-pressed', String(active))
}
function choose(asset: Instrument, scroll = false) {
  if (sending) return
  selected = asset
  $('chosen').innerHTML = assetName(asset)
  limit = asset.lastPrice === null
  price.value = fmtInput(asset.lastPrice ?? '')
  units.value = byAmount ? '10000' : '1'
  picker.close()
  estimate()
  if (scroll && matchMedia('(max-width: 920px)').matches)
    $('ticket').scrollIntoView({ block: 'start' })
}

function estimate() {
  if (!data || !selected) return
  const position = data.positions.find((p) => p.instrumentId === selected.id)
  const unitPrice = limit ? normalized(price.value) : selected.lastPrice
  const number = normalized(units.value)
  const validNumber = (s: string | null) =>
    !!s && /^\d{1,15}(?:\.\d{1,2})?$/.test(s) && new Decimal(s).gt(0)
  const validPrice = validNumber(unitPrice) && new Decimal(unitPrice!).lte('99999999.99')
  const quantity =
    validPrice && validNumber(number) && (byAmount || /^\d+$/.test(number))
      ? byAmount
        ? new Decimal(number).divToInt(unitPrice!)
        : new Decimal(number)
      : new Decimal(0)
  const ok = quantity.gt(0) && quantity.lte(2147483647)
  pressed('buy', buy)
  pressed('sell', !buy)
  pressed('market', !limit)
  pressed('limit', limit)
  btn('market').disabled = !selected.lastPrice
  btn('market').title = selected.lastPrice ? '' : 'Sin precio de mercado'
  $('limitField').hidden = !limit
  $('unitLabel').textContent = byAmount ? 'Monto en pesos' : 'Cantidad'
  $('modeText').textContent = byAmount ? 'Usar cantidad' : 'Usar monto'
  $('last').textContent = selected.lastPrice ? money(selected.lastPrice) : 'Sin cotización'
  $('resources').textContent = buy ? 'Disponible' : 'Para vender'
  $('available').textContent = buy
    ? privateAmount(data.cash.available)
    : (position?.availableQuantity ?? 0) + ' acciones'
  $('value').textContent = ok ? money(quantity.mul(unitPrice!).toFixed(2)) : '—'
  $('submitLabel').textContent =
    (buy ? 'Comprar ' : 'Vender ') +
    (byAmount && ok ? quantity.toString() + ' ' : '') +
    selected.ticker
  btn('submit').disabled = !ok || sending
  $('submit').classList.toggle('sale', !buy)
  btn('minus').disabled = !validNumber(number) || new Decimal(number).lte(byAmount ? 1000 : 1)
}
function changeUnits(step: number) {
  const n = normalized(units.value)
  const previous = /^\d+(?:\.\d{1,2})?$/.test(n) ? new Decimal(n) : new Decimal(0)
  units.value = fmtInput(
    Decimal.max(1, previous.plus(step * (byAmount ? 1000 : 1))).toFixed(byAmount ? 2 : 0),
  )
  estimate()
}
function results(list: Instrument[]) {
  $('results').removeAttribute('aria-busy')
  $('results').inert = false
  $('results').innerHTML =
    list
      .map(
        (a) =>
          '<button class="pair" data-id="' +
          a.id +
          '">' +
          assetName(a) +
          '<span>' +
          (a.lastPrice ? money(a.lastPrice) : 'Sin cotización') +
          '</span></button>',
      )
      .join('') || '<p>Sin resultados</p>'
  $('results').scrollTop = 0
  $('results')
    .querySelectorAll('button')
    .forEach((b, i) => {
      b.onclick = () => choose(list[i], true)
    })
}
function search() {
  if (!assets.length || sending) return
  query.value = ''
  results(assets)
  picker.showModal()
  query.focus()
}
let timer = 0
query.oninput = () => {
  clearTimeout(timer)
  const key = query.value.trim()
  if (!key) return results(assets)
  const container = $('results')
  container.setAttribute('aria-busy', 'true')
  container.inert = true
  timer = window.setTimeout(() => void searchFor(key, container), 180)
}
async function searchFor(key: string, container: HTMLElement) {
  try {
    const list = await api<Instrument[]>('instruments?query=' + encodeURIComponent(key))
    if (key === query.value.trim()) results(list)
  } catch {
    if (key === query.value.trim()) container.textContent = 'No se pudo realizar la búsqueda.'
  } finally {
    if (key === query.value.trim()) {
      container.removeAttribute('aria-busy')
      container.inert = false
    }
  }
}
query.onkeydown = (e) => {
  if (e.key === 'Enter' && !$('results').inert) $('results').querySelector('button')?.click()
}
document.onkeydown = (e) => {
  if (
    e.key === '/' &&
    !(e.target instanceof HTMLInputElement) &&
    !document.querySelector('dialog[open]')
  ) {
    e.preventDefault()
    search()
  }
}
$('search').onclick = search
$('asset').onclick = search
$('eye').onclick = () => {
  if (!data) return
  hidden = !hidden
  $('eye').replaceChildren(createElement(hidden ? EyeOff : Eye))
  $('eye').setAttribute('aria-label', hidden ? 'Mostrar saldos' : 'Ocultar saldos')
  showAccount()
}
$('holdings').onclick = () => {
  historyRequest++
  $('history').removeAttribute('aria-busy')
  history = false
  renderTable()
}
let historyRequest = 0
async function showHistory() {
  const id = ++historyRequest
  $('history').setAttribute('aria-busy', 'true')
  try {
    const list = await api<StoredOrder[]>('demo/history')
    if (id !== historyRequest) return
    orders = list
    history = true
    renderTable()
  } catch {
    notify('No se pudieron cargar las órdenes.', true)
  } finally {
    if (id === historyRequest) $('history').removeAttribute('aria-busy')
  }
}
$('history').onclick = () => void showHistory()
$('buy').onclick = () => {
  buy = true
  estimate()
}
$('sell').onclick = () => {
  buy = false
  estimate()
}
$('market').onclick = () => {
  limit = false
  estimate()
}
$('limit').onclick = () => {
  limit = true
  estimate()
}
$('mode').onclick = () => {
  byAmount = !byAmount
  units.inputMode = byAmount ? 'decimal' : 'numeric'
  units.value = byAmount ? '10000' : '1'
  estimate()
}
$('minus').onclick = () => changeUnits(-1)
$('plus').onclick = () => changeUnits(1)
units.oninput = price.oninput = estimate
$('reset').onclick = () => {
  if (!sending) confirm.showModal()
}
document
  .querySelectorAll<HTMLButtonElement>('.close')
  .forEach((b) => (b.onclick = () => b.closest('dialog')!.close()))
$('restart').onclick = () => {
  confirm.close()
  session = sessionId(true)
  retryOrder = undefined
  history = false
  historyRequest++
  $('history').removeAttribute('aria-busy')
  buy = true
  byAmount = false
  units.inputMode = 'numeric'
  void load()
}

async function load() {
  $('notice').hidden = true
  $('loading').hidden = false
  document.querySelector('main')!.inert = true
  try {
    const [account, list] = await Promise.all([
      api<Portfolio>('users/1/portfolio'),
      api<Instrument[]>('demo/catalog'),
    ])
    data = account
    assets = list
    choose(assets.find((a) => a.ticker === 'PAMP')!)
    showAccount()
    document.querySelector('main')!.inert = false
  } catch {
    notify('No se pudo cargar el portfolio.', true, () => void load())
  } finally {
    $('loading').hidden = true
  }
}

async function submit() {
  if (btn('submit').disabled || sending) return
  const body = JSON.stringify({
    instrumentId: selected.id,
    side: buy ? 'BUY' : 'SELL',
    type: limit ? 'LIMIT' : 'MARKET',
    ...(byAmount ? { amount: normalized(units.value) } : { quantity: Number(units.value) }),
    ...(limit ? { price: normalized(price.value) } : {}),
  })
  if (retryOrder?.body !== body) retryOrder = { body, key: crypto.randomUUID() }
  const ticker = selected.ticker
  sending = true
  $('ticket').inert = true
  btn('submit').setAttribute('aria-busy', 'true')
  $('notice').hidden = true
  try {
    const order = await api<StoredOrder>('users/1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': retryOrder.key },
      body,
    })
    data = await api<Portfolio>('users/1/portfolio')
    retryOrder = undefined
    showAccount()
    if (history) void showHistory()
    const rejected = order.status === 'REJECTED'
    const detail = rejected
      ? order.rejectionReason === 'INSUFFICIENT_FUNDS'
        ? 'Fondos insuficientes'
        : 'Acciones insuficientes'
      : order.quantity + ' ' + ticker + ' · ' + money(order.orderValue)
    notify('Orden ' + statusText[order.status].toLowerCase() + ' · ' + detail, rejected)
  } catch (error) {
    if (error instanceof RequestError) {
      retryOrder = undefined
      notify(error.message, true)
    } else
      notify(
        'No se pudo verificar la orden. Volvé a enviarla sin modificarla para reintentar.',
        true,
      )
  } finally {
    sending = false
    $('ticket').inert = false
    btn('submit').removeAttribute('aria-busy')
    estimate()
  }
}
$('ticket').onsubmit = (e) => {
  e.preventDefault()
  void submit()
}
void load()
