import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const preview = process.env.VITE_PREVIEW === '1'
// Nothing may be loaded from, or sent to, another host.
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"

export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  plugins: [
    preact(),
    { name: 'csp', apply: 'build', transformIndexHtml: () => (preview ? [] : [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }]) },
    VitePWA({
      disable: preview,
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png', 'icon.svg'],
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,svg,png}'], navigateFallback: 'index.html' },
      manifest: {
        id: './', name: 'Steady: autism daily record', short_name: 'Steady', description: 'Daily, weekly and monthly monitoring for children with autism. Works offline and keeps records on the phone.',
        start_url: './', scope: './', display: 'standalone', orientation: 'portrait', background_color: '#12505b', theme_color: '#12505b', categories: ['health', 'medical'], lang: 'en',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/unit/**/*.test.ts'] },
})
