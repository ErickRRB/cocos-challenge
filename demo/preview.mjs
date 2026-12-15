import { Miniflare, convertV4MiniflareOptions } from 'miniflare'

// Fastify compiles its schemas during startup. Test the built module, outside Vite HMR.
const output = '.cloudflare/output/v1/workers/default'
const runtime = new Miniflare(
  convertV4MiniflareOptions({
    host: '127.0.0.1',
    port: 5173,
    modules: true,
    scriptPath: output + '/bundle/index.js',
    compatibilityDate: '2026-12-14',
    compatibilityFlags: ['nodejs_compat'],
    assets: { directory: output + '/assets', routerConfig: { has_user_worker: true } },
    durableObjects: { DemoAccount: { className: 'DemoAccount', useSQLite: true } },
    hyperdrives: { DATABASE: 'postgresql://cocos:cocos@127.0.0.1:55489/cocos' },
  }),
)
console.log('Cocos Demo', (await runtime.ready).href)
