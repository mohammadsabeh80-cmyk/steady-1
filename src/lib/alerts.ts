import { addDays, addMonths, dur, monthOf, startOfWeek } from './dates'
import { BAND, percentileText } from './growth'
import { CONDITIONS, NO_TRIGGER, PHYSICAL, type Condition, type DomainId, type View } from './model'
import { eventsOn, growthPoints, isLogged, latency, missedDoses, summarize } from './stats'

/** act: contact the care team. watch: keep recording and raise it at the next visit. */
export interface Alert { id: string; level: 'act' | 'watch'; domain?: DomainId; title: string; detail: string; step: string }

const times = (n: number) => (n === 1 ? 'once' : `${n} times`)

/** Signs raised by a single day's record. */
export function dayAlerts(v: View, date: string): Alert[] {
  const s = v.settings, day = v.days.get(date), out: Alert[] = []
  const add = (level: Alert['level'], domain: DomainId, id: string, title: string, detail: string, step: string) => out.push({ id, level, domain, title, detail, step })

  const sl = day?.sleep, lat = latency(day)
  if (sl?.pauses) add('act', 'sleep', 'pauses', 'Pauses in breathing during sleep', 'Recorded last night.', 'Tell the doctor soon and film an episode if you can. If breathing does not restart or the lips turn blue, call emergency services.')
  if (lat !== undefined && lat > s.latencyMin) add('watch', 'sleep', 'latency', lat > s.latencyHigh ? 'Very slow to fall asleep' : 'Slow to fall asleep', `Took ${dur(lat)}; flagged above ${s.latencyMin} min.`, 'Note screens, caffeine and changes in the evening routine. Raise it if it keeps happening.')
  if ((sl?.wakings ?? 0) >= s.wakings) add('watch', 'sleep', 'wakings', 'Woke often in the night', `Woke ${times(sl!.wakings!)}.`, 'Look for pain, reflux, itching or noise. Raise it if it keeps happening.')
  if (sl?.snoring) add('watch', 'sleep', 'snoring', 'Snoring', 'Recorded last night.', 'Mention regular snoring to the doctor; it can disturb sleep and daytime behaviour.')

  const f = day?.food
  if (f?.choking) add('act', 'food', 'choking', 'Choking or coughing while eating', 'Recorded at a meal.', 'Ask the doctor or speech therapist about a swallowing check. If the child cannot breathe, call emergency services.')
  if (f?.pica) add('act', 'food', 'pica', 'Ate something that is not food', f.picaWhat ? `Item: ${f.picaWhat}.` : 'Item not recorded.', 'If it may be poisonous, sharp, a battery or a magnet, get emergency care now. Otherwise ask the doctor, who may check iron and lead.')
  if (f?.refused?.length) add('watch', 'food', 'refused', 'Refused food that used to be accepted', f.refused.join(', '), 'Check for mouth or tummy pain, and for a change in brand, texture or presentation.')

  const t = day?.toilet
  if (t?.blood) add('act', 'toilet', 'blood', 'Blood in the stool', 'Recorded today.', 'Contact the doctor. Get urgent care if there is a lot of blood, a black stool or severe pain.')
  const gap = bowelGap(v, date)
  if (gap >= s.bowelDays) add('act', 'toilet', 'constipation', `No bowel movement for ${gap} days`, `Flagged from ${s.bowelDays} days.`, 'Contact the doctor. Constipation is a common hidden cause of pain and behaviour change.')
  if (t?.pain) add('watch', 'toilet', 'stoolpain', 'Pain when passing stool', 'Recorded today.', 'Offer fluids and fibre the child accepts. Contact the doctor if it repeats.')
  if (t?.soiling && v.child.toiletTrained) add('watch', 'toilet', 'soiling', 'Soiling after toilet training', 'Recorded today.', 'This can be overflow from constipation. Raise it with the doctor if it repeats.')

  const noTrig = eventsOn(v, date, 'meltdown').filter((e) => e.kind === 'meltdown' && e.before?.includes(NO_TRIGGER)).length
  if (noTrig) add('watch', 'meltdown', 'notrigger', 'Meltdown without a clear trigger', `Happened ${times(noTrig)}.`, 'Check for pain, illness, hunger or tiredness.')

  const harm = eventsOn(v, date, 'harm').flatMap((e) => (e.kind === 'harm' ? [e] : []))
  if (harm.some((e) => e.injury)) add('act', 'harm', 'injury', 'Injury from self-injury or aggression', 'Recorded today.', 'Have the injury checked. After a blow to the head, get emergency care for vomiting, unusual sleepiness, confusion or loss of consciousness.')
  if (harm.some((e) => e.sudden)) add('act', 'harm', 'sudden', 'New, sudden harmful behaviour', 'Recorded today.', 'Look for pain first: teeth, ears, stomach, constipation. Contact the doctor if you cannot find a cause.')

  if (day?.comm?.lost) add('act', 'comm', 'lostwords', 'Lost words or skills', day.comm.lostWhat || 'Recorded today.', 'Contact the doctor. Losing acquired language always needs an assessment.')

  if (day?.sensory?.disrupted) add('watch', 'sensory', 'avoid', 'Avoidance is disrupting daily life', day.sensory.triggers?.join(', ') || 'Recorded today.', 'Share the triggers with the occupational therapist.')
  else if (day?.sensory?.more) add('watch', 'sensory', 'avoidmore', 'Avoiding more than usual', day.sensory.triggers?.join(', ') || 'Recorded today.', 'Keep recording triggers for the occupational therapist.')

  const m = day?.meds
  if (m) {
    const missed = missedDoses(v, m.doses)
    if (missed.length) add('watch', 'meds', 'missed', missed.length === 1 ? 'Missed dose' : `${missed.length} missed doses`, missed.join(', '), 'Do not double the next dose. Follow the leaflet or ask the pharmacist.')
    if (m.movements) add('act', 'meds', 'movements', 'Involuntary movements', 'Recorded as a possible side effect.', 'Contact the prescriber today. Do not stop the medicine suddenly unless told to.')
    if (m.drowsy) add('act', 'meds', 'drowsy', 'Severe drowsiness', 'Recorded as a possible side effect.', 'Contact the prescriber today. If the child is hard to wake, call emergency services.')
    if (m.restless) add('watch', 'meds', 'restless', 'Restlessness', 'Recorded as a possible side effect.', 'Tell the prescriber if it lasts more than a few days.')
  }

  const safety = eventsOn(v, date, 'safety').flatMap((e) => (e.kind === 'safety' ? [e] : []))
  if (safety.some((e) => e.unsupervised)) add('act', 'safety', 'unsupervised', 'Left without supervision', safety.find((e) => e.unsupervised)!.where || 'Recorded today.', 'Review locks, alarms and an ID bracelet, and tell the care team. If the child is missing now, call emergency services.')
  else if (safety.length) add('watch', 'safety', 'attempt', 'Tried to run off', `Happened ${times(safety.length)}.`, 'Note the place and what drew the child there, and check doors and gates.')
  return out
}

