import { test, expect, devices, type Page } from '@playwright/test'

const profiles = [
  { name: 'desktop', viewport: { width: 1440, height: 960 } },
  { name: 'tablet', viewport: devices['iPad Pro 11'].viewport },
  { name: 'mobile', viewport: devices['iPhone 13'].viewport },
]
const geometry = (page: Page) =>
  page.evaluate(() =>
    ['.balance', '.positions', '#ticket', '#asset', '#units', '#submit'].map((selector) => {
      const { x, y, width, height } = document.querySelector(selector)!.getBoundingClientRect()
      return [x + scrollX, y + scrollY, width, height]
    }),
  )

for (const { name, viewport } of profiles) {
  test(name + ' stable layout and orders', async ({ page }) => {
    page.on('pageerror', (e) => console.error(e.message))
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    let unlock!: () => void
    const waiting = new Promise<void>((r) => {
      unlock = r
    })
    await page.route(
      '**/api/users/1/portfolio',
      async (route) => {
        await waiting
        await route.continue()
      },
      { times: 1 },
    )
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('#loading')).toBeVisible()
    const before = await geometry(page)
    unlock()
    await expect(page.locator('#total')).toContainText('889.756,00', { timeout: 12000 })
    await expect(page.locator('#free')).toContainText('627.500,00')
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(viewport.width)
    await page.screenshot({ path: 'test-results/' + name + '.jpg', quality: 88, fullPage: true })
    expect(await geometry(page)).toEqual(before)
    await page.locator('#mode').click()
    await expect(page.locator('#value')).toContainText('9.258,50')
    let release!: () => void
    const delay = new Promise<void>((r) => {
      release = r
    })
    await page.route(
      '**/api/users/1/orders',
      async (route) => {
        await delay
        await route.continue()
      },
      { times: 1 },
    )
    const ready = await geometry(page)
    await page.locator('#submit').click()
    await expect(page.locator('#submit')).toHaveAttribute('aria-busy', 'true')
    expect(await geometry(page)).toEqual(ready)
    release()
    await expect(page.locator('#notice')).toContainText('ejecutada')
    await expect(page.locator('#free')).toContainText('618.241,50')
    expect(await geometry(page)).toEqual(ready)
    await page.reload()
    await expect(page.locator('#free')).toContainText('618.241,50')
    await page.locator('#asset').click()
    const search = page.waitForResponse('**/api/instruments?query=phoenix')
    await page.locator('#query').fill('phoenix')
    expect((await search).status()).toBe(200)
    await page.locator('#results button').first().click()
    await expect(page.locator('#market')).toBeDisabled()
    await page.locator('#price').fill('100')
    await page.locator('#units').fill('10')
    await page.locator('#submit').click()
    await expect(page.locator('#notice')).toContainText('pendiente')
    await expect(page.locator('#free')).toContainText('617.241,50')
    await page.locator('#history').click()
    await expect(page.locator('tbody tr').first()).toContainText('PGR')
    await page.locator('#reset').click()
    await page.locator('#restart').click()
    await expect(page.locator('#free')).toContainText('627.500,00')
  })
}

test('two independent evaluators, rejection and retry', async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  const other = await browser.newContext({ baseURL })
  try {
    const peer = await other.newPage()
    await Promise.all([page.goto('/'), peer.goto('/')])
    await expect(page.locator('#free')).toContainText('627.500,00')
    await expect(peer.locator('#free')).toContainText('627.500,00')
    await page.locator('#sell').click()
    await page.locator('#units').fill('41')
    await page.locator('#submit').click()
    await expect(page.locator('#notice')).toContainText('rechazada')
    await page.locator('#units').fill('10')
    await page.locator('#submit').click()
    await expect(page.locator('#free')).toContainText('636.758,50')
    await peer.reload()
    await expect(peer.locator('#free')).toContainText('627.500,00')
    const session = await page.evaluate(() => sessionStorage.getItem('cocos-session'))
    const post = (amount: string) =>
      context.request.post('/api/users/1/orders', {
        headers: { 'X-Demo-Session': session!, 'Idempotency-Key': 'demo-retry' },
        data: { type: 'MARKET', side: 'BUY', amount, instrumentId: 47 },
      })
    const orders = await Promise.all([post('10000'), post('10000.00')])
    expect(orders.map((o) => o.status())).toEqual([201, 201])
    expect(await orders[0].json()).toEqual(await orders[1].json())
    expect((await post('15000')).status()).toBe(409)
    await page.reload()
    await expect(page.locator('#free')).toContainText('627.500,00')
  } finally {
    await other.close()
  }
})

test('the demo uses the API validation and never exposes a different account', async ({
  request,
}) => {
  const headers = { 'X-Demo-Session': crypto.randomUUID() }
  const response = await request.post('/api/users/1/orders', {
    headers,
    data: { instrumentId: 47, side: 'BUY', type: 'LIMIT', quantity: 1 },
  })
  expect(response.status()).toBe(400)
  expect(await response.json()).toMatchObject({
    error: { code: 'VALIDATION_ERROR', field: 'price' },
  })
  expect((await request.get('/api/users/2/portfolio', { headers })).status()).toBe(404)
  const portfolio = await request.get('/api/users/1/portfolio', { headers })
  expect(portfolio.headers()['x-demo-backend']).toBe('Fastify / TypeORM / PostgreSQL')
  expect(await portfolio.json()).toMatchObject({ cash: { available: '627500.00' } })
})
