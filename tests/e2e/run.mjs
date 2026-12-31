// End-to-end check of the production build on an emulated phone. Usage: node tests/e2e/run.mjs [flow|light|dark|small|all] [screenshot-dir]
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const part = process.argv[2] ?? 'all', shots = process.argv[3], port = 4179 + Math.max(0, ['flow', 'light', 'dark', 'small'].indexOf(part)); if (shots) mkdirSync(shots, { recursive: true })
const dist = new URL('../../dist/', import.meta.url).pathname, mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const srv = createServer((q, r) => {
  const f = normalize(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')
  try { const body = readFileSync(join(dist, f)); r.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }).end(body) } catch { r.writeHead(404).end() }
}), url = `http://localhost:${port}/`
await new Promise((r) => srv.listen(port, r))
const b = await chromium.launch(), errors = []
const phone = async (extra = {}) => {
  const c = await b.newContext({ ...devices['Pixel 7'], acceptDownloads: true, ...extra }), p = await c.newPage()
  p.setDefaultTimeout(6000)
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await p.addInitScript(() => { navigator.canShare = () => false })
  return { c, p }
}
const step = async (name, f) => { await f(); console.log('ok  ', name) }
const fits = async (p, where) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `sideways scroll on ${where}`)
const btn = (p, name, exact = true) => p.getByRole('button', { name, exact })
const save = async (p, make, ready) => { await btn(p, make).click(); const [d] = await Promise.all([p.waitForEvent('download'), btn(p, ready).click()]); return d.path() }
try {
  if (part === 'all' || part === 'flow') {
  const { c, p } = await phone()
  await p.goto(url)
  await step('add a child', async () => {
    await btn(p, 'Add your child').click(); await btn(p, 'Start recording').click()
    await p.getByText('Enter a name or nickname.').waitFor()
    await p.getByLabel('Name or nickname').fill('سامي'); await p.getByLabel('Date of birth').fill('2019-05-10')
    await btn(p, 'Add medicine').click(); await p.getByLabel('Name', { exact: true }).fill('Melatonin'); await p.getByLabel('Dose', { exact: true }).fill('2 mg')
    await p.getByLabel('New dose time').fill('19:30'); await btn(p, 'Add time').click()
    await btn(p, 'Add goal').click(); await p.getByLabel('Goal', { exact: true }).fill('Asks for help')
    await btn(p, 'Start recording').click(); await p.getByText('0 of 9 recorded').waitFor()
  })
  await step('sleep record with flag', async () => {
    await btn(p, /^Sleep/).click(); await p.getByLabel('In bed').fill('20:30'); await p.getByLabel('Asleep').fill('21:45'); await p.getByLabel('Woke up').fill('06:30')
    await p.getByText('1 h 15 min to fall asleep, 8 h 45 min of sleep').waitFor(); await p.getByText('Very slow to fall asleep').waitFor()
    await btn(p, 'Done').click(); await p.getByText('1 of 9 recorded').waitFor()
  })
  await step('food, new food, refusal', async () => {
    await btn(p, /^Food and drink/).click(); await p.getByLabel('Add to: Foods accepted').fill('Rice'); await btn(p, 'Add').click()
    await btn(p, 'More: Fluids').click(); await btn(p, 'Done').click(); await p.getByText('1 food, 1 cup of fluid').waitFor()
  })
  await step('quick none and undo', async () => {
    await btn(p, 'None: Safety').click(); await btn(p, 'Undo').click(); await btn(p, 'None: Safety').click(); await btn(p, 'None: Toilet').click(); await p.getByText('4 of 9 recorded').waitFor()
  })
  await step('meltdown timer survives a reload', async () => {
    await btn(p, 'Start meltdown timer').click(); await p.reload(); await btn(p, 'It is over').click()
    await btn(p, '7').click(); await btn(p, 'No clear trigger').click(); await btn(p, 'Crying').click(); await p.getByLabel('Details').first().fill('بعد المدرسة مباشرة')
    await btn(p, 'Save').click(); await p.getByText('Meltdown without a clear trigger').waitFor(); await fits(p, 'today with signs'); await btn(p, /^Meltdowns/).click(); await p.getByText('1 min, intensity 7, No clear trigger').waitFor()
    await btn(p, 'Done').click()
  })
  await step('an entry survives a reload straight after the tap, 25 times', async () => {
    for (let i = 0; i < 25; i++) {
      const on = i % 2 === 0
      await btn(p, on ? 'Start meltdown timer' : 'Cancel timer').click(); await p.reload(); await btn(p, on ? 'Cancel timer' : 'Start meltdown timer').waitFor()
    }
    await btn(p, 'Cancel timer').click()
  })
  await step('medicine dose', async () => { await btn(p, /^Medicines/).click(); await btn(p, 'Missed').click(); await p.getByText('Melatonin 19:30').waitFor(); await btn(p, 'Done').click(); await p.getByText('6 of 9 recorded').waitFor() })
  await step('monthly review', async () => {
    await p.getByRole('link', { name: 'Reviews' }).click(); await p.locator('section', { hasText: 'Monthly' }).getByRole('button').first().click()
    await p.getByLabel('Weight (kg)').fill('500'); await p.getByText('Enter a number from 2 to 200.').waitFor()
    await p.getByLabel('Weight (kg)').fill('22,5'); await p.getByLabel('Height (cm)').fill('120'); await p.getByText(/percentile/).first().waitFor()
    await btn(p, 'Finish review').click()
  })
  await step('weekly review', async () => {
    await btn(p, /^This week/).click(); await btn(p, '50%').click(); await btn(p, /^Worse Exhausted/).click(); await p.getByText('You need support too').waitFor(); await btn(p, 'Finish review').click()
  })
  await step('scale score', async () => { await btn(p, /^SRS-2/).click(); await p.getByLabel('Score').fill('72'); await btn(p, 'Save score').click(); await p.getByText(/^72$/).waitFor() })
  let pdf, backup
  await step('PDF with Arabic text', async () => {
    await p.goto(url + '#/report'); await p.getByLabel('Questions for this visit').fill('Is the sleep delay a side effect?\nهل نغيّر موعد الدواء؟')
    pdf = await save(p, 'Create PDF', 'Share or save the PDF'); assert.equal(readFileSync(pdf).subarray(0, 5).toString(), '%PDF-')
    if (shots) writeFileSync(`${shots}/arabic.pdf`, readFileSync(pdf))
  })
  await step('encrypted backup restores on another phone', async () => {
    await p.goto(url + '#/backup'); await p.getByLabel('Password (recommended)').fill('pw'); backup = await save(p, 'Create backup', 'Save the backup file')
    const { c: c2, p: q } = await phone(); await q.goto(url); await btn(q, 'Restore a backup').click()
    await q.locator('input[type=file]').setInputFiles(backup); await q.getByLabel('Backup password').fill('no'); await btn(q, 'Unlock and restore').click(); await q.getByText('Wrong password, or the file is damaged.').waitFor()
    await q.getByLabel('Backup password').fill('pw'); await btn(q, 'Unlock and restore').click(); await btn(q, 'Replace').click(); await q.getByText('6 of 9 recorded').waitFor(); await c2.close()
  })
  await step('calendar file', async () => { await p.goto(url + '#/reminders'); assert.match(readFileSync(await save(p, 'Create reminders', 'Open in the calendar'), 'utf8'), /Medicine: Melatonin 2 mg/) })
  await step('works offline after the first visit', async () => {
    await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500); await c.setOffline(true)
    await p.goto(url + '#/today'); await p.reload(); await p.getByText('6 of 9 recorded').waitFor()
    await p.goto(url + '#/report'); await btn(p, 'Create PDF').click(); await btn(p, 'Share or save the PDF').waitFor(); await c.setOffline(false)
  })
  await step('data cannot be sent to another host', async () => {
    const before = errors.length
    assert.equal(await p.evaluate(() => fetch('https://example.com/').then(() => 'sent', () => 'blocked')), 'blocked'); await p.waitForTimeout(100)
    assert.ok(errors.slice(before).some((e) => /Content Security Policy/.test(e))); errors.length = before
  })
  await c.close()
  }
  for (const [tag, opt] of [['light', { colorScheme: 'light' }], ['dark', { colorScheme: 'dark' }], ['small', { viewport: { width: 320, height: 640 } }]].filter(([t]) => part === 'all' || part === t)) await step(`every screen fits, ${tag}`, async () => {
    const { c, p } = await phone(opt); await p.goto(url); if (shots) await p.screenshot({ path: `${shots}/${tag}-welcome.png` })
    await btn(p, 'Explore with sample data').click(); await p.getByText('Needs attention').waitFor()
    const ev = await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('steady'); q.onsuccess = () => { const a = q.result.transaction('events').objectStore('events').getAll(); a.onsuccess = () => r(a.result.filter((e) => e.kind === 'meltdown').at(-1)) } }))
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    await p.goto(url + '#/reviews'); await btn(p, /^Last week/).click(); const week = new URL(p.url()).hash
    for (const [n, h] of [['today', '#/today'], ['reviews', '#/reviews'], ['trends', '#/trends'], ['report', '#/report'], ['settings', '#/settings'], ['sleep', `#/log/sleep/${today}`], ['food', `#/log/food/${today}`], ['event', `#/event/meltdown/${ev.date}/${ev.id}`], ['week', week], ['month', `#/month/${today.slice(0, 7)}`], ['child', '#/child/sample'], ['scale', '#/scale/abci'], ['backup', '#/backup'], ['about', '#/about']]) {
      await p.goto(url + h); await p.locator('h1, .who').first().waitFor(); await p.waitForTimeout(60); await fits(p, `${n} (${tag})`)
      const small = await p.evaluate(() => [...document.querySelectorAll('button,nav a')].filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.height < 36 }).map((x) => x.textContent)); assert.deepEqual(small, [], `small targets on ${n}`)
      if (shots) await p.screenshot({ path: `${shots}/${tag}-${n}.png`, fullPage: ['trends', 'event', 'week', 'report', 'month'].includes(n) })
    }
    if (shots && tag === 'light') { await p.goto(url + '#/report'); writeFileSync(`${shots}/sample.pdf`, readFileSync(await save(p, 'Create PDF', 'Share or save the PDF'))) }
    await c.close()
  })
  assert.deepEqual(errors, [])
  console.log('all passed, no console errors')
} catch (e) { console.error('FAILED', e.message, errors); process.exitCode = 1 } finally { await b.close(); srv.closeAllConnections(); srv.close() }
