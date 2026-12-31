import { useState } from 'preact/hooks'
import { ChevronRight, Plus, Trash2 } from 'lucide-preact'
import { domainAlerts } from '../lib/alerts'
import { addDays, dur, fmtLong, nowTime, today } from '../lib/dates'
import * as M from '../lib/model'
import { activeMeds, eventsOn, latency, sleepMinutes } from '../lib/stats'
import { del, notify, patchDay, put } from '../lib/store'
import { AlertList, Chips, Choice, Empty, Group, Input, NumberInput, Page, Rate10, Stepper, TextArea, Toggle } from '../ui/parts'
import { back, go } from '../ui/router'

const NONE_KEY = { meltdown: 'noMeltdown', harm: 'noHarm', safety: 'noSafety' } as const

export function Log({ v, id, date }: { v: M.View; id: M.DomainId; date: string }) {
  const day = v.days.get(date), alerts = domainAlerts(v, date, id), cid = v.child.id
  /** Every change is stored straight away; there is no unsaved state to lose. */
  const set = <K extends 'sleep' | 'food' | 'toilet' | 'comm' | 'sensory' | 'meds'>(k: K, patch: Partial<NonNullable<M.DayLog[K]>>) => patchDay(cid, date, { [k]: { ...day?.[k], ...patch } })
  const isEvent = id in NONE_KEY, cleared = !isEvent && day?.[id as 'sleep']
  return (
    <Page title={M.domainName(id)} sub={fmtLong(date)} parent="today">
      {id === 'sleep' && <SleepForm v={v} date={date} s={day?.sleep} set={(p) => set('sleep', p)} />}
      {id === 'food' && <FoodForm v={v} f={day?.food} set={(p) => set('food', p)} />}
      {id === 'toilet' && <Group>
        <Stepper label="Bowel movements" value={day?.toilet?.count} max={15} onChange={(count) => set('toilet', { count, ...(count ? {} : { bristol: undefined }) })} />
        {!!day?.toilet?.count && <Choice label="Consistency (Bristol scale)" value={day.toilet.bristol} onChange={(bristol) => set('toilet', { bristol })} options={M.BRISTOL.map((s, i) => ({ v: i + 1, t: `Type ${i + 1}`, s }))} />}
        <Toggle label="Pain" value={day?.toilet?.pain} onChange={(pain) => set('toilet', { pain })} />
        <Toggle label="Blood" value={day?.toilet?.blood} onChange={(blood) => set('toilet', { blood })} />
        {v.child.toiletTrained && <Toggle label="Soiled clothes" hint="After being toilet trained" value={day?.toilet?.soiling} onChange={(soiling) => set('toilet', { soiling })} />}
      </Group>}
      {id === 'comm' && <Group hint="Count, or estimate, what the child started without being prompted.">
        <Stepper label="Initiations" value={day?.comm?.initiations} onChange={(initiations) => set('comm', { initiations })} />
        <Stepper label="Requests" value={day?.comm?.requests} onChange={(requests) => set('comm', { requests })} />
        <Chips label="How" options={M.COMM_MODES} value={day?.comm?.modes} onChange={(modes) => set('comm', { modes })} />
        <Toggle label="Lost words or skills" hint="Something the child could say or do before" value={day?.comm?.lost} onChange={(lost) => set('comm', { lost })} />
        {day?.comm?.lost && <Input label="Which words or skills" value={day.comm.lostWhat} onChange={(lostWhat) => set('comm', { lostWhat })} />}
      </Group>}
      {id === 'sensory' && <Group>
        {!day?.sensory?.triggers?.length && <Toggle label="No strong reactions today" value={day?.sensory?.none} onChange={(none) => set('sensory', { none })} />}
        <Chips label="Triggers" options={M.TRIGGERS} value={day?.sensory?.triggers} onChange={(triggers) => set('sensory', { triggers, none: undefined })} />
        <Toggle label="Avoiding more than usual" value={day?.sensory?.more} onChange={(more) => set('sensory', { more, none: undefined })} />
        <Toggle label="Stopped a daily activity" hint="Such as meals, washing, school or going out" value={day?.sensory?.disrupted} onChange={(disrupted) => set('sensory', { disrupted, none: undefined })} />
        <Input label="What happened" value={day?.sensory?.note} onChange={(note) => set('sensory', { note })} />
      </Group>}
      {id === 'meds' && <MedsForm v={v} m={day?.meds} set={(p) => set('meds', p)} />}
      {isEvent && <Events v={v} date={date} kind={id as M.EvKind} />}
      {alerts.length > 0 && <Group title="What this means"><AlertList items={alerts} /></Group>}
      <button class="primary wide" onClick={() => back('today')}>Done</button>
      {cleared && <button class="link danger-text" onClick={() => { const old = day![id as 'sleep']; patchDay(cid, date, { [id]: undefined }); notify('Record cleared', { undo: () => patchDay(cid, date, { [id]: old }) }); back('today') }}>Clear this record</button>}
    </Page>
  )
}

