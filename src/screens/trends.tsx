import { useState } from 'preact/hooks'
import { addDays, ageMonths, fmt, today } from '../lib/dates'
import { CURVES, maxAge, percentileText, valueAt, type Measure } from '../lib/growth'
import type { View } from '../lib/model'
import type { MetricRow } from '../lib/report'
import { baselineRange, growthPoints, summarize, tally, weeksBack, type Summary } from '../lib/stats'
import { Chart, HBars, useWidth, type Pt } from '../ui/charts'
import { Choice, Empty, Group, Page } from '../ui/parts'
import { go } from '../ui/router'

export const CompareTable = ({ rows, head }: { rows: MetricRow[]; head: string[] }) => rows.length ? (
  <table class="compare"><thead><tr><th><span class="sr">Measure</span></th>{head.map((h) => <th>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r) => <tr><th scope="row">{r.label}{r.note && <small class={r.note}>{r.note === 'better' ? 'Improved' : 'Worse'}</small>}</th><td>{r.now}</td><td>{r.prev}</td><td>{r.base}</td></tr>)}</tbody></table>
) : <p class="hint">No daily records in this period yet.</p>

let weeksShown = 8
export function Trends({ v }: { v: View }) {
  const [n, setN] = useState(weeksShown), end = today(), weeks = weeksBack(v, end, n), base = baselineRange(v, end), b = base && summarize(v, base.from, base.to)
  const pts = (...get: ((s: Summary) => number | undefined)[]): Pt[] => weeks.map((s) => ({ x: fmt(s.from), full: `${fmt(s.from)} to ${fmt(addDays(s.from, 6))}, ${s.daysLogged} ${s.daysLogged === 1 ? 'day' : 'days'} recorded`, y: get.map((g) => g(s)) }))
  const inside = v.events.filter((e) => e.date >= weeks[0].from), melt = inside.filter((e) => e.kind === 'meltdown')
  const slots = [['Morning, 5 to 12', 5, 12], ['Afternoon, 12 to 17', 12, 17], ['Evening, 17 to 21', 17, 21], ['Night, 21 to 5', 21, 29]] as const
  if (!v.days.size && !v.events.length) return <Page title="Trends"><Empty title="Trends appear after a few days" text="Record the day on the Today screen. Weekly charts build up from there."><button class="primary" onClick={() => go('today')}>Record today</button></Empty></Page>
  return (
    <Page title="Trends" sub="Weekly averages over recorded days">
      <Choice label="Period" value={n} onChange={(x) => { if (x) { weeksShown = x; setN(x) } }} options={[{ v: 8, t: '8 weeks' }, { v: 13, t: '3 months' }, { v: 26, t: '6 months' }]} />
      <Group title="Behaviour">
        <Chart title="Meltdowns per 7 recorded days" unit="" kind="bar" series={['Meltdowns']} data={pts((s) => s.perWeek)} refLine={b?.perWeek !== undefined ? { y: b.perWeek, label: `Baseline: ${b.perWeek.toFixed(1)}` } : undefined} />
        <Chart title="Average intensity, 0 to 10" unit="" series={['Intensity']} data={pts((s) => s.intensity)} />
        <Chart title="Average length" unit=" min" digits={0} series={['Length']} data={pts((s) => s.minutes)} />
        <HBars title="What came before" rows={tally(inside)} />
        <HBars title="Time of day" rows={slots.map(([label, a, z]) => ({ label, n: melt.filter((e) => { const h = +e.time.slice(0, 2), k = h < 5 ? h + 24 : h; return k >= a && k < z }).length }))} />
      </Group>
      <Group title="Sleep">
        <Chart title="Time to fall asleep" unit=" min" digits={0} series={['Minutes']} data={pts((s) => s.latency)} refLine={{ y: v.settings.latencyMin, label: `Flagged above ${v.settings.latencyMin} min` }} />
        <Chart title="Sleep a night" unit=" h" series={['Hours']} data={pts((s) => s.sleepHours)} />
      </Group>
      <Group title="Communication"><Chart title="Average a day" unit="" series={['Initiations', 'Requests']} data={pts((s) => s.initiations, (s) => s.requests)} /></Group>
      <Group title="Growth"><Growth v={v} /></Group>
    </Page>
  )
}

function Growth({ v }: { v: View }) {
  const [m, setM] = useState<Measure>('bmi'), [ref, w] = useWidth(), sex = v.child.sex
  const all = growthPoints(v).filter((p) => p[m] !== undefined), age = ageMonths(v.child.dob, today())
  const lo = Math.max(0, Math.min(age, all[0]?.age ?? age) - 12), hi = Math.min(maxAge(m), age + 12), ages = Array.from({ length: 25 }, (_, i) => lo + ((hi - lo) * i) / 24)
  const pick = <Choice label="Measure" value={m} onChange={(x) => x && setM(x)} options={[{ v: 'bmi', t: 'BMI' }, { v: 'height', t: 'Height' }, { v: 'weight', t: 'Weight' }]} />
  if (hi <= lo) return <>{pick}<p class="hint">{m === 'weight' && age <= 240 ? 'WHO has no weight-for-age reference after 10 years. Use BMI instead.' : 'Outside the WHO reference ages (up to 19 years).'}</p></>
  const val = (a: number, z: number) => valueAt(m, sex, a, z)!, ys = [...ages.flatMap((a) => [val(a, CURVES[0].z), val(a, CURVES[4].z)]), ...all.map((p) => p[m]!)]
  const min = Math.min(...ys) * 0.98, max = Math.max(...ys) * 1.02, H = 230, L = 34, R = 34, T = 10, B = 26
  const X = (a: number) => L + ((a - lo) / (hi - lo)) * (w - L - R), Y = (y: number) => T + (1 - (y - min) / (max - min)) * (H - T - B), shown = all.filter((p) => p.age <= hi), last = shown.at(-1)
  return <>{pick}<figure class="chart"><figcaption>{{ bmi: 'BMI for age', height: 'Height for age, cm', weight: 'Weight for age, kg' }[m]}, WHO {sex === 'boy' ? 'boys' : 'girls'}</figcaption>
    <p class="readout">{last ? <><span>{fmt(last.date, { day: 'numeric', month: 'short', year: 'numeric' })}</span><b>{+last[m]!.toFixed(1)}{last.z[m] !== undefined && `, ${percentileText(last.z[m]!)} percentile`}</b></> : 'Add weight and height in a monthly review.'}</p>
    <div ref={ref}><svg width={w} height={H} role="img" aria-label="Growth chart with WHO percentile curves">
      {CURVES.map((c) => <><path class={c.p === 50 ? 'curve mid' : 'curve'} d={ages.map((a, i) => `${i ? 'L' : 'M'}${X(a)} ${Y(val(a, c.z))}`).join('')} /><text class="tick" x={w - R + 5} y={Y(val(hi, c.z)) + 4}>{c.p}</text></>)}
      {[min, (min + max) / 2, max].map((y) => <text class="tick" x={L - 6} y={Y(y) + 4} text-anchor="end">{Math.round(y)}</text>)}
      {Array.from({ length: Math.floor(hi / 12) + 1 }, (_, i) => i).filter((y) => y * 12 >= lo).map((y) => <text class="tick" x={X(y * 12)} y={H - 6} text-anchor="middle">{y} y</text>)}
      <path class="s0 line" d={shown.map((p, i) => `${i ? 'L' : 'M'}${X(p.age)} ${Y(p[m]!)}`).join('')} />{shown.map((p) => <circle class="s0 dot" cx={X(p.age)} cy={Y(p[m]!)} r={4} />)}
    </svg></div></figure></>
}
