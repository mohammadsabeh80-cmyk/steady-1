import { useState } from 'preact/hooks'
import { Check, ChevronRight, Circle, Trash2 } from 'lucide-preact'
import { monthAlerts, risingTwoWeeks, weekAlerts } from '../lib/alerts'
import { addDays, addMonths, addMonthsToDate, fmt, fmtFull, fmtMonth, monthEnd, monthOf, startOfWeek, today } from '../lib/dates'
import { percentileText } from '../lib/growth'
import * as M from '../lib/model'
import { compare } from '../lib/report'
import { baselineRange, growthPoints, summarize } from '../lib/stats'
import { del, notify, patchMonth, patchWeek, put } from '../lib/store'
import { AlertList, Choice, Group, Input, NumberInput, Page, Rate10, Stepper, TextArea, Toggle } from '../ui/parts'
import { back, go } from '../ui/router'
import { CompareTable } from './trends'

const weekName = (w: string) => `${fmt(w)} to ${fmt(addDays(w, 6))}`

export function Reviews({ v }: { v: M.View }) {
  const now = today(), w0 = startOfWeek(now, v.settings.weekStart), m0 = monthOf(now)
  const row = (label: string, sub: string, done: boolean | undefined, path: string) => <li><button onClick={() => go(path)}><span class={done ? 'state done' : 'state'}>{done ? <Check aria-hidden /> : <Circle aria-hidden />}</span><span><b>{label}</b><small>{sub}</small></span><ChevronRight aria-hidden /></button></li>
  return (
    <Page title="Reviews" sub="Step back from the daily record">
      <Group title="Weekly" hint="About 5 minutes: behaviour, therapy goals, school, mood and you.">
        <ul class="list">{[0, 1, 2, 3, 4].map((k) => { const w = addDays(w0, -7 * k), d = v.weeks.get(w)?.done; return row(k === 0 ? 'This week' : k === 1 ? 'Last week' : weekName(w), `${k < 2 ? `${weekName(w)}, ` : ''}${d ? 'reviewed' : 'not reviewed'}`, d, `week/${w}`) })}</ul>
      </Group>
      <Group title="Monthly" hint="Growth, the plan, medicines, physical health and family.">
        <ul class="list">{[0, 1, 2, 3].map((k) => { const m = addMonths(m0, -k), d = v.months.get(m)?.done; return row(fmtMonth(m), d ? 'Reviewed' : 'Not reviewed', d, `month/${m}`) })}</ul>
      </Group>
      <Group title="Rating scales" hint="Every 3 to 6 months, or 6 to 12 for Vineland-3.">
        <ul class="list">{M.SCALES.map((s) => { const last = v.scales.filter((x) => x.type === s.id).at(-1), st = scaleStatus(s, last, now); return row(s.name, st.text, st.ok, `scale/${s.id}`) })}</ul>
      </Group>
    </Page>
  )
}
export function scaleStatus(s: (typeof M.SCALES)[number], last: M.ScaleEntry | undefined, now: string) {
  if (!last) return { ok: false, text: 'No score yet' }
  const from = addMonthsToDate(last.date, s.from), to = addMonthsToDate(last.date, s.to)
  return now > to ? { ok: false, text: `Overdue since ${fmtFull(to)}` } : now >= from ? { ok: false, text: `Can be repeated now, by ${fmtFull(to)}` } : { ok: true, text: `Next from ${fmtFull(from)}` }
}

