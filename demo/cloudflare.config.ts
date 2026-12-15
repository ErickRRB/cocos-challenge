import { bindings, defineConfig, exports, triggers } from 'cf/config'
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'cocos-challenge-demo',
    compatibilityDate: '2026-12-14',
    entrypoint,
    triggers: [triggers.scheduled({ schedule: '23 * * * *' })],
    workersDev: true,
    env: {
      DATABASE: process.env.HYPERDRIVE_ID
        ? bindings.hyperdrive({ id: process.env.HYPERDRIVE_ID })
        : undefined,
    },
    observability: { enabled: true, traces: { enabled: true } },
    exports: { DemoAccount: exports.durableObject({ storage: 'sqlite' }) },
  },
})
