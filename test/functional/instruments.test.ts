import { beforeAll, afterAll, it, expect } from 'vitest'
import { buildApp } from '../../src/app.js'
import { testDatabase } from '../fixtures/database.js'

const app = buildApp(testDatabase())
beforeAll(async () => {
  await app.ready()
})
afterAll(async () => {
  await app.close()
})

it('searches tickers and names and keeps unpriced shares', async () => {
  expect((await app.inject('/instruments?query=%20paMp%20')).json()).toEqual([
    {
      id: 47,
      ticker: 'PAMP',
      name: 'Pampa Holding S.A.',
      lastPrice: '925.85',
      priceDate: '2023-07-14',
    },
  ])
  expect((await app.inject('/instruments?query=Phoenix')).json()).toEqual([
    { id: 3, ticker: 'PGR', name: 'Phoenix Global Resources', lastPrice: null, priceDate: null },
  ])
  for (const term of ['PESOS', '%25', '_', 'xyzxyz']) {
    const response = await app.inject('/instruments?query=' + term)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual([])
  }
})

it('rejects missing, blank, repeated and unknown parameters', async () => {
  for (const query of ['', '?query=%20', '?query=x&query=y', '?query=x&bad=1']) {
    expect((await app.inject('/instruments' + query)).statusCode).toBe(400)
  }
})
