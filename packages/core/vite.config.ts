import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
/** Un solo archivo JavaScript sin dependencias del navegador. Android lo cargará en QuickJS. */
export default defineConfig({
  build: { target: 'es2020', lib: { entry: fileURLToPath(new URL('./src/index.ts', import.meta.url)), formats: ['iife'], name: 'HunterCore', fileName: () => 'hunter-core.js' } },
})
