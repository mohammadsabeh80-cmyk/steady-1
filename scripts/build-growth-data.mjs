// Builds src/data/growth.json from the WHO LMS tables.
// Usage: node scripts/build-growth-data.mjs <path-to-anthro> <path-to-anthroplus>
// Sources: github.com/WorldHealthOrganization/anthro (0-60 months, by day)
//          github.com/WorldHealthOrganization/anthroplus (61-228 months, by month)
import { readFileSync, writeFileSync } from 'node:fs'
const [, , anthro, plus] = process.argv
const read = (dir, f) => {
  const [head, ...rows] = readFileSync(`${dir}/data-raw/growthstandards/${f}`, 'utf8').trim().split(/\r?\n/)
  const keys = head.split('\t')
  return rows.map((r) => Object.fromEntries(r.split('\t').map((v, i) => [keys[i], Number(v)])))
}
const spec = { weight: ['weianthro.txt', 'wfawho2007.txt'], height: ['lenanthro.txt', 'hfawho2007.txt'], bmi: ['bmianthro.txt', 'bfawho2007.txt'] }
const out = {}
for (const [name, [young, old]] of Object.entries(spec)) {
  out[name] = {}
  const a = read(anthro, young), b = read(plus, old)
  for (const sex of [1, 2]) {
    const rows = []
    for (let m = 0; m <= 60; m++) {
      const day = Math.round(m * 30.4375)
      const hit = a.find((r) => r.sex === sex && r.age === day)
      if (!hit) throw new Error(`${name} ${sex} day ${day} missing`)
      rows.push([hit.l, hit.m, hit.s])
    }
    for (const r of b.filter((r) => r.sex === sex && r.age > 60).sort((x, y) => x.age - y.age)) {
      if (r.age !== rows.length) throw new Error(`${name} gap at ${r.age}`)
      rows.push([r.l, r.m, r.s])
    }
    out[name][sex === 1 ? 'boy' : 'girl'] = rows
  }
}
writeFileSync(new URL('../src/data/growth.json', import.meta.url), JSON.stringify(out))
