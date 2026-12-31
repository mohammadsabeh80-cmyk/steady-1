import { addDays, addMonths, monthOf, range, startOfWeek, today } from './dates'
import { AFTER, BEFORE, BEHAVIOR, defaultSettings, type Child, type DayLog, type Ev, type MonthReview, type ScaleEntry, type WeekReview } from './model'
import type { Dump } from './store'

/** Ten weeks of invented records for one invented child: a good stretch, then a rougher last week. */
export function sampleData(end = today()): Partial<Dump> {
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))
  const pick = <T,>(xs: T[]) => xs[int(0, xs.length - 1)]
  const cid = 'sample', start = addDays(end, -69)
  const foods = ['Rice', 'Bread', 'Chicken', 'Yoghurt', 'Banana', 'Apple', 'Pasta', 'Egg', 'Cucumber', 'Cheese']
  const clock = (h: number, m: number) => `${String((h + Math.floor(m / 60)) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  const child: Child = {
    id: cid, name: 'Sami', dob: addDays(end, -Math.round(6.4 * 365.25)), sex: 'boy', toiletTrained: true, foods, sample: true,
    meds: [{ id: 'mel', name: 'Melatonin', dose: '2 mg', times: ['19:30'], active: true }],
    goals: [
      { id: 'g1', area: 'Speech', text: 'Asks for a break with words or AAC', active: true },
      { id: 'g2', area: 'Behaviour', text: 'Moves to the next activity with a picture cue', active: true },
      { id: 'g3', area: 'Occupational', text: 'Puts on shirt and trousers', active: true },
    ],
  }
  const days: DayLog[] = [], events: Ev[] = [], weeks: WeekReview[] = [], months: MonthReview[] = []
  range(start, end).forEach((date, i) => {
    const last = date === end, rough = i > 62, ease = Math.min(1, i / 55)
    if (!last && rnd() < 0.05) return
    const lat = Math.round(rough ? int(35, 55) : 48 - 26 * ease + int(-8, 8)), bedM = int(0, 30)
    const day: DayLog = {
      id: `${cid}|${date}`, childId: cid, date,
      sleep: { bed: clock(20, 15 + bedM), asleep: clock(20, 15 + bedM + lat), wake: clock(6, int(10, 50)), wakings: rough ? int(1, 3) : int(0, ease > 0.5 ? 1 : 3) },
      food: { meals: { breakfast: pick(['half', 'most']) as 'half', lunch: pick(['little', 'half', 'most']) as 'half' }, accepted: foods.filter(() => rnd() < 0.45), fluids: int(4, 7) },
    }
    if (last) {
      day.sleep = { bed: '20:30', asleep: '21:20', wake: '06:25', wakings: 2 }
      day.meds = { doses: {} }
      days.push(day)
      return
    }
    day.food!.meals!.dinner = pick(['little', 'half', 'most']) as 'half'
    day.meds = { doses: { 'mel@19:30': rnd() < 0.06 ? 'missed' : 'given' } }
    day.toilet = i >= 67 ? { count: 0 } : { count: int(0, 9) < 2 ? 0 : int(1, 2), bristol: int(2, 5) }
    day.comm = { initiations: Math.round(3 + 5 * ease + int(-1, 2)), requests: Math.round(4 + 5 * ease + int(-1, 2)), modes: rnd() < 0.6 ? ['Speech', 'AAC'] : ['Speech', 'Gesture or sign'] }
    day.sensory = rnd() < 0.4 ? { triggers: [pick(['Sound', 'Sound', 'Touch', 'Crowds'])] } : { none: true }
    day.noHarm = true; day.noSafety = true
    const n = rnd() < (rough ? 0.95 : 0.75 - 0.5 * ease) ? (rough && rnd() < 0.5 ? 2 : 1) : 0
    if (!n) day.noMeltdown = true
    for (let k = 0; k < n; k++)
      events.push({
        id: `s-m-${i}-${k}`, childId: cid, date, time: clock(pick([8, 12, 16, 17, 17, 18, 19]), int(0, 59)), kind: 'meltdown',
        minutes: Math.max(4, Math.round((rough ? 20 : 26 - 14 * ease) + int(-5, 6))), intensity: Math.max(2, Math.min(9, Math.round((rough ? 6.5 : 7 - 3 * ease) + int(-1, 1)))),
        before: [pick([BEFORE[0], BEFORE[0], BEFORE[1], BEFORE[4], BEFORE[5], BEFORE[6]])], behavior: [BEHAVIOR[int(0, 1)], pick(BEHAVIOR.slice(2, 5))], after: [pick(AFTER)],
      })
    if (i === 22) { day.noHarm = undefined; events.push({ id: 's-h', childId: cid, date, time: '17:10', kind: 'harm', target: 'self', form: ['Biting'], site: ['Hand'], before: 'Tablet switched off', injury: false }) }
    if (i === 40) { day.noSafety = undefined; events.push({ id: 's-s', childId: cid, date, time: '16:25', kind: 'safety', where: 'Towards the car park', unsupervised: false }) }
    days.push(day)
  })
  const thisWeek = startOfWeek(end, defaultSettings.weekStart)
  for (let k = 9; k >= 2; k--) {
    const week = addDays(thisWeek, -7 * k), p = 9 - k
    weeks.push({
      id: `${cid}|${week}`, childId: cid, week, done: true, notes: {},
      ratings: { social: p % 3 ? 'better' : 'same', independence: p > 4 ? 'better' : 'same', flexibility: 'same', mood: 'same', school: 'better', caregiver: 'same' },
      goals: { g1: { pct: 30 + p * 6, help: 'prompt' }, g2: { pct: 25 + p * 7, help: 'prompt' }, g3: { pct: 40 + p * 4, help: p > 5 ? 'prompt' : 'physical' } },
      schoolDays: 5, careStress: 5, careSleep: 6,
    })
  }
  for (let k = 5; k >= 1; k--) {
    const month = addMonths(monthOf(end), -k)
    months.push({ id: `${cid}|${month}`, childId: cid, month, done: true, measuredOn: `${month}-10`, weight: +(21.9 - k * 0.2).toFixed(1), height: +(119.2 - k * 0.5).toFixed(1), applied: 'yes', verdict: 'better', conditions: { sleep: 'stable' }, physical: { teeth: 'ok', hearing: 'ok', vision: 'due', pain: 'ok' }, medBenefit: 'clear', medHarm: 'none' })
  }
  const scale = (type: ScaleEntry['type'], back: number, score: number, by: string): ScaleEntry => ({ id: `s-${type}-${back}`, childId: cid, type, date: addDays(end, -back), score, by })
  return {
    children: [child], days, events, weeks, months,
    scales: [scale('abci', 200, 24, 'Clinic'), scale('abci', 100, 17, 'Clinic'), scale('cshq', 195, 54, 'Parent form'), scale('vineland3', 210, 68, 'Clinic')],
  }
}
