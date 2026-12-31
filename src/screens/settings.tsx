import { signal } from '@preact/signals'
import { useRef, useState } from 'preact/hooks'
import { ChevronRight, Plus, Trash2 } from 'lucide-preact'
import { NeedsPassword, pack, unpack } from '../lib/backup'
import { addDays, ageMonths, diffDays, fmtFull, today } from '../lib/dates'
import { remindersIcs } from '../lib/ics'
import * as M from '../lib/model'
import { sampleData } from '../lib/sample'
import { baselineRange } from '../lib/stats'
import { children, deleteChild, dump, newChild, notify, PREVIEW, put, setSettings, settings, view, wipe, writeAll, type Dump } from '../lib/store'
import { Chips, Choice, confirmDialog, FileButton, Group, Input, Page, Stepper, Toggle } from '../ui/parts'
import { back, go } from '../ui/router'

interface InstallEvent extends Event { prompt(): Promise<void> }
const installEvent = signal<InstallEvent | null>(null)
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent.value = e as InstallEvent })
addEventListener('appinstalled', () => (installEvent.value = null))
export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export function InstallCard() {
  if (PREVIEW || installed()) return null
  if (isApple()) return <section class="note"><h2>Install before you start recording</h2><p>On iPhone and iPad, the installed app keeps its own records. In Safari, tap Share, then Add to Home Screen, and open Steady from there.</p></section>
  if (!installEvent.value) return null
  return <section class="note"><h2>Install on this phone</h2><p>Opens like any other app and works without internet.</p><button class="soft" onClick={() => installEvent.value?.prompt()}>Install</button></section>
}
export function BackupCard({ v }: { v: M.View }) {
  const last = v.settings.lastBackup, now = today()
  if (PREVIEW || v.child.sample || v.days.size < 7 || (last && diffDays(last, now) < 14)) return null
  return <section class="note"><h2>Back up your records</h2><p>{last ? `The last backup was on ${fmtFull(last)}.` : 'There is no backup yet.'} If this phone is lost, so are the records.</p><button class="soft" onClick={() => go('backup')}>Back up</button></section>
}

export async function loadSample() {
  const s = sampleData()
  await writeAll({ ...s, settings: [{ ...settings(), activeChild: 'sample' }] }, false)
  go('today')
}

const Link = ({ label, sub, to }: { label: string; sub?: string; to: string }) => <li><button onClick={() => go(to)}><span><b dir="auto">{label}</b>{sub && <small>{sub}</small>}</span><ChevronRight aria-hidden /></button></li>
export function Settings({ v }: { v: M.View }) {
  const s = settings(), all = children(), lim = (k: 'latencyMin' | 'wakings' | 'bowelDays', min: number, step = 1) => (n: number) => setSettings({ [k]: Math.max(min, n > s[k] ? s[k] + step : s[k] - step) })
  return (
    <Page title="Settings">
      <Group title="Children"><ul class="list">{all.map((c) => <Link label={c.name} sub={c.sample ? 'Sample data' : 'Profile, medicines, therapy goals, baseline'} to={`child/${c.id}`} />)}</ul>
        <button class="soft wide" onClick={() => go('child/new')}><Plus aria-hidden />Add a child</button></Group>
      <Group title="Records"><ul class="list"><Link label="Backup and restore" sub={s.lastBackup ? `Last backup ${fmtFull(s.lastBackup)}` : 'No backup yet'} to="backup" /><Link label="Reminders" sub="Through the phone's calendar" to="reminders" /><Link label="About, privacy and limits" to="about" /></ul></Group>
      <Group title="When to flag a sign" hint="Starting values. Agree any change with your clinician.">
        <Stepper label="Slow to fall asleep, over" unit="min" value={s.latencyMin} max={120} onChange={lim('latencyMin', 10, 5)} />
        <Stepper label="Night wakings, from" value={s.wakings} max={10} onChange={lim('wakings', 1)} />
        <Stepper label="No bowel movement, from" unit="days" value={s.bowelDays} max={7} onChange={lim('bowelDays', 2)} />
      </Group>
      <Group><Choice label="Week starts on" value={s.weekStart} options={[{ v: 6, t: 'Saturday' }, { v: 0, t: 'Sunday' }, { v: 1, t: 'Monday' }]} onChange={async (x) => {
        if (x === undefined) return
        if (v.weeks.size && !(await confirmDialog({ title: 'Change the first day of the week?', text: 'Weekly reviews already saved stay under their old weeks and will no longer appear in the list.', yes: 'Change it' }))) return
        setSettings({ weekStart: x })
      }} /></Group>
      {!all.some((c) => c.sample) && <button class="link" onClick={loadSample}>Add a sample child to explore the app</button>}
    </Page>
  )
}

