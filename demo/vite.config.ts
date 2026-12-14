import { defineConfig } from 'vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import { seed } from './seed.ts'

export default defineConfig({ plugins: [cloudflare()], define: { __SEED__: JSON.stringify(seed) } })