export function Week({ v, week }: { v: M.View; week: string }) {
  const r = v.weeks.get(week), now = summarize(v, week, addDays(week, 6)), prev = summarize(v, addDays(week, -7), addDays(week, -1))
  const set = (p: Partial<M.WeekReview>) => patchWeek(v.child.id, week, p), alerts = weekAlerts(v, week), goals = v.child.goals.filter((g) => g.active && g.text.trim())
  const note = (k: M.WeekDomain | 'behavior', t?: string) => { const notes = { ...r?.notes }; if (t) notes[k] = t; else delete notes[k]; set({ notes }) }
  const change = now.perWeek !== undefined && prev.perWeek !== undefined ? now.perWeek - prev.perWeek : undefined
  return (
    <Page title="Weekly review" sub={weekName(week)} parent="reviews">
      <Group title="Behaviour trend" hint={`From ${now.behaviorDays} of 7 days with a behaviour record.`}>
        <dl class="figures"><div><dt>Meltdowns</dt><dd>{now.behaviorDays ? now.meltdowns : '-'}</dd><small>{prev.behaviorDays ? `${prev.meltdowns} the week before` : 'No record the week before'}</small></div>
          <div><dt>Average length</dt><dd>{now.minutes === undefined ? '-' : `${Math.round(now.minutes)} min`}</dd><small>{prev.minutes === undefined ? 'No record the week before' : `${Math.round(prev.minutes)} min the week before`}</small></div></dl>
        {change !== undefined && <p class="calc">{risingTwoWeeks(v, week) ? 'Up for two weeks in a row.' : Math.abs(change) < 0.5 ? 'About the same as last week.' : change < 0 ? 'Fewer than last week.' : 'More than last week.'}</p>}
        <Input label="Notes" value={r?.notes.behavior} onChange={(t) => note('behavior', t)} />
      </Group>
      <Group title="Therapy goals" hint="How often did the child manage each goal, out of all tries this week?">
        {goals.length ? goals.map((g) => { const x = r?.goals[g.id], upd = (p: object) => set({ goals: { ...r?.goals, [g.id]: { ...x, ...p } } }); return <div class="goal"><h3 dir="auto">{g.text}</h3><p class="hint">{g.area}</p>
          <Choice label="Achieved" value={x?.pct} onChange={(pct) => upd({ pct })} grid options={[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((n) => ({ v: n, t: `${n}%` })).concat(x?.pct !== undefined && x.pct % 10 ? [{ v: x.pct, t: `${x.pct}%` }] : [])} />
          <Choice label="Help needed" value={x?.help} onChange={(help) => upd({ help })} options={(Object.keys(M.HELP) as M.Help[]).map((k) => ({ v: k, t: M.HELP[k] }))} /></div> })
          : <button class="soft wide" onClick={() => go(`child/${v.child.id}`)}>Add therapy goals</button>}
      </Group>
      {M.WEEK_DOMAINS.map((d) => <Group title={d.name} hint={d.look}>
        <Choice label="Compared with last week" value={r?.ratings[d.id]} onChange={(x) => { const ratings = { ...r?.ratings }; if (x) ratings[d.id] = x; else delete ratings[d.id]; set({ ratings }) }}
          options={[{ v: 'better', t: 'Better', s: d.better }, { v: 'same', t: 'Same' }, { v: 'worse', t: 'Worse', s: d.worse }]} />
        {d.id === 'school' && <>
          <Stepper label="Days attended" value={r?.schoolDays} max={7} onChange={(schoolDays) => set({ schoolDays })} />
          <Toggle label="Refused school" value={r?.schoolRefusal} onChange={(schoolRefusal) => set({ schoolRefusal })} />
          <Toggle label="Signs of fear" value={r?.schoolFear} onChange={(schoolFear) => set({ schoolFear })} />
          <Toggle label="Possible bullying" value={r?.bullying} onChange={(bullying) => set({ bullying })} /></>}
        {d.id === 'caregiver' && <>
          <Stepper label="Your sleep a night" unit="h" value={r?.careSleep} max={14} onChange={(careSleep) => set({ careSleep })} />
          <Rate10 label="Your stress, 0 none to 10 overwhelming" value={r?.careStress} onChange={(careStress) => set({ careStress })} />
          <Toggle label="I had enough support" value={r?.careSupport} onChange={(careSupport) => set({ careSupport })} />
          <Toggle label="I felt helpless" value={r?.careHelpless} onChange={(careHelpless) => set({ careHelpless })} /></>}
        <Input label="Notes" value={r?.notes[d.id]} onChange={(t) => note(d.id, t)} />
      </Group>)}
      {alerts.length > 0 && <Group title="What this means"><AlertList items={alerts} /></Group>}
      <button class="primary wide" onClick={() => { set({ done: true }); notify('Weekly review saved'); back('reviews') }}>{r?.done ? 'Save changes' : 'Finish review'}</button>
    </Page>
  )
}

export function Month({ v, month }: { v: M.View; month: string }) {
  const r = v.months.get(month), set = (p: Partial<M.MonthReview>) => patchMonth(v.child.id, month, p)
  const end = monthEnd(month) > today() ? today() : monthEnd(month), base = baselineRange(v, end)
  const s = summarize(v, `${month}-01`, end), p = growthPoints(v).find((x) => monthOf(x.date) === month), alerts = monthAlerts(v, month)
  const rows = compare(s, summarize(v, `${addMonths(month, -1)}-01`, monthEnd(addMonths(month, -1))), base && summarize(v, base.from, base.to))
  return (
    <Page title="Monthly review" sub={fmtMonth(month)} parent="reviews">
      <Group title="Growth" hint="Weigh without shoes or heavy clothes. Measure height against a wall.">
        <div class="cols"><NumberInput label="Weight" unit="kg" min={2} max={200} value={r?.weight} onChange={(weight) => set({ weight, measuredOn: r?.measuredOn ?? end })} />
          <NumberInput label="Height" unit="cm" min={45} max={220} value={r?.height} onChange={(height) => set({ height, measuredOn: r?.measuredOn ?? end })} /></div>
        <Input type="date" label="Measured on" value={r?.measuredOn} min={`${month}-01`} max={end} onChange={(d) => d && monthOf(d) === month && set({ measuredOn: d })} />
        {p && <dl class="figures">{([['weight', 'Weight', p.weight, 'kg'], ['height', 'Height', p.height, 'cm'], ['bmi', 'BMI', p.bmi, '']] as const).map(([k, n, x, u]) => x && <div><dt>{n}</dt><dd>{+x.toFixed(1)}{u && <small> {u}</small>}</dd><small>{p.z[k] === undefined ? 'No WHO reference at this age' : `${percentileText(p.z[k]!)} percentile`}</small></div>)}</dl>}
      </Group>
      <Group title="Is the plan working" hint={base ? `Baseline: ${fmtFull(base.from)} to ${fmtFull(base.to)}.` : 'The baseline is ready after the first 14 days of records.'}>
        <CompareTable rows={rows} head={['Month', 'Before', 'Baseline']} />
        <Choice label="Was the plan applied as intended" value={r?.applied} onChange={(applied) => set({ applied })} options={[{ v: 'yes', t: 'Yes' }, { v: 'partly', t: 'Partly' }, { v: 'no', t: 'No' }]} />
        <Choice label="Overall, against the baseline" value={r?.verdict} onChange={(verdict) => set({ verdict })} options={[{ v: 'better', t: 'Better' }, { v: 'same', t: 'No change' }, { v: 'worse', t: 'Worse' }]} />
        <Input label="Notes" value={r?.planNote} onChange={(planNote) => set({ planNote })} />
      </Group>
      <Group title="Related conditions">
        {(Object.keys(M.CONDITIONS) as M.Condition[]).map((c) => <Choice label={M.CONDITIONS[c]} value={r?.conditions[c]} onChange={(x) => { const conditions = { ...r?.conditions }; if (x) conditions[c] = x; else delete conditions[c]; set({ conditions }) }} options={[{ v: 'no', t: 'No signs' }, { v: 'stable', t: 'Known, stable' }, { v: 'new', t: 'New symptoms' }]} />)}
        <Toggle label="Lost everyday abilities" value={r?.regression} onChange={(regression) => set({ regression })} />
      </Group>
      <Group title="Medicines" hint={s.adherence === undefined ? 'No doses recorded this month.' : `${Math.round(s.adherence)}% of recorded doses were given this month.`}>
        <Choice label="Benefit" value={r?.medBenefit} onChange={(medBenefit) => set({ medBenefit })} options={[{ v: 'clear', t: 'Clear' }, { v: 'unclear', t: 'Unclear' }, { v: 'none', t: 'None' }]} />
        <Choice label="Side effects" value={r?.medHarm} onChange={(medHarm) => set({ medHarm })} options={[{ v: 'none', t: 'None' }, { v: 'mild', t: 'Mild' }, { v: 'significant', t: 'Affect daily life' }]} />
        <Toggle label="Ask about lowering the dose" hint="Only the prescriber should change a dose" value={r?.medReduce} onChange={(medReduce) => set({ medReduce })} />
      </Group>
      <Group title="Physical health">
        {(Object.keys(M.PHYSICAL) as (keyof typeof M.PHYSICAL)[]).map((k) => <Choice label={M.PHYSICAL[k]} value={r?.physical[k]} onChange={(x) => { const physical = { ...r?.physical }; if (x) physical[k] = x; else delete physical[k]; set({ physical }) }} options={[{ v: 'ok', t: 'Fine' }, { v: 'due', t: 'Check due' }, { v: 'concern', t: 'Concern' }]} />)}
        <Toggle label="Unexplained change in behaviour" value={r?.unexplained} onChange={(unexplained) => set({ unexplained })} />
      </Group>
      <Group title="Nutrition" hint={`${s.foods} different foods accepted this month.`}>
        <Toggle label="Severe selectivity" hint="Very few foods, or whole food groups refused" value={r?.selective} onChange={(selective) => set({ selective })} />
        <Toggle label="Looks pale" value={r?.pallor} onChange={(pallor) => set({ pallor })} />
        <Toggle label="Tired or weak" value={r?.fatigue} onChange={(fatigue) => set({ fatigue })} />
      </Group>
      <Group title="Family">
        <Rate10 label="Family stress, 0 none to 10 overwhelming" value={r?.famStress} onChange={(famStress) => set({ famStress })} />
        <Toggle label="Brothers or sisters need more support" value={r?.siblings} onChange={(siblings) => set({ siblings })} />
        <Toggle label="We would like a referral" value={r?.referral} onChange={(referral) => set({ referral })} />
        <Toggle label="Lasting exhaustion" value={r?.exhausted} onChange={(exhausted) => set({ exhausted })} />
        <TextArea label="Notes" value={r?.note} onChange={(note) => set({ note })} />
      </Group>
      {alerts.length > 0 && <Group title="What this means"><AlertList items={alerts} /></Group>}
      <button class="primary wide" onClick={() => { set({ done: true }); notify('Monthly review saved'); back('reviews') }}>{r?.done ? 'Save changes' : 'Finish review'}</button>
    </Page>
  )
}

export function Scale({ v, type }: { v: M.View; type: M.ScaleType }) {
  const s = M.SCALES.find((x) => x.id === type)!, all = v.scales.filter((x) => x.type === type)
  const [date, setDate] = useState<string | undefined>(today()), [score, setScore] = useState<number>(), [by, setBy] = useState<string>(), [n, setN] = useState(0)
  return (
    <Page title={s.name} sub={s.about} parent="reviews">
      <Group title="Add a score" hint="The questionnaire is copyrighted and is completed with your clinician. Record only the final score here.">
        <NumberInput key={n} label="Score" min={s.min} max={s.max} value={score} onChange={setScore} hint={`Higher means ${s.higher === 'worse' ? 'more difficulty' : 'stronger skills'}.`} />
        <Input type="date" label="Date" value={date} max={today()} onChange={setDate} /><Input label="Completed by" value={by} onChange={setBy} />
        <button class="primary wide" disabled={score === undefined || !date} onClick={() => { put('scales', { id: M.uid(), childId: v.child.id, type, date: date!, score: score!, by }); setScore(undefined); setN(n + 1); notify('Score saved') }}>Save score</button>
      </Group>
      {all.length > 0 && <Group title="Scores"><ul class="list">{[...all].reverse().map((x) => { const prev = all[all.indexOf(x) - 1], d = prev && x.score - prev.score
        return <li class="flat"><span><b>{x.score}</b><small dir="auto">{fmtFull(x.date)}{x.by && `, ${x.by}`}{d ? `, ${Math.abs(d)} points ${d < 0 ? 'lower' : 'higher'}` : ''}</small></span><button class="icon" aria-label={`Delete score ${x.score}`} onClick={() => { del('scales', x.id); notify('Score deleted', { undo: () => put('scales', x) }) }}><Trash2 /></button></li> })}</ul></Group>}
      <p class="hint">ADOS-2 is a diagnostic tool, not a follow-up scale, so it is not tracked here.</p>
    </Page>
  )
}
