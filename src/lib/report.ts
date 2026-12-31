import { addDays, ageText, diffDays, fmt, fmtMonth, range } from './dates'
import { dayAlerts, monthAlerts, weekAlerts, type Alert } from './alerts'
import { bmiOf, percentileText } from './growth'
import { domainName, SCALES, WEEK_DOMAINS, type HarmEv, type MeltdownEv, type SafetyEv, type View } from './model'
import { baselineRange, growthPoints, summarize, tally, weeksBack, type Summary } from './stats'

export interface MetricRow { label: string; now: string; prev: string; base: string; note?: 'better' | 'worse' }
const f = (x: number | undefined, d = 1, unit = '') => (x === undefined ? '-' : `${x.toFixed(d)}${unit}`)

type Get = (s: Summary) => number | undefined
const METRICS: [string, Get, number, string, 'up' | 'down' | null, number][] = [
  ['Meltdowns a week', (s) => s.perWeek, 1, '', 'down', 0.5],
  ['Meltdown length', (s) => s.minutes, 0, ' min', 'down', 2],
  ['Meltdown intensity (0-10)', (s) => s.intensity, 1, '', 'down', 0.5],
  ['Time to fall asleep', (s) => s.latency, 0, ' min', 'down', 5],
  ['Sleep a night', (s) => s.sleepHours, 1, ' h', null, 0],
  ['Night wakings', (s) => s.wakings, 1, '', 'down', 0.3],
  ['Initiations a day', (s) => s.initiations, 1, '', 'up', 0.5],
  ['Requests a day', (s) => s.requests, 1, '', 'up', 0.5],
  ['Doses taken', (s) => s.adherence, 0, '%', 'up', 3],
  ['Different foods', (s) => s.foods || undefined, 0, '', null, 0],
]

/** Current period beside another period and the baseline. Direction is against the baseline, when that is a different period. */
export function compare(now: Summary, prev?: Summary, base?: Summary): MetricRow[] {
  const overlap = base && base.to >= now.from
  return METRICS.map(([label, get, d, unit, good, min]) => {
    const a = get(now), ref = !overlap && base ? get(base) : prev && get(prev)
    const delta = a !== undefined && ref !== undefined ? a - ref : 0
    const note: MetricRow['note'] = good && Math.abs(delta) >= min ? ((delta < 0) === (good === 'down') ? 'better' : 'worse') : undefined
    return { label, now: f(a, d, unit), prev: f(prev && get(prev), d, unit), base: f(base && get(base), d, unit), note }
  }).filter((r) => r.now !== '-' || r.prev !== '-' || r.base !== '-')
}

export interface Sign { alert: Alert; days: string[] }
export interface Report {
  name: string; age: string; dob: string; from: string; to: string
  now: Summary; rows: MetricRow[]; baseline?: { from: string; to: string }
  signs: Sign[]; weeks: Summary[]; triggers: { label: string; n: number }[]
  meltdowns: MeltdownEv[]; harm: HarmEv[]; safety: SafetyEv[]
  meds: { name: string; dose: string; times: string; given: number; missed: number; active: boolean }[]; sideEffects: string[]
  goals: { area: string; text: string; first?: number; last?: number }[]
  growth?: { date: string; lines: string[] }
  scales: { name: string; date: string; score: number; prev?: number }[]
  /** Period, what went well, concerns, notes: one row per finished review. */
  reviews: string[][]
  notes: { date: string; text: string }[]
}

