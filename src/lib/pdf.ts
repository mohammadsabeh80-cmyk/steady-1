import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import { fmt, fmtFull } from './dates'
import { abcRow, harmRow, safetyRow, signName, type Report } from './report'

const W = 595.28, H = 841.89, M = 42
const INK = rgb(0.07, 0.16, 0.19), SOFT = rgb(0.33, 0.42, 0.45), LINE = rgb(0.82, 0.86, 0.87), BRAND = rgb(0.07, 0.31, 0.36), ACT = rgb(0.68, 0.13, 0.1), BAR = rgb(0, 0.5, 0.64)
/** Built-in PDF fonts cover Latin text only; anything else (Arabic names and notes) is drawn by the browser and embedded. */
const LATIN = /^[\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]*$/
interface Block { h: number; draw: (page: PDFPage, x: number, top: number) => void }

export async function reportPdf(r: Report, questions: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`Follow-up report, ${fmtFull(r.from)} to ${fmtFull(r.to)}`)
  const reg = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold)
  let page = doc.addPage([W, H]), y = H - M

  const wrap = (text: string, width: number, measure: (s: string) => number) => {
    const lines: string[] = []
    for (const para of text.split('\n')) {
      let cur = ''
      for (let word of para.split(/\s+/)) {
        const next = cur ? `${cur} ${word}` : word
        if (measure(next) <= width) { cur = next; continue }
        if (cur) lines.push(cur)
        while (measure(word) > width && word.length > 1) {
          let n = word.length - 1
          while (n > 1 && measure(word.slice(0, n)) > width) n--
          lines.push(word.slice(0, n)); word = word.slice(n)
        }
        cur = word
      }
      lines.push(cur)
    }
    return lines
  }
  const block = async (raw: string, width: number, size = 9.5, font: PDFFont = reg, color = INK): Promise<Block> => {
    const text = raw.replace(/\r/g, '').replace(/\t/g, ' '), lead = size * 1.35
    if (LATIN.test(text.replace(/\n/g, ''))) {
      const lines = wrap(text, width, (s) => font.widthOfTextAtSize(s, size))
      return { h: lines.length * lead, draw: (p, x, top) => lines.forEach((l, i) => p.drawText(l, { x, y: top - size - i * lead, size, font, color })) }
    }
    const k = 4, cv = document.createElement('canvas'), c = cv.getContext('2d')!
    const face = `${font === bold ? 700 : 400} ${size * k}px "Atkinson Hyperlegible Next Variable", "Noto Naskh Arabic", Tahoma, sans-serif`
    c.font = face
    const lines = wrap(text, width * k, (s) => c.measureText(s).width)
    cv.width = Math.ceil(width * k); cv.height = Math.ceil(lines.length * lead * k)
    c.font = face; c.textBaseline = 'alphabetic'; c.fillStyle = `rgb(${color.red * 255},${color.green * 255},${color.blue * 255})`
    const rtl = size < 20 && /^[^A-Za-z\u00c0-\u024f]*[\u0590-\u08ff\ufb1d-\ufefc]/.test(text)
    c.direction = rtl ? 'rtl' : 'ltr'; c.textAlign = rtl ? 'right' : 'left'
    lines.forEach((l, i) => c.fillText(l, rtl ? cv.width : 0, (size + i * lead) * k))
    const img: PDFImage = await doc.embedPng(cv.toDataURL('image/png')), h = lines.length * lead
    return { h, draw: (p, x, top) => p.drawImage(img, { x, y: top - h, width, height: h }) }
  }
  const room = (h: number) => { if (y - h < M + 14) { page = doc.addPage([W, H]); y = H - M } }
  const text = async (s: string, o: { size?: number; font?: PDFFont; color?: typeof INK; gap?: number } = {}) => {
    const b = await block(s, W - 2 * M, o.size, o.font, o.color)
    room(b.h); b.draw(page, M, y); y -= b.h + (o.gap ?? 3)
  }
  const heading = async (s: string, keep = 60) => { y -= 10; room(22 + keep); await text(s, { size: 13, font: bold, color: BRAND, gap: 5 }) }
  const table = async (head: string[], rows: string[][], share: number[]) => {
    const total = share.reduce((a, b) => a + b, 0), cols = share.map((s) => ((W - 2 * M) * s) / total)
    const row = async (cells: string[], isHead: boolean) => {
      const bs: Block[] = []
      for (let i = 0; i < cells.length; i++) bs.push(await block(cells[i], cols[i] - 8, isHead ? 8.5 : 9, isHead ? bold : reg, isHead ? SOFT : INK))
      return { bs, h: Math.max(...bs.map((b) => b.h)) + 7 }
    }
    const paint = (r: { bs: Block[]; h: number }) => {
      let x = M
      r.bs.forEach((b, i) => { b.draw(page, x, y - 2); x += cols[i] })
      y -= r.h
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: LINE })
      y -= 1
    }
    const h = await row(head, true)
    room(h.h + 30); paint(h)
    for (const cells of rows) {
      const rr = await row(cells, false)
      if (y - rr.h < M + 14) { room(1e4); paint(h) }
      paint(rr)
    }
    y -= 4
  }

  page.drawRectangle({ x: 0, y: H - 92, width: W, height: 92, color: BRAND })
  const white = rgb(1, 1, 1)
  ;(await block(r.name, W - 2 * M, 20, bold, white)).draw(page, M, H - 26)
  ;(await block(`Follow-up report, ${fmtFull(r.from)} to ${fmtFull(r.to)}. Age ${r.age}, born ${fmtFull(r.dob)}.`, W - 2 * M, 10.5, reg, white)).draw(page, M, H - 58)
  y = H - 108
  await text(`Recorded by the family on ${r.now.daysLogged} of ${r.now.days} days. Averages use recorded days only. This is a home record, not a clinical assessment.`, { color: SOFT })

  if (questions.trim()) { await heading('Questions for this visit', 20); await text(questions.trim(), { size: 10.5 }) }
  await heading('Signs that need attention')
  if (r.signs.length) await table(['Sign', 'Days', 'Last seen', 'Detail'], r.signs.map((s) => [`${s.alert.level === 'act' ? '! ' : ''}${signName(s)}`, String(s.days.length), fmt(s.days.at(-1)!), s.alert.detail]), [38, 9, 15, 38])
  else await text('None recorded in this period.')
  await heading('Main measures')
  await table(['Per recorded day or week', 'This period', 'Period before', r.baseline ? `Baseline (${fmt(r.baseline.from)} to ${fmt(r.baseline.to)})` : 'Baseline'], r.rows.map((x) => [x.label, x.now, x.prev, x.base]), [34, 20, 20, 26])

  const max = Math.max(1, ...r.weeks.map((w) => w.perWeek ?? 0))
  await heading('Meltdowns by week', 120)
  await text('Rate per 7 recorded days. A dash marks weeks without records.', { color: SOFT, gap: 8 })
  const slot = (W - 2 * M) / r.weeks.length, bh = 70
  r.weeks.forEach((w, i) => {
    const x = M + i * slot, hh = ((w.perWeek ?? 0) / max) * bh, bw = Math.min(26, slot - 8)
    if (hh) page.drawRectangle({ x: x + (slot - bw) / 2, y: y - 12 - bh, width: bw, height: hh, color: BAR })
    const label = w.perWeek === undefined ? '-' : w.perWeek.toFixed(1), date = fmt(w.from)
    page.drawText(label, { x: x + (slot - reg.widthOfTextAtSize(label, 8)) / 2, y: y - 9 - bh + hh, size: 8, font: reg, color: INK })
    page.drawText(date, { x: x + (slot - reg.widthOfTextAtSize(date, 7)) / 2, y: y - 22 - bh, size: 7, font: reg, color: SOFT })
  })
  page.drawLine({ start: { x: M, y: y - 12 - bh }, end: { x: W - M, y: y - 12 - bh }, thickness: 0.6, color: LINE })
  y -= bh + 32
  if (r.triggers.length) await text(`What came before: ${r.triggers.map((t) => `${t.label} (${t.n})`).join(', ')}.`)

  if (r.meltdowns.length) { await heading('ABC record'); await table(['When', 'Length, intensity', 'Before (A)', 'Behaviour (B)', 'After (C)'], r.meltdowns.map(abcRow), [17, 17, 23, 24, 19]) }
  if (r.harm.length) { await heading('Self-injury or aggression'); await table(['When', 'Form and place', 'Situation before', 'Injury'], r.harm.map(harmRow), [18, 34, 30, 18]) }
  if (r.safety.length) { await heading('Safety'); await table(['When', 'Place', 'Outcome', 'Note'], r.safety.map(safetyRow), [18, 30, 24, 28]) }
  if (r.meds.length) {
    await heading('Medicines')
    await table(['Medicine', 'Dose', 'Times', 'Given', 'Missed'], r.meds.map((m) => [m.active ? m.name : `${m.name} (stopped)`, m.dose || '-', m.times || 'As needed', String(m.given), String(m.missed)]), [32, 20, 22, 13, 13])
    await text(r.sideEffects.length ? `Possible side effects: ${r.sideEffects.join('; ')}.` : 'No side effects recorded.')
  }
  if (r.goals.length) { await heading('Therapy goals'); await table(['Area', 'Goal', 'First review', 'Latest'], r.goals.map((g) => [g.area, g.text, g.first === undefined ? '-' : `${g.first}%`, g.last === undefined ? '-' : `${g.last}%`]), [18, 50, 16, 16]) }
  if (r.reviews.length) { await heading('Weekly and monthly reviews'); await table(['Period', 'Better', 'Concerns', 'Notes'], r.reviews, [20, 28, 30, 22]) }
  if (r.growth) { await heading('Growth', 75); await text(`Measured ${fmtFull(r.growth.date)}, against WHO growth references.`, { color: SOFT }); for (const l of r.growth.lines) await text(l) }
  if (r.scales.length) { await heading('Rating scales'); await table(['Scale', 'Date', 'Score', 'Previous'], r.scales.map((s) => [s.name, fmtFull(s.date), String(s.score), s.prev === undefined ? '-' : String(s.prev)]), [34, 26, 20, 20]) }
  if (r.notes.length) { await heading("Family's notes"); await table(['Date', 'Note'], r.notes.map((n) => [fmt(n.date), n.text]), [14, 86]) }

  const pages = doc.getPages()
  pages.forEach((p, i) => p.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - M - 50, y: 24, size: 8, font: reg, color: SOFT }))
  if (r.signs.some((s) => s.alert.level === 'act')) pages[0].drawText('! marks signs for which the app advised contacting the care team.', { x: M, y: 24, size: 8, font: reg, color: ACT })
  return doc.save()
}