function SleepForm({ v, date, s, set }: { v: M.View; date: string; s?: M.Sleep; set: (p: M.Sleep) => void }) {
  const old = Array.from({ length: 14 }, (_, i) => v.days.get(addDays(date, -i - 1))?.sleep).find((x) => x?.bed && x.asleep && x.wake)
  const d = { sleep: s } as M.DayLog, l = latency(d), m = sleepMinutes(d)
  return <Group hint="The night that ended this morning.">
    {!s?.bed && old && <button class="soft wide" onClick={() => set({ bed: old.bed, asleep: old.asleep, wake: old.wake })}>Same times as last record ({old.bed}, {old.asleep}, {old.wake})</button>}
    <div class="cols">
      <Input type="time" label="In bed" value={s?.bed} onChange={(bed) => set({ bed })} />
      <Input type="time" label="Asleep" value={s?.asleep} onChange={(asleep) => set({ asleep })} />
      <Input type="time" label="Woke up" value={s?.wake} onChange={(wake) => set({ wake })} />
    </div>
    {(l !== undefined || m !== undefined) && <p class="calc">{[l !== undefined && `${dur(l)} to fall asleep`, m !== undefined && `${dur(m)} of sleep`].filter(Boolean).join(', ')}</p>}
    {s?.bed && s.asleep && l === undefined && <p class="error" role="alert">The asleep time looks earlier than bedtime. Check both times.</p>}
    <Stepper label="Night wakings" value={s?.wakings} max={20} onChange={(wakings) => set({ wakings })} />
    <Toggle label="Snoring" value={s?.snoring} onChange={(snoring) => set({ snoring })} />
    <Toggle label="Pauses in breathing" value={s?.pauses} onChange={(pauses) => set({ pauses })} />
  </Group>
}

function FoodForm({ v, f, set }: { v: M.View; f?: M.Food; set: (p: M.Food) => void }) {
  const amounts = [{ v: 'none', t: 'None' }, { v: 'little', t: 'A little' }, { v: 'half', t: 'Half' }, { v: 'most', t: 'Most' }] as { v: M.Amount; t: string }[]
  const learn = (x: string) => put('children', { ...v.child, foods: [...v.child.foods, x] })
  return <Group>
    {([['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snacks', 'Snacks']] as const).map(([k, t]) =>
      <Choice label={t} options={amounts} value={f?.meals?.[k]} onChange={(a) => { const meals = { ...f?.meals }; if (a) meals[k] = a; else delete meals[k]; set({ meals }) }} />)}
    <Stepper label="Fluids" unit="cups" value={f?.fluids} max={20} onChange={(fluids) => set({ fluids })} />
    <Chips label="Foods accepted" options={v.child.foods} value={f?.accepted} add={learn} onChange={(accepted) => set({ accepted, refused: f?.refused?.filter((x) => !accepted.includes(x)) })} />
    {v.child.foods.length > 0 && <Chips label="Refused, although accepted before" options={v.child.foods.filter((x) => !f?.accepted?.includes(x))} value={f?.refused} onChange={(refused) => set({ refused })} />}
    <Toggle label="Choking or coughing while eating" value={f?.choking} onChange={(choking) => set({ choking })} />
    <Toggle label="Ate something that is not food (pica)" value={f?.pica} onChange={(pica) => set({ pica })} />
    {f?.pica && <Input label="What was it" value={f.picaWhat} onChange={(picaWhat) => set({ picaWhat })} />}
  </Group>
}