/** Calendar days with no bowel movement up to `date`, from records of zero. Unrecorded days in between are tolerated. */
export function bowelGap(v: View, date: string): number {
  if (v.days.get(date)?.toilet?.count !== 0) return 0
  let gap = 1, zeros = 1
  for (let i = 1; i < 21; i++) {
    const c = v.days.get(addDays(date, -i))?.toilet?.count
    if (c === undefined) continue
    if (c > 0) break
    zeros++
    gap = i + 1
  }
  return zeros >= 2 ? gap : 1
}

/** Signs that only show across days: this 7 days against the 7 before. */
export function trendAlerts(v: View, date: string): Alert[] {
  const s = v.settings, out: Alert[] = []
  const now = summarize(v, addDays(date, -6), date), prev = summarize(v, addDays(date, -13), addDays(date, -7))
  if (now.behaviorDays >= 4 && prev.behaviorDays >= 4) {
    if (now.meltdowns - prev.meltdowns >= 2 && now.perWeek! >= prev.perWeek! * (1 + s.risePct / 100))
      out.push({ id: 'freq', level: 'watch', domain: 'meltdown', title: 'Meltdowns are more frequent', detail: `${now.meltdowns} in the last 7 days, ${prev.meltdowns} in the 7 before.`, step: 'Look at what has changed: sleep, pain, routine, medicines or school.' })
    if (now.meltdowns >= 2 && prev.meltdowns >= 2 && now.intensity !== undefined && prev.intensity !== undefined && now.intensity - prev.intensity >= 2)
      out.push({ id: 'intensity', level: 'watch', domain: 'meltdown', title: 'Meltdowns are more intense', detail: `Average ${now.intensity.toFixed(1)} of 10, up from ${prev.intensity.toFixed(1)}.`, step: 'Share the ABC records with the behaviour therapist.' })
  }
  const total = (x: typeof now) => (x.initiations ?? 0) + (x.requests ?? 0)
  if (now.commDays >= 3 && prev.commDays >= 3 && total(prev) >= 2 && total(now) <= total(prev) * (1 - s.dropPct / 100))
    out.push({ id: 'commdrop', level: 'act', domain: 'comm', title: 'Clear drop in communication', detail: `${total(now).toFixed(1)} initiations and requests a day, down from ${total(prev).toFixed(1)}.`, step: 'Check for illness or pain, and contact the doctor or speech therapist.' })
  return out
}