export function buildReport(v: View, from: string, to: string): Report {
  const len = diffDays(from, to) + 1
  const inside = (d: string) => d >= from && d <= to
  const baseline = baselineRange(v, to)
  const now = summarize(v, from, to), prev = summarize(v, addDays(from, -len), addDays(from, -1))
  const signs = new Map<string, Sign>()
  for (const d of range(from, to)) for (const a of dayAlerts(v, d)) {
    const s = signs.get(a.id)
    if (s) { s.days.push(d); s.alert = a } else signs.set(a.id, { alert: a, days: [d] })
  }
  const evs = v.events.filter((e) => inside(e.date))
  const logs = [...v.days.values()].filter((d) => inside(d.date)).sort((a, b) => (a.date < b.date ? -1 : 1))
  const effects = new Map<string, number>()
  for (const l of logs) for (const [k, n] of [['drowsy', 'Severe drowsiness'], ['restless', 'Restlessness'], ['movements', 'Involuntary movements']] as const) if (l.meds?.[k]) effects.set(n, (effects.get(n) ?? 0) + 1)
  const weeks = [...v.weeks.values()].filter((w) => addDays(w.week, 6) >= from && w.week <= to).sort((a, b) => (a.week < b.week ? -1 : 1))
  const g = growthPoints(v).filter((p) => p.date <= to).at(-1)
  const pc = (z?: number) => (z === undefined ? '' : ` (${percentileText(z)} percentile, z ${z.toFixed(2)})`)
  return {
    name: v.child.name, age: ageText(v.child.dob, to), dob: v.child.dob, from, to, now, baseline,
    rows: compare(now, prev, baseline && summarize(v, baseline.from, baseline.to)),
    signs: [...signs.values()].sort((a, b) => Number(b.alert.level === 'act') - Number(a.alert.level === 'act') || b.days.length - a.days.length),
    weeks: weeksBack(v, to, Math.min(13, Math.max(4, Math.ceil(len / 7)))),
    triggers: tally(evs),
    meltdowns: evs.filter((e): e is MeltdownEv => e.kind === 'meltdown'),
    harm: evs.filter((e): e is HarmEv => e.kind === 'harm'),
    safety: evs.filter((e): e is SafetyEv => e.kind === 'safety'),
    meds: v.child.meds.filter((m) => m.name.trim()).map((m) => {
      const st = logs.flatMap((l) => Object.entries(l.meds?.doses ?? {}).filter(([k]) => k.startsWith(`${m.id}@`)).map(([, s]) => s))
      return { name: m.name, dose: m.dose, times: m.times.join(', '), given: st.filter((s) => s === 'given').length, missed: st.filter((s) => s === 'missed').length, active: m.active }
    }).filter((m) => m.active || m.given || m.missed),
    sideEffects: [...[...effects].map(([k, n]) => `${k}: ${n} day${n > 1 ? 's' : ''}`), ...logs.filter((l) => l.meds?.other).map((l) => `${l.meds!.other} (${fmt(l.date)})`)],
    goals: v.child.goals.filter((x) => x.active && x.text.trim()).map((x) => {
      const p = weeks.map((w) => w.goals[x.id]?.pct).filter((n): n is number => n !== undefined)
      return { area: x.area, text: x.text, first: p[0], last: p.at(-1) }
    }),
    growth: g && {
      date: g.date,
      lines: [g.weight && `Weight ${g.weight} kg${pc(g.z.weight)}`, g.height && `Height ${g.height} cm${pc(g.z.height)}`, g.weight && g.height && `BMI ${bmiOf(g.weight, g.height).toFixed(1)}${pc(g.z.bmi)}`].filter((x): x is string => !!x),
    },
    scales: SCALES.flatMap((s) => {
      const all = v.scales.filter((x) => x.type === s.id && x.date <= to), last = all.at(-1)
      return last ? [{ name: s.name, date: last.date, score: last.score, prev: all.at(-2)?.score }] : []
    }),
    reviews: [
      ...weeks.filter((w) => w.done).map((w) => {
        const names = (x: string) => WEEK_DOMAINS.filter((d) => w.ratings[d.id] === x).map((d) => (d.id === 'caregiver' ? 'Caregiver' : d.name))
        return [`${fmt(w.week)} to ${fmt(addDays(w.week, 6))}`, join(names('better')), join(names('worse'), weekAlerts(v, w.week).map((a) => a.title)), join(Object.values(w.notes))]
      }),
      ...[...v.months.values()].filter((m) => m.done && `${m.month}-31` >= from && `${m.month}-01` <= to).sort((a, b) => (a.month < b.month ? -1 : 1))
        .map((m) => [fmtMonth(m.month), m.verdict === 'better' ? 'Plan is helping' : '-', join(monthAlerts(v, m.month).map((a) => a.title), m.medReduce ? 'Family asks about lowering the dose' : undefined), join(m.planNote, m.note)]),
    ],
    notes: logs.filter((l) => l.note).map((l) => ({ date: l.date, text: l.note! })),
  }
}
export const signName = (s: Sign) => (s.alert.id === 'constipation' ? 'Several days without a bowel movement' : s.alert.id === 'missed' ? 'Missed medicine doses' : s.alert.title)
export const signArea = (s: Sign) => (s.alert.domain ? domainName(s.alert.domain) : '')
const join = (...x: (string[] | string | undefined)[]) => x.flat().filter(Boolean).join(', ') || '-'
export const abcRow = (e: MeltdownEv) => [
  `${fmt(e.date)} ${e.time}`, `${e.minutes ?? '-'} min, ${e.intensity ?? '-'}/10`, join(e.before, e.beforeNote), join(e.behavior, e.behaviorNote), join(e.after, e.afterNote),
]
export const harmRow = (e: HarmEv) => [`${fmt(e.date)} ${e.time}`, join(e.target === 'others' ? 'Towards others' : e.target === 'self' ? 'Towards self' : undefined, e.form, e.site), join(e.before, e.note), e.injury ? 'Injury' : 'No injury recorded']
export const safetyRow = (e: SafetyEv) => [`${fmt(e.date)} ${e.time}`, join(e.where), e.unsupervised ? `Unsupervised${e.minutes ? `, ${e.minutes} min` : ''}` : 'Stopped in time', join(e.note)]