function MedsForm({ v, m, set }: { v: M.View; m?: M.Meds; set: (p: M.Meds) => void }) {
  const meds = activeMeds(v)
  if (!meds.length) return <Empty title="No medicines yet" text="Add the medicines the child takes, with their times, to record doses here."><button class="soft" onClick={() => go(`child/${v.child.id}`)}>Add medicines</button></Empty>
  const dose = (key: string, s?: M.DoseState) => { const doses = { ...m?.doses }; if (s) doses[key] = s; else delete doses[key]; set({ doses }) }
  return <>
    <Group title="Doses">{meds.flatMap((x) => (x.times.length ? x.times : ['']).map((t) => {
      const key = `${x.id}@${t || 'prn'}`
      return <Choice label={`${x.name} ${x.dose}, ${t || 'as needed'}`} value={m?.doses?.[key]} onChange={(s) => dose(key, s)} options={t ? [{ v: 'given', t: 'Given' }, { v: 'missed', t: 'Missed' }] : [{ v: 'given', t: 'Given today' }]} />
    }))}</Group>
    <Group title="Possible side effects">
      <Toggle label="Severe drowsiness" value={m?.drowsy} onChange={(drowsy) => set({ drowsy })} />
      <Toggle label="Restlessness" value={m?.restless} onChange={(restless) => set({ restless })} />
      <Toggle label="Involuntary movements" hint="Tics, jerks, stiff or twisting movements" value={m?.movements} onChange={(movements) => set({ movements })} />
      <Input label="Other side effect" value={m?.other} onChange={(other) => set({ other })} />
    </Group>
  </>
}

function Events({ v, date, kind }: { v: M.View; date: string; kind: M.EvKind }) {
  const list = eventsOn(v, date, kind), key = NONE_KEY[kind], none = !!v.days.get(date)?.[key]
  const describe = (e: M.Ev) => e.kind === 'meltdown' ? [e.minutes && `${e.minutes} min`, e.intensity !== undefined && `intensity ${e.intensity}`, e.before?.[0]] : e.kind === 'harm' ? [e.form?.join(', '), e.site?.join(', '), e.injury && 'injury'] : [e.where, e.unsupervised && 'unsupervised']
  const word = { meltdown: 'meltdown', harm: 'episode', safety: 'incident' }[kind]
  return <Group>
    {!list.length && <Toggle label="None today" value={none} onChange={(x) => patchDay(v.child.id, date, { [key]: x || undefined })} />}
    {list.length > 0 && <ul class="list">{list.map((e) => <li><button onClick={() => go(`event/${kind}/${date}/${e.id}`)}><span><b>{e.time}</b><small dir="auto">{describe(e).filter(Boolean).join(', ') || 'Add details'}</small></span><ChevronRight aria-hidden /></button></li>)}</ul>}
    <button class="soft wide" onClick={() => go(`event/${kind}/${date}/${M.uid()}`)}><Plus aria-hidden />Add {word}</button>
  </Group>
}

