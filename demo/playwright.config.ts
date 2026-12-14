import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  timeout: 60000,
  workers: 1,
  use: {
    channel: process.env.PW_CHANNEL || undefined,
    baseURL: process.env.DEMO_URL ?? 'http://localhost:5173',
    trace: 'off',
  },
  projects: [{ name: 'cocos-demo' }],
})
