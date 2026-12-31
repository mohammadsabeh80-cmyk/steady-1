import { addDays, ageMonths, range, span, startOfWeek } from './dates'
import { bmiOf, zScore, type Measure } from './growth'
import { NO_TRIGGER, type DayLog, type DomainId, type Ev, type EvKind, type MeltdownEv, type View } from './model'

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined)
const nums = (xs: (number | undefined)[]) => xs.filter((x): x is number => x !== undefined)

export const eventsOn = (v: View, date: string, kind?: EvKind) => v.events.filter((e) => e.date === date && (!kind || e.kind === kind))
export const activeMeds = (v: View) => v.child.meds.filter((m) => m.active && m.name.trim())
export const doseKeys = (v: View) => activeMeds(v).flatMap((m) => m.times.map((t) => ({ key: `${m.id}@${t}`, med: m, time: t })))

/** Read from the stored doses, so that stopping a medicine or moving its time keeps past records intact. */
export const missedDoses = (v: View, doses: Record<string, string> = {}) =>
  Object.entries(doses).filter(([, s]) => s === 'missed').map(([k]) => {
    const [id, time] = k.split('@')
    return `${v.child.meds.find((m) => m.id === id)?.name ?? 'Medicine'} ${time}`
  })

const filled = (o?: object) => !!o && Object.values(o).some((x) => x !== undefined && x !== '' && !(Array.isArray(x) && !x.length))

export function isLogged(v: View, date: string, d: DomainId): boolean {
  const day = v.days.get(date)
  if (d === 'meltdown') return !!day?.noMeltdown || eventsOn(v, date, 'meltdown').length > 0
  if (d === 'harm') return !!day?.noHarm || eventsOn(v, date, 'harm').length > 0
  if (d === 'safety') return !!day?.noSafety || eventsOn(v, date, 'safety').length > 0
  return filled(day?.[d])
}
/** Medicines count towards a day only when the child takes any. */
export const trackedDomains = (v: View): DomainId[] =>
  (['sleep', 'food', 'toilet', 'meltdown', 'harm', 'comm', 'sensory', 'meds', 'safety'] as DomainId[]).filter((d) => d !== 'meds' || activeMeds(v).length > 0)
export function completeness(v: View, date: string) {
  const t = trackedDomains(v)
  return { done: t.filter((d) => isLogged(v, date, d)).length, total: t.length }
}

export const latency = (d?: DayLog) => {
  const m = span(d?.sleep?.bed, d?.sleep?.asleep)
  return m !== undefined && m < 720 ? m : undefined
}
export const sleepMinutes = (d?: DayLog) => span(d?.sleep?.asleep ?? d?.sleep?.bed, d?.sleep?.wake)

export interface Summary {
  from: string; to: string; daysLogged: number; days: number
  behaviorDays: number; meltdowns: number; perWeek?: number; minutes?: number; intensity?: number; noTrigger: number
  sleepHours?: number; latency?: number; wakings?: number
  initiations?: number; requests?: number; commDays: number
  dosesGiven: number; dosesMissed: number; adherence?: number
  foods: number; harm: number; injuries: number; safety: number; unsupervised: number
}
export function summarize(v: View, from: string, to: string): Summary {
  const dates = range(from, to)
  const logs = nums2(dates.map((d) => v.days.get(d)))
  const evs = v.events.filter((e) => e.date >= from && e.date <= to)
  const melt = evs.filter((e): e is MeltdownEv => e.kind === 'meltdown')
  const behaviorDays = dates.filter((d) => isLogged(v, d, 'meltdown')).length
  const comm = logs.filter((l) => l.comm && (l.comm.initiations !== undefined || l.comm.requests !== undefined))
  const doses = logs.flatMap((l) => Object.values(l.meds?.doses ?? {}))
  const given = doses.filter((d) => d === 'given').length
  const sleep = mean(nums(logs.map(sleepMinutes)))
  return {
    from, to, days: dates.length,
    daysLogged: dates.filter((d) => completeness(v, d).done > 0).length,
    behaviorDays, meltdowns: melt.length,
    // Rate per recorded day, so that unrecorded days are not read as calm ones.
    perWeek: behaviorDays ? (melt.length / behaviorDays) * 7 : undefined,
    minutes: mean(nums(melt.map((e) => e.minutes))),
    intensity: mean(nums(melt.map((e) => e.intensity))),
    noTrigger: melt.filter((e) => e.before?.includes(NO_TRIGGER)).length,
    sleepHours: sleep === undefined ? undefined : sleep / 60,
    latency: mean(nums(logs.map(latency))),
    wakings: mean(nums(logs.map((l) => l.sleep?.wakings))),
    commDays: comm.length,
    initiations: mean(nums(comm.map((l) => l.comm!.initiations))),
    requests: mean(nums(comm.map((l) => l.comm!.requests))),
    dosesGiven: given, dosesMissed: doses.length - given,
    adherence: doses.length ? (given / doses.length) * 100 : undefined,
    foods: new Set(logs.flatMap((l) => l.food?.accepted ?? [])).size,
    harm: evs.filter((e) => e.kind === 'harm').length,
    injuries: evs.filter((e) => e.kind === 'harm' && e.injury).length,
    safety: evs.filter((e) => e.kind === 'safety').length,
    unsupervised: evs.filter((e) => e.kind === 'safety' && e.unsupervised).length,
  }
}
const nums2 = <T,>(xs: (T | undefined)[]) => xs.filter((x): x is T => x !== undefined)

export function firstDate(v: View) {
  const all = [...v.days.keys(), ...v.events.map((e) => e.date)].sort()
  return all[0]
}
/** The baseline period: chosen by the family, or the first 14 days of records. With `asOf`, only once it has ended. */
export function baselineRange(v: View, asOf?: string): { from: string; to: string } | undefined {
  const from = v.child.baselineFrom || firstDate(v)
  if (!from) return
  const to = v.child.baselineTo || addDays(from, 13)
  return to < from || (asOf && to > asOf) ? undefined : { from, to }
}

/** Weekly buckets ending with the week that contains `end`. */
export const weeksBack = (v: View, end: string, n: number) => {
  const last = startOfWeek(end, v.settings.weekStart)
  return Array.from({ length: n }, (_, i) => addDays(last, (i - n + 1) * 7)).map((w) => {
    const to = addDays(w, 6)
    return summarize(v, w, to > end ? end : to)
  })
}

export const tally = (events: Ev[]) => {
  const m = new Map<string, number>()
  for (const e of events) if (e.kind === 'meltdown') for (const t of e.before ?? []) m.set(t, (m.get(t) ?? 0) + 1)
  return [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n)
}

export interface GrowthPoint { date: string; age: number; weight?: number; height?: number; bmi?: number; z: Partial<Record<Measure, number>> }
export function growthPoints(v: View): GrowthPoint[] {
  return [...v.months.values()]
    .filter((m) => m.weight || m.height)
    .map((m) => {
      const date = m.measuredOn || `${m.month}-15`
      const age = ageMonths(v.child.dob, date)
      const bmi = m.weight && m.height ? bmiOf(m.weight, m.height) : undefined
      const z = (k: Measure, x?: number) => (x ? zScore(k, v.child.sex, age, x) : undefined)
      return { date, age, weight: m.weight, height: m.height, bmi, z: { weight: z('weight', m.weight), height: z('height', m.height), bmi: z('bmi', bmi) } }
    })
    .sort((a, b) => (a.date < b.date ? -1 : 1))
}
