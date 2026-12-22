import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  // Rutas relativas: la carpeta dist funciona en cualquier subdirectorio de un hosting estático.
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'HUNTER SYSTEM', short_name: 'Hunter', lang: 'es',
        description: 'Compañero personal de entrenamiento con progresión RPG.',
        theme_color: '#070a14', background_color: '#070a14', display: 'standalone',
        start_url: './', scope: './', categories: ['fitness', 'health'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globIgnores: ['**/html2canvas*', '**/purify*', '**/index.es*'], globPatterns: ['**/*.{js,css,html,png,woff2,svg}'], maximumFileSizeToCacheInBytes: 4_000_000 },
    }),
  ],
  build: { chunkSizeWarningLimit: 900 },
  test: { name: 'web', environment: 'node', include: ['tests/**/*.test.ts'] },
})
