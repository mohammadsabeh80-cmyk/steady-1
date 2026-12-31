// Renders the PNG icons from public/icon.svg with Playwright's Chromium.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')
const svg = readFileSync(new URL('../public/icon.svg', import.meta.url), 'utf8'), square = svg.replace(' rx="112"', '')
const b = await chromium.launch()
for (const [name, size, art] of [['icon-192', 192, svg], ['icon-512', 512, svg], ['icon-maskable', 512, square], ['apple-touch-icon', 180, square]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } })
  await p.setContent(`<style>body{margin:0}svg{display:block;width:${size}px}</style>${art}`)
  await p.screenshot({ path: new URL(`../public/${name}.png`, import.meta.url).pathname, omitBackground: true })
}
await b.close()