export function EventForm({ v, kind, date, id }: { v: M.View; kind: M.EvKind; date: string; id: string }) {
  const stored = v.events.find((e) => e.id === id)
  const [start] = useState(() => (date === today() ? nowTime() : '12:00'))
  const e = stored ?? ({ id, childId: v.child.id, kind, date, time: start } as M.Ev)
  const set = (patch: object) => put('events', { ...e, ...patch } as M.Ev)
  const title = { meltdown: 'Meltdown', harm: 'Self-injury or aggression', safety: 'Safety incident' }[kind]
  return (
    <Page title={title} sub={fmtLong(e.date)} parent={`log/${kind}/${date}`}>
      <Group><div class="cols"><Input type="time" label="Time" value={e.time} onChange={(time) => time && set({ time })} />
        {e.kind === 'meltdown' && <NumberInput key={stored ? 1 : 0} label="Length" unit="min" min={1} max={600} value={e.minutes} onChange={(minutes) => set({ minutes })} />}
        {e.kind === 'safety' && <NumberInput label="Away for" unit="min" min={0} max={1440} value={e.minutes} onChange={(minutes) => set({ minutes })} />}
      </div></Group>
      {e.kind === 'meltdown' && <>
        <Group><Rate10 label="Intensity, 0 mild to 10 most severe" value={e.intensity} onChange={(intensity) => set({ intensity })} /></Group>
        <Group title="A. What came before"><Chips label="Antecedent" options={M.BEFORE} value={e.before} onChange={(x) => set({ before: x.includes(M.NO_TRIGGER) && !e.before?.includes(M.NO_TRIGGER) ? [M.NO_TRIGGER] : x.length > 1 ? x.filter((y) => y !== M.NO_TRIGGER) : x })} /><Input label="Details" value={e.beforeNote} onChange={(beforeNote) => set({ beforeNote })} /></Group>
        <Group title="B. What the child did"><Chips label="Behaviour" options={M.BEHAVIOR} value={e.behavior} onChange={(behavior) => set({ behavior })} /><Input label="Details" value={e.behaviorNote} onChange={(behaviorNote) => set({ behaviorNote })} /></Group>
        <Group title="C. What happened next"><Chips label="Consequence" options={M.AFTER} value={e.after} onChange={(after) => set({ after })} /><Input label="Details" value={e.afterNote} onChange={(afterNote) => set({ afterNote })} /></Group>
      </>}
      {e.kind === 'harm' && <Group>
        <Choice label="Towards" value={e.target} onChange={(target) => set({ target })} options={[{ v: 'self', t: 'Self' }, { v: 'others', t: 'Others' }]} />
        <Chips label="Form" options={M.HARM_FORMS} value={e.form} onChange={(form) => set({ form })} />
        <Chips label="Place on the body" options={M.HARM_SITES} value={e.site} onChange={(site) => set({ site })} />
        <TextArea label="What was happening before" value={e.before} onChange={(before) => set({ before })} rows={2} />
        <Toggle label="Someone was injured" value={e.injury} onChange={(injury) => set({ injury })} />
        <Toggle label="New, sudden behaviour" hint="Not seen before, or suddenly much worse" value={e.sudden} onChange={(sudden) => set({ sudden })} />
      </Group>}
      {e.kind === 'safety' && <Group>
        <Toggle label="Left without supervision" hint="Leave off if the child was stopped in time" value={e.unsupervised} onChange={(unsupervised) => set({ unsupervised })} />
        <Input label="Where, or heading where" value={e.where} onChange={(where) => set({ where })} />
      </Group>}
      {kind !== 'meltdown' && <TextArea label="Notes" value={e.note} onChange={(note) => set({ note })} />}
      <button class="primary wide" onClick={() => { if (!stored) set({}); back(`log/${kind}/${date}`) }}>Save</button>
      {stored && <button class="link danger-text" onClick={() => { del('events', id); notify('Record deleted', { undo: () => put('events', stored) }); back(`log/${kind}/${date}`) }}><Trash2 size={18} aria-hidden />Delete</button>}
    </Page>
  )
}
