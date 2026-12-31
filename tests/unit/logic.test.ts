import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import fixture from '../who2007-fixture.json'
import { bowelGap, dayAlerts, monthAlerts, risingTwoWeeks, trendAlerts, weekAlerts } from '../../src/lib/alerts'
import { pack, unpack } from '../../src/lib/backup'
import { addDays, addMonthsToDate, range, span, startOfWeek } from '../../src/lib/dates'
import { bmiOf, maxAge, percentile, valueAt, zScore } from '../../src/lib/growth'
import { fold, remindersIcs } from '../../src/lib/ics'
import { defaultSettings, type DayLog, type Ev, type MeltdownEv, type View } from '../../src/lib/model'
import { buildReport } from '../../src/lib/report'
import { sampleData } from '../../src/lib/sample'
import { latency, summarize } from '../../src/lib/stats'
import { dump, openStore, patchDay, put, view, writeAll } from '../../src/lib/store'

const D = '2026-03-18'
const make = (days: Record<string, Partial<DayLog>> = {}, events: Partial<Ev>[] = []): View => ({
  child: { id: 'c', name: 'Test', dob: '2019-03-18', sex: 'boy', toiletTrained: true, foods: [], goals: [{ id: 'g', area: 'Speech', text: 'Goal', active: true }], meds: [{ id: 'm', name: 'Med', dose: '1', times: ['08:00'], active: true }] },
  days: new Map(Object.entries(days).map(([date, d]) => [date, { id: `c|${date}`, childId: 'c', date, ...d }])),
  events: events.map((e, i) => ({ id: `e${i}`, childId: 'c', time: '10:00', ...e }) as Ev),
  weeks: new Map(), months: new Map(), scales: [], settings: defaultSettings,
})
const ids = (a: { id: string }[]) => a.map((x) => x.id).sort()
/** Daily "none" records plus n meltdowns spread from the first day. */
const melts = (from: string, n: number, days: Record<string, Partial<DayLog>>, evs: Partial<MeltdownEv>[], intensity = 4) => {
  range(from, addDays(from, 6)).forEach((d) => (days[d] = { ...days[d], noMeltdown: true }))
  for (let i = 0; i < n; i++) evs.push({ kind: 'meltdown', date: addDays(from, i % 7), intensity, minutes: 10 })
}

describe('dates', () => {
  it('wraps sleep times past midnight', () => { expect(span('23:40', '00:25')).toBe(45); expect(span('21:00', '06:30')).toBe(570) })
  it('clamps month arithmetic', () => { expect(addMonthsToDate('2026-01-31', 1)).toBe('2026-02-28'); expect(addMonthsToDate('2026-08-31', 6)).toBe('2027-02-28') })
  it('finds the week start for each setting', () => { expect(startOfWeek('2026-03-18', 0)).toBe('2026-03-15'); expect(startOfWeek('2026-03-18', 6)).toBe('2026-03-14'); expect(startOfWeek('2026-03-15', 1)).toBe('2026-03-09') })
})

describe('WHO growth', () => {
  it("matches WHO's published z-scores for its own survey sample", () => {
    let n = 0
    for (const [sex, age, w, h, zh, zw, zb] of fixture as [number, number, number, number, string, string, string][]) {
      const s = sex === 1 ? 'boy' : 'girl'
      for (const [m, val, want] of [['height', h, zh], ['weight', w, zw], ['bmi', bmiOf(w, h), zb]] as const) {
        if (want === '' || want === 'NA' || age > maxAge(m)) continue
        expect(Math.abs(zScore(m, s, age, val)! - Number(want))).toBeLessThan(0.011)
        n++
      }
    }
    expect(n).toBeGreaterThan(500)
  })
  it('converts to percentiles', () => { expect(percentile(0)).toBeCloseTo(50, 3); expect(percentile(-1.881)).toBeCloseTo(3, 1); expect(percentile(1.036)).toBeCloseTo(85, 1) })
  it('has no weight reference after 10 years', () => { expect(zScore('weight', 'girl', 130, 35)).toBeUndefined(); expect(zScore('bmi', 'girl', 130, 18)).toBeDefined() })
})

