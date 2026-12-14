import { defineConfig, exports } from 'cf/config'
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'cocos-challenge-demo',
    compatibilityDate: '2026-12-14',
    entrypoint,
    workersDev: true,
    observability: { enabled: true, traces: { enabled: true } },
    exports: { DemoAccount: exports.durableObject({ storage: 'sqlite' }) },
  },
})
