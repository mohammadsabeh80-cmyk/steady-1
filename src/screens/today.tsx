import { signal } from '@preact/signals'
import { useEffect, useState } from 'preact/hooks'
import { Activity, Check, ChevronLeft, ChevronRight, Droplets, Ear, HandHeart, MessageCircle, Moon, Pill, ShieldAlert, Timer, Utensils } from 'lucide-preact'
import { addDays, ageText, dur, fmt, fmtLong, hhmm, iso, range, startOfWeek, today } from '../lib/dates'
import { currentAlerts } from '../lib/alerts'
import { DOMAINS, type DomainId, type EvKind, type View } from '../lib/model'
import { completeness, doseKeys, eventsOn, isLogged, latency, sleepMinutes, trackedDomains } from '../lib/stats'
import { children, patchDay, put, setSettings, settings, notify } from '../lib/store'
import { AlertBrief, TextArea } from '../ui/parts'
import { InstallCard, BackupCard } from './settings'
import { go } from '../ui/router'
import { uid } from '../lib/model'

/** null follows the calendar, so an app left open overnight moves to the new day. */
const picked = signal<string | null>(null)
export const selectedDate = () => picked.value ?? today()
export const selectDate = (d: string) => (picked.value = d === today() ? null : d)

const ICONS = { sleep: Moon, food: Utensils, toilet: Droplets, meltdown: Activity, harm: HandHeart, comm: MessageCircle, sensory: Ear, meds: Pill, safety: ShieldAlert }
const EVENTS: DomainId[] = ['meltdown', 'harm', 'safety']
const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 's'}`

export function domainSummary(v: View, date: string, d: DomainId): string {
  const day = v.days.get(date)
  if (!isLogged(v, date, d)) return ''
  switch (d) {
    case 'sleep': {
      const m = sleepMinutes(day), l = latency(day)
      return [m !== undefined && `Slept ${dur(m)}`, l !== undefined && `${dur(l)} to fall asleep`, day!.sleep!.wakings !== undefined && plural(day!.sleep!.wakings, 'waking')].filter(Boolean).join(', ') || 'Recorded'
    }
    case 'food': {
      const f = day!.food!, n = Object.keys(f.meals ?? {}).length
      return [n && plural(n, 'meal'), f.accepted?.length && plural(f.accepted.length, 'food'), f.fluids !== undefined && `${plural(f.fluids, 'cup')} of fluid`].filter(Boolean).join(', ') || 'Recorded'
    }
    case 'toilet': return day!.toilet!.count === undefined ? 'Recorded' : day!.toilet!.count ? `${plural(day!.toilet!.count, 'time')}${day!.toilet!.bristol ? `, type ${day!.toilet!.bristol}` : ''}` : 'None today'
    case 'comm': return [day!.comm!.initiations !== undefined && plural(day!.comm!.initiations, 'initiation'), day!.comm!.requests !== undefined && plural(day!.comm!.requests, 'request')].filter(Boolean).join(', ') || 'Recorded'
    case 'sensory': return day!.sensory!.triggers?.join(', ') || (day!.sensory!.none ? 'No strong reactions' : 'Recorded')
    case 'meds': {
      const k = doseKeys(v), dd = day!.meds!.doses ?? {}
      const given = Object.values(dd).filter((x) => x === 'given').length
      return k.length ? `${k.filter((x) => dd[x.key] === 'given').length} of ${k.length} doses given` : plural(given, 'dose') + ' given'
    }
    default: {
      const n = eventsOn(v, date, d as EvKind).length
      return n ? `${n} recorded` : 'None today'
    }
  }
}

function RunningTimer({ v }: { v: View }) {
  const t = settings().timer, [, tick] = useState(0)
  useEffect(() => { if (!t) return; const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i) }, [t?.start])
  if (t?.childId !== v.child.id) return (
    <button class="accent wide" onClick={() => { setSettings({ timer: { childId: v.child.id, start: Date.now() } }); navigator.vibrate?.(30) }}><Timer aria-hidden />Start meltdown timer</button>
  )
  const sec = Math.max(0, Math.floor((Date.now() - t.start) / 1000)), start = new Date(t.start)
  return (
    <div class="timer">
      <p><strong role="timer">{Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}</strong> since {hhmm(start)}</p>
      <button class="accent" onClick={() => {
        const id = uid(), date = iso(start)
        put('events', { id, childId: v.child.id, kind: 'meltdown', date, time: hhmm(start), minutes: Math.max(1, Math.round((Date.now() - t.start) / 60000)) })
        setSettings({ timer: undefined })
        go(`event/meltdown/${date}/${id}`)
      }}>It is over</button>
      <button class="ghost" onClick={() => setSettings({ timer: undefined })}>Cancel timer</button>
    </div>
  )
}

export function Today({ v }: { v: View }) {
  const date = selectedDate(), now = today(), all = children()
  const week = startOfWeek(date, v.settings.weekStart), alerts = currentAlerts(v, date), [more, setMore] = useState(false)
  const c = completeness(v, date), tracked = trackedDomains(v)
  const none = (d: DomainId) => {
    const patch = { meltdown: { noMeltdown: true }, harm: { noHarm: true }, safety: { noSafety: true }, sensory: { sensory: { none: true } }, toilet: { toilet: { count: 0 } } }[d as 'harm']
    if (patch) { patchDay(v.child.id, date, patch); notify(`${DOMAINS.find((x) => x.id === d)!.name}: none recorded`, { undo: () => patchDay(v.child.id, date, Object.fromEntries(Object.keys(patch).map((k) => [k, undefined]))) }) }
  }
  return (
    <main>
      <header class="hero">
        <div class="who">
          {all.length > 1
            ? <select aria-label="Child" value={v.child.id} onChange={(e) => setSettings({ activeChild: e.currentTarget.value })}>{all.map((x) => <option value={x.id}>{x.name}</option>)}</select>
            : <h1 dir="auto">{v.child.name}</h1>}
          <span>{ageText(v.child.dob, now)}</span>
        </div>
        <div class="week">
          <button class="icon" aria-label="Previous week" onClick={() => selectDate(addDays(date, -7))}><ChevronLeft /></button>
          {range(week, addDays(week, 6)).map((d) => {
            const k = completeness(v, d), p = k.done / k.total
            return <button class="day" disabled={d > now} aria-current={d === date ? 'date' : undefined} aria-label={`${fmtLong(d)}, ${k.done} of ${k.total} recorded`} onClick={() => selectDate(d)}>
              <small>{fmt(d, { weekday: 'narrow' })}</small><span style={{ '--p': `${p * 100}%` }}><i>{p === 1 ? <Check size={18} /> : +d.slice(8)}</i></span>
            </button>
          })}
          <button class="icon" aria-label="Next week" disabled={addDays(week, 7) > now} onClick={() => selectDate(addDays(date, 7) > now ? now : addDays(date, 7))}><ChevronRight /></button>
        </div>
        <p class="count"><strong>{date === now ? 'Today' : fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })}</strong><span>{c.done} of {c.total} recorded</span></p>
        <RunningTimer v={v} />
      </header>
      <div class="body">
        <InstallCard /><BackupCard v={v} />
        {alerts.length > 0 && <section class="group"><h2>Needs attention</h2>
          <AlertBrief items={more ? alerts : alerts.slice(0, 3)} onPick={(a) => go(`log/${a.domain}/${date}`)} />
          {alerts.length > 3 && <button class="link" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show ${alerts.length - 3} more`}</button>}
        </section>}
        <section class="group"><h2>Daily record</h2>
          <ul class="domains">{DOMAINS.map((d) => {
            const Icon = ICONS[d.id], done = isLogged(v, date, d.id), sum = domainSummary(v, date, d.id), quick = !done && [...EVENTS, 'sensory', 'toilet'].includes(d.id)
            return <li class={done ? 'done' : ''}>
              <button class="open" onClick={() => go(`log/${d.id}/${date}`)}><span class="badge">{done ? <Check aria-hidden /> : <Icon aria-hidden />}</span><span><b>{d.name}</b><small>{sum || (tracked.includes(d.id) ? d.hint : 'Add medicines in Settings to track them')}</small></span></button>
              {quick && <button class="soft" aria-label={`None: ${d.name}`} onClick={() => none(d.id)}>None</button>}
            </li>
          })}</ul>
        </section>
        <TextArea key={date} label="Anything else about the day" value={v.days.get(date)?.note} onChange={(note) => patchDay(v.child.id, date, { note })} />
      </div>
    </main>
  )
}