/** True when the meltdown rate has risen two weeks in a row. */
export function risingTwoWeeks(v: View, week: string) {
  const w = [-14, -7, 0].map((n) => summarize(v, addDays(week, n), addDays(week, n + 6)))
  return w.every((x) => x.behaviorDays >= 4) && w[2].perWeek! > w[1].perWeek! && w[1].perWeek! > w[0].perWeek!
}

export function weekAlerts(v: View, week: string): Alert[] {
  const out: Alert[] = [], r = v.weeks.get(week), before = v.weeks.get(addDays(week, -7))
  const add = (level: Alert['level'], id: string, title: string, detail: string, step: string) => out.push({ id: `w-${id}`, level, title, detail, step })
  if (risingTwoWeeks(v, week)) add('act', 'rising', 'Meltdowns up two weeks running', 'The weekly rate rose twice in a row.', 'Arrange a review with the behaviour therapist or doctor.')
  if (!r) return out
  for (const g of v.child.goals.filter((g) => g.active)) {
    const a = before?.goals[g.id]?.pct, b = r.goals[g.id]?.pct
    if (a !== undefined && b !== undefined && a - b >= 10) add('watch', `goal-${g.id}`, 'A therapy goal has slipped', `${g.text}: ${a}% to ${b}%.`, 'Discuss the goal with the therapist.')
  }
  if (r.ratings.social === 'worse') add('watch', 'social', 'New social withdrawal', 'From the weekly review.', 'Raise it at the next visit, sooner if skills are being lost.')
  if (r.ratings.independence === 'worse') add('watch', 'indep', 'Relying more on help', 'From the weekly review.', 'Tell the occupational therapist which steps changed.')
  if (r.ratings.flexibility === 'worse') add('watch', 'flex', 'Rituals are taking longer', 'From the weekly review.', 'Tell the therapist which routines are affected.')
  if (r.ratings.mood === 'worse') {
    if (before?.ratings.mood === 'worse') add('act', 'mood', 'Mood change lasting two weeks', 'Low, anxious or agitated in two weekly reviews in a row.', 'Contact the doctor for an assessment of anxiety or low mood.')
    else add('watch', 'mood', 'Mood has changed', 'From the weekly review.', 'Contact the doctor if it lasts two weeks.')
  }
  if (r.bullying) add('act', 'bully', 'Possible bullying', 'From the weekly review.', 'Contact the school now and agree a named adult the child can go to.')
  if (r.schoolRefusal || r.schoolFear || r.ratings.school === 'worse') add('watch', 'school', 'Refusing or afraid of school', 'From the weekly review.', 'Ask the school what has changed, and consider bullying and sensory overload.')
  if (r.careHelpless || r.ratings.caregiver === 'worse') add('act', 'care', 'You need support too', 'You recorded exhaustion or helplessness.', 'Ask someone you trust to take over for a while, and tell the care team. If anyone may be at risk of harm, call emergency services.')
  else if ((r.careStress ?? 0) >= 8) add('watch', 'stress', 'Your stress is high', `${r.careStress} of 10 this week.`, 'Ask the care team about respite and parent support.')
  return out
}

export function growthShift(v: View, month: string) {
  const pts = growthPoints(v).filter((p) => monthOf(p.date) <= month)
  const last = pts.at(-1)
  if (!last || monthOf(last.date) !== month) return []
  return (['weight', 'height', 'bmi'] as const).flatMap((k) => {
    // Largest shift against any measurement in the previous 6 months.
    const b = last.z[k]
    if (b === undefined) return []
    const olds = pts.slice(0, -1).filter((p) => monthOf(p.date) >= addMonths(month, -6) && p.z[k] !== undefined)
    const from = olds.sort((x, y) => Math.abs(b - y.z[k]!) - Math.abs(b - x.z[k]!))[0]
    return from && Math.abs(b - from.z[k]!) >= BAND ? [{ measure: k, from: from.z[k]!, to: b }] : []
  })
}