describe('daily signs from the specification', () => {
  const on = (d: Partial<DayLog>, e: Partial<Ev>[] = []) => ids(dayAlerts(make({ [D]: d }, e.map((x) => ({ date: D, ...x }))), D))
  it('sleep', () => {
    expect(on({ sleep: { bed: '20:00', asleep: '20:30' } })).toEqual([])
    expect(on({ sleep: { bed: '20:00', asleep: '20:31' } })).toEqual(['latency'])
    expect(on({ sleep: { wakings: 3, snoring: true, pauses: true } })).toEqual(['pauses', 'snoring', 'wakings'])
    expect(latency({ sleep: { bed: '21:00', asleep: '20:00' } } as DayLog)).toBeUndefined()
  })
  it('food', () => expect(on({ food: { refused: ['Rice'], choking: true, pica: true } })).toEqual(['choking', 'pica', 'refused']))
  it('toilet', () => expect(on({ toilet: { count: 1, pain: true, blood: true, soiling: true } })).toEqual(['blood', 'soiling', 'stoolpain']))
  it('communication, sensory, medicines', () => {
    expect(on({ comm: { lost: true }, sensory: { disrupted: true } })).toEqual(['avoid', 'lostwords'])
    expect(on({ meds: { doses: { 'm@08:00': 'missed' }, drowsy: true, restless: true, movements: true } })).toEqual(['drowsy', 'missed', 'movements', 'restless'])
  })
  it('events', () => {
    expect(on({}, [{ kind: 'meltdown', before: ['No clear trigger'] }])).toEqual(['notrigger'])
    expect(on({}, [{ kind: 'harm', injury: true, sudden: true }])).toEqual(['injury', 'sudden'])
    expect(on({}, [{ kind: 'safety', unsupervised: true }])).toEqual(['unsupervised'])
    expect(on({}, [{ kind: 'safety' }])).toEqual(['attempt'])
  })
  it('counts constipation from records of zero only', () => {
    const z = { toilet: { count: 0 } }, gap = (d: Record<string, Partial<DayLog>>) => bowelGap(make(d), D)
    expect(gap({ [D]: z })).toBe(1)
    expect(gap({ [D]: z, [addDays(D, -1)]: z })).toBe(2)
    expect(gap({ [D]: z, [addDays(D, -1)]: z, [addDays(D, -2)]: z })).toBe(3)
    expect(gap({ [D]: z, [addDays(D, -2)]: z, [addDays(D, -3)]: { toilet: { count: 1 } } })).toBe(3)
    expect(gap({ [addDays(D, -1)]: z, [addDays(D, -2)]: z })).toBe(0)
  })
})

describe('trends', () => {
  it('flags more frequent and more intense meltdowns', () => {
    const d = {}, e: Partial<MeltdownEv>[] = []
    melts(addDays(D, -13), 2, d, e, 3); melts(addDays(D, -6), 5, d, e, 7)
    expect(ids(trendAlerts(make(d, e), D))).toEqual(['freq', 'intensity'])
  })
  it('stays quiet when records are too sparse to compare', () => {
    expect(trendAlerts(make({}, [1, 2, 3].map(() => ({ kind: 'meltdown', date: D }))), D)).toEqual([])
  })
  it('flags a drop in communication', () => {
    const d: Record<string, Partial<DayLog>> = {}
    for (let i = 0; i < 14; i++) d[addDays(D, -i)] = { comm: { initiations: i < 7 ? 2 : 6, requests: 1 } }
    expect(ids(trendAlerts(make(d), D))).toEqual(['commdrop'])
  })
  it('requires two consecutive weekly rises', () => {
    const run = (a: number, b: number, c: number) => { const d = {}, e: Partial<MeltdownEv>[] = []; [a, b, c].forEach((n, i) => melts(addDays('2026-03-01', i * 7), n, d, e)); return risingTwoWeeks(make(d, e), '2026-03-15') }
    expect(run(1, 2, 3)).toBe(true); expect(run(3, 2, 3)).toBe(false); expect(run(1, 3, 3)).toBe(false)
  })
  it('uses recorded days for rates', () => {
    const v = make({ [D]: {}, [addDays(D, -1)]: { noMeltdown: true } }, [{ kind: 'meltdown', date: D }])
    expect(summarize(v, addDays(D, -6), D).perWeek).toBeCloseTo(3.5)
  })
})