export function ChildForm({ id }: { id: string }) {
  const stored = children().find((c) => c.id === id), [draft, setDraft] = useState<M.Child>(() => stored ?? newChild()), [tried, setTried] = useState(false)
  const set = (p: Partial<M.Child>) => { const next = { ...draft, ...p }; setDraft(next); if (stored && next.name.trim() && next.dob) put('children', next) }
  const now = today(), base = stored && baselineRangeOf(stored.id), missing = !draft.name.trim() ? 'Enter a name or nickname.' : !draft.dob ? 'Enter the date of birth.' : draft.dob > now ? 'The date of birth is in the future.' : ''
  const goal = (x: M.Goal, p: Partial<M.Goal>) => set({ goals: draft.goals.map((g) => (g.id === x.id ? { ...g, ...p } : g)) })
  const med = (x: M.Med, p: Partial<M.Med>) => set({ meds: draft.meds.map((m) => (m.id === x.id ? { ...m, ...p } : m)) })
  return (
    <Page title={stored ? 'Child profile' : 'Add a child'} sub={stored?.sample ? 'Sample data' : undefined} parent="settings">
      <Group>
        <Input label="Name or nickname" value={draft.name} onChange={(x) => set({ name: x ?? '' })} />
        <Input type="date" label="Date of birth" value={draft.dob} max={now} onChange={(x) => set({ dob: x ?? '' })} hint={draft.dob && ageMonths(draft.dob, now) > 228 ? 'WHO growth references end at 19 years.' : undefined} />
        <Choice label="Growth chart" value={draft.sex} onChange={(x) => x && set({ sex: x })} options={[{ v: 'boy', t: 'Boys' }, { v: 'girl', t: 'Girls' }]} />
        <Toggle label="Toilet trained" value={draft.toiletTrained} onChange={(toiletTrained) => set({ toiletTrained })} />
      </Group>
      <Group title="Medicines">{draft.meds.filter((m) => m.active).map((m) => <div class="goal" key={m.id}>
        <div class="cols"><Input label="Name" value={m.name} onChange={(x) => med(m, { name: x ?? '' })} /><Input label="Dose" value={m.dose} onChange={(x) => med(m, { dose: x ?? '' })} /></div>
        <Times value={m.times} onChange={(times) => med(m, { times })} />
        <button class="link danger-text" onClick={() => { const old = draft; set({ meds: draft.meds.map((x) => (x.id === m.id ? { ...x, active: false } : x)) }); notify('Medicine stopped. Past doses are kept.', { undo: () => { setDraft(old); if (stored) put('children', old) } }) }}>Stop tracking</button></div>)}
        <button class="soft wide" onClick={() => set({ meds: [...draft.meds, { id: M.uid(), name: '', dose: '', times: [], active: true }] })}><Plus aria-hidden />Add medicine</button></Group>
      <Group title="Therapy goals" hint="Reviewed each week as a percentage achieved.">{draft.goals.filter((g) => g.active).map((g) => <div class="goal" key={g.id}>
        <Input label="Goal" value={g.text} onChange={(x) => goal(g, { text: x ?? '' })} />
        <Choice label="Area" value={g.area} onChange={(x) => x && goal(g, { area: x })} options={[{ v: 'Speech', t: 'Speech' }, { v: 'Behaviour', t: 'Behaviour' }, { v: 'Occupational', t: 'Occupational' }]} />
        <button class="link danger-text" onClick={() => goal(g, { active: false })}>Remove goal</button></div>)}
        <button class="soft wide" onClick={() => set({ goals: [...draft.goals, { id: M.uid(), area: 'Speech', text: '', active: true }] })}><Plus aria-hidden />Add goal</button></Group>
      <Group title="Foods usually accepted"><Chips label="Tap a food to remove it" options={[]} value={draft.foods} onChange={(foods) => set({ foods })} add={() => {}} /></Group>
      {stored && <Group title="Baseline" hint="The period later months are compared with. Without dates, the first 14 days of records are used."><div class="cols">
        <Input type="date" label="From" value={draft.baselineFrom ?? base?.from} max={now} onChange={(x) => set({ baselineFrom: x, baselineTo: x && (!draft.baselineTo || draft.baselineTo < x) ? addDays(x, 13) : draft.baselineTo })} />
        <Input type="date" label="To" value={draft.baselineTo ?? base?.to} min={draft.baselineFrom ?? base?.from} max={now} onChange={(x) => set({ baselineFrom: draft.baselineFrom ?? base?.from, baselineTo: x })} /></div></Group>}
      {tried && missing && <p class="error" role="alert">{missing}</p>}
      <button class="primary wide" onClick={() => {
        if (missing) return setTried(true)
        if (!stored) { put('children', { ...draft, name: draft.name.trim() }); setSettings({ activeChild: draft.id }); navigator.storage?.persist?.() }
        stored ? back('settings') : go('today')
      }}>{stored ? 'Done' : 'Start recording'}</button>
      {stored && <button class="link danger-text" onClick={async () => { if (await confirmDialog({ title: `Delete ${stored.name}?`, text: 'All records for this child are removed from this phone. This cannot be undone.', yes: 'Delete everything', danger: true })) { await deleteChild(stored.id); go('today') } }}><Trash2 size={18} aria-hidden />Delete this child and all records</button>}
    </Page>
  )
}
const baselineRangeOf = (id: string) => { const v = view(id); return v && baselineRange(v) }