export function monthAlerts(v: View, month: string): Alert[] {
  const r = v.months.get(month), out: Alert[] = []
  if (!r) return out
  const add = (level: Alert['level'], id: string, title: string, detail: string, step: string) => out.push({ id: `m-${id}`, level, title, detail, step })
  for (const g of growthShift(v, month)) {
    const name = { weight: 'Weight', height: 'Height', bmi: 'BMI' }[g.measure]
    add('act', `growth-${g.measure}`, `${name} is crossing percentiles`, `From the ${percentileText(g.from)} to the ${percentileText(g.to)} percentile within 6 months.`, 'Measure again to rule out an error, then show the growth chart to the doctor.')
  }
  if (r.applied === 'yes' && (r.verdict === 'same' || r.verdict === 'worse')) add('act', 'plan', 'The plan is not helping enough', 'Applied as intended, without improvement.', 'Ask the care team whether to change the plan.')
  if (r.applied === 'partly' || r.applied === 'no') add('watch', 'applied', 'The plan was not fully applied', 'Its effect cannot be judged yet.', 'Tell the care team what got in the way.')
  const fresh = (Object.keys(r.conditions) as Condition[]).filter((c) => r.conditions[c] === 'new')
  if (fresh.length) add('act', 'conditions', 'New symptoms', fresh.map((c) => CONDITIONS[c]).join(', '), 'Contact the doctor. For a seizure lasting 5 minutes or more, call emergency services.')
  if (r.regression) add('act', 'regress', 'Loss of everyday abilities', 'From the monthly review.', 'Contact the doctor for an assessment.')
  if (r.medHarm === 'significant') add('act', 'medharm', 'A side effect is affecting daily life', 'From the monthly review.', 'Contact the prescriber. Do not change the dose yourself.')
  if (r.medBenefit === 'unclear' || r.medBenefit === 'none') add('watch', 'medbenefit', 'Benefit of the medicine is unclear', 'From the monthly review.', 'Ask the prescriber to review it. Do not change the dose yourself.')
  const phys = (Object.keys(PHYSICAL) as (keyof typeof PHYSICAL)[]).filter((k) => r.physical[k] === 'concern')
  if (phys.length) add('watch', 'physical', 'Physical health concern', phys.map((k) => PHYSICAL[k]).join(', '), 'Book the relevant check-up.')
  if (r.unexplained) add('act', 'unexplained', 'Unexplained change in behaviour', 'From the monthly review.', 'Ask the doctor to look for a physical cause, including pain.')
  const nut = [r.selective && 'severe food selectivity', r.pallor && 'pallor', r.fatigue && 'fatigue'].filter(Boolean)
  if (nut.length) add('watch', 'nutrition', 'Possible nutritional gap', (nut.join(', ') as string).replace(/^./, (c) => c.toUpperCase()), 'Ask the doctor whether to check iron and vitamin D.')
  if (r.exhausted) add('act', 'family', 'Lasting exhaustion in the family', 'From the monthly review.', 'Ask the care team for a referral to family support.')
  else if (r.referral) add('watch', 'referral', 'Family support requested', 'From the monthly review.', 'Ask the care team for a referral.')
  return out
}

/** What the home screen shows for a date. */
export function currentAlerts(v: View, date: string): Alert[] {
  const week = startOfWeek(date, v.settings.weekStart), month = monthOf(date)
  const latestWeek = [week, addDays(week, -7)].find((w) => v.weeks.get(w)?.done)
  const latestMonth = [month, addMonths(month, -1)].find((m) => v.months.get(m)?.done)
  const all = [
    ...dayAlerts(v, date), ...trendAlerts(v, date),
    ...weekAlerts(v, latestWeek ?? addDays(week, -7)),
    ...(latestMonth ? monthAlerts(v, latestMonth) : []),
  ]
  return all.sort((a, b) => Number(b.level === 'act') - Number(a.level === 'act'))
}
export const domainAlerts = (v: View, date: string, d: DomainId) => [...dayAlerts(v, date), ...trendAlerts(v, date)].filter((a) => a.domain === d && (a.id !== 'freq' || isLogged(v, date, 'meltdown')))