describe('reviews', () => {
  it('escalates a mood change after two weeks and flags slipping goals', () => {
    const v = make(), w = (week: string, pct: number) => v.weeks.set(week, { id: week, childId: 'c', week, ratings: { mood: 'worse' }, notes: {}, goals: { g: { pct } } })
    w('2026-03-08', 60); expect(weekAlerts(v, '2026-03-08').find((a) => a.id === 'w-mood')!.level).toBe('watch')
    w('2026-03-15', 50)
    const a = weekAlerts(v, '2026-03-15')
    expect(a.find((x) => x.id === 'w-mood')!.level).toBe('act'); expect(ids(a)).toContain('w-goal-g')
  })
  it('flags percentile crossing and a plan without benefit', () => {
    const v = make(), m = (month: string, z: number) => {
      const age = (Date.parse(`${month}-15`) - Date.parse('2019-03-18')) / 864e5 / 30.4375
      v.months.set(month, { id: month, childId: 'c', month, measuredOn: `${month}-15`, weight: valueAt('weight', 'boy', age, z)!, applied: 'yes', verdict: 'same', conditions: { epilepsy: 'new' }, physical: {} })
    }
    m('2026-01', 0); m('2026-02', 0.3); m('2026-03', 0.8)
    expect(ids(monthAlerts(v, '2026-02'))).not.toContain('m-growth-weight')
    expect(ids(monthAlerts(v, '2026-03'))).toEqual(['m-conditions', 'm-growth-weight', 'm-plan'])
  })
})

describe('files', () => {
  it('builds a report from the sample data', () => {
    const s = sampleData(D), v: View = { ...make(), child: s.children![0], events: s.events!, days: new Map(s.days!.map((d) => [d.date, d])), months: new Map(s.months!.map((m) => [m.month, m])), scales: s.scales! }
    const r = buildReport(v, addDays(D, -29), D)
    expect(r.signs.length).toBeGreaterThan(0); expect(r.growth!.lines).toHaveLength(3); expect(r.reviews.length).toBeGreaterThan(0); expect(r.rows.length).toBeGreaterThan(6)
  })
  it('round-trips encrypted backups and rejects bad input', async () => {
    await openStore()
    put('children', make().child); patchDay('c', D, { note: 'ملاحظة' })
    const before = dump(), enc = await pack(before, 'secret')
    expect(enc).not.toContain('ملاحظة')
    expect(await unpack(enc, 'secret')).toEqual(before)
    await expect(unpack(enc, 'wrong')).rejects.toThrow('Wrong password')
    await expect(unpack(enc)).rejects.toThrow('protected')
    await expect(unpack('{}')).rejects.toThrow('not a Steady backup')
  })
  it('keeps records after the app restarts', async () => {
    await writeAll({}, true)
    put('children', make().child); await new Promise((r) => setTimeout(r, 20))
    patchDay('c', D, { toilet: { count: 2 } }); patchDay('c', D, { noHarm: true })
    await new Promise((r) => setTimeout(r, 50)); await openStore()
    expect(view('c')!.days.get(D)).toMatchObject({ toilet: { count: 2 }, noHarm: true })
  })
  it('writes valid calendar reminders', () => {
    const ics = remindersIcs(make(), '2026-03-18')
    expect(ics).toContain('DTSTART:20260318T080000'); expect(ics).toContain('DTSTART:20260321T203000'); expect(ics).toContain('DTSTART:20260401T203000')
    expect(ics.split('BEGIN:VEVENT').length - 1).toBe(4)
    expect(fold('SUMMARY:' + 'دواء'.repeat(30)).split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true)
  })
})