function Times({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState<string>()
  return <fieldset class="chips"><legend>Times{!value.length && ' (none: as needed)'}</legend>
    {value.length > 0 && <div>{value.map((x) => <button type="button" aria-pressed aria-label={`Remove ${x}`} onClick={() => onChange(value.filter((y) => y !== x))}>{x}</button>)}</div>}
    <form onSubmit={(e) => { e.preventDefault(); if (t) onChange([...new Set([...value, t])].sort()); setT(undefined) }}><input type="time" aria-label="New dose time" value={t ?? ''} onInput={(e) => setT(e.currentTarget.value)} /><button class="soft" disabled={!t}>Add time</button></form></fieldset>
}

export function Backup() {
  const [pass, setPass] = useState<string>(), [open, setOpen] = useState<string>(), [text, setText] = useState<string>(), [err, setErr] = useState(''), file = useRef<HTMLInputElement>(null)
  const restore = async (raw: string, pw?: string) => {
    setErr('')
    let d: Dump
    try { d = await unpack(raw, pw) } catch (e) { if (e instanceof NeedsPassword) setText(raw); setErr((e as Error).message); return }
    const n = d.children.map((c) => c.name).join(', ') || 'no children'
    if (await confirmDialog({ title: 'Replace what is on this phone?', text: `The backup holds ${d.days.length} daily records for ${n}. Everything now in the app is replaced.`, yes: 'Replace', danger: true })) {
      try { await writeAll(d, true); notify('Backup restored'); go('today') } catch (e) { console.error(e); setErr('The backup could not be stored. Nothing was changed.') }
    }
  }
  return (
    <Page title="Backup and restore" parent="settings">
      <Group title="Back up" hint="Creates one file with every record. Keep it somewhere other than this phone.">
        <Input type="password" label="Password (recommended)" value={pass} onChange={setPass} hint="Encrypts the file. A forgotten password cannot be recovered." />
        <FileButton label="Create backup" ready="Save the backup file" stale={pass} name={`steady-backup-${today()}.json`} type="application/json" make={() => pack(dump(), pass)} onDone={() => setSettings({ lastBackup: today() })} />
      </Group>
      <Group title="Restore">
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={async (e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; setText(undefined); if (f) restore(await f.text()) }} />
        <button class="soft wide" onClick={() => file.current!.click()}>Choose a backup file</button>
        {text && <><Input type="password" label="Backup password" value={open} onChange={setOpen} /><button class="primary wide" disabled={!open} onClick={() => restore(text, open)}>Unlock and restore</button></>}
        {err && <p class="error" role="alert">{err}</p>}
      </Group>
      <button class="link danger-text" onClick={async () => { if (await confirmDialog({ title: 'Erase everything?', text: 'All children and records are removed from this phone. This cannot be undone.', yes: 'Erase', danger: true })) { await wipe(); go('today') } }}>Erase all data on this phone</button>
    </Page>
  )
}

export function Reminders({ v }: { v: M.View }) {
  return (
    <Page title="Reminders" parent="settings">
      <Group hint="A web app cannot ring reliably while it is closed, so Steady gives your phone's calendar a file of repeating reminders.">
        <Input type="time" label="Daily record and reviews" value={v.settings.remindAt} onChange={(x) => x && setSettings({ remindAt: x })} />
        <ul class="plain"><li>The daily record, every day</li><li>The weekly review, on the last day of the week</li><li>The monthly review, on the 1st</li><li>Each dose time in the child's profile</li><li>Each rating scale, when it can next be repeated</li></ul>
        <p class="hint">Medicine names will be visible in your calendar. If you change a time later, delete the old reminders and add the file again.</p>
        <FileButton label="Create reminders" ready="Open in the calendar" stale={v} name="steady-reminders.ics" type="text/calendar" make={async () => remindersIcs(v)} />
      </Group>
    </Page>
  )
}

export const About = () => (
  <Page title="About Steady" parent="settings">
    <Group title="What it is for"><p>Steady helps a family record a child's day, notice changes early and prepare clinic visits. It does not diagnose, and it does not replace a clinician. If you are worried, contact your care team even when the app flags nothing.</p></Group>
    <Group title="In an emergency"><p>Call your local emergency number: 112 works on mobile phones in many countries, 911 in the US and Canada, 999 in the UK. Call for trouble breathing, a seizure of 5 minutes or more, a serious injury, possible poisoning, or a missing child.</p></Group>
    <Group title="Privacy"><p>Records stay on this phone. The app has no account, no tracking and no server, and it is blocked from sending data anywhere. Files leave only when you share them. Anyone who can unlock this phone can open the app, so use a screen lock.</p><p>Clearing the browser's data, or deleting the app, deletes the records. Back up regularly.</p></Group>
    <Group title="Sources"><p>Growth percentiles use the WHO Child Growth Standards (0 to 5 years) and the WHO Reference 2007 (5 to 19 years). A shift of 0.67 z-scores or more within 6 months is flagged as crossing percentiles.</p></Group>
  </Page>
)

export function Welcome() {
  return <main class="welcome"><div><h1>Steady</h1><p>A daily record for children with autism, kept on your phone and ready for the clinic.</p></div>
    <div class="body"><InstallCard />
      <ul class="plain"><li>Record a day in a few minutes, across nine areas</li><li>See which signs need a call to the care team</li><li>Take a clear PDF to every appointment</li></ul>
      <button class="primary wide" onClick={() => go('child/new')}>Add your child</button><button class="soft wide" onClick={loadSample}>Explore with sample data</button><button class="link" onClick={() => go('backup')}>Restore a backup</button>
      <p class="hint">Steady supports your care team's work. It does not diagnose or replace medical advice.</p></div></main>
}
