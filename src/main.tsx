import { render } from 'preact'
import { useEffect } from 'preact/hooks'
import { signal } from '@preact/signals'
import { CalendarCheck, ChartColumn, FileText, Settings as Gear, Sun } from 'lucide-preact'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import './styles.css'
import { DOMAINS, SCALES, type DomainId, type EvKind, type ScaleType } from './lib/model'
import { openStore, PREVIEW, version, view } from './lib/store'
import { Overlays } from './ui/parts'
import { go, route } from './ui/router'
import { EventForm, Log } from './screens/log'
import { Month, Reviews, Scale, Week } from './screens/reviews'
import { ReportScreen } from './screens/report'
import { About, Backup, ChildForm, loadSample, Reminders, Settings, Welcome } from './screens/settings'
import { Today } from './screens/today'
import { Trends } from './screens/trends'

const update = signal<(() => void) | null>(null), clock = signal(0)
const isDate = (s?: string) => !!s && /^\d{4}-\d\d-\d\d$/.test(s)
const TABS = [['today', 'Today', Sun], ['reviews', 'Reviews', CalendarCheck], ['trends', 'Trends', ChartColumn], ['report', 'Report', FileText], ['settings', 'Settings', Gear]] as const

function screen() {
  const [name, a, b, c] = route.value, v = view()
  if (name === 'child') return [<ChildForm key={a} id={a} />]
  if (name === 'backup') return [<Backup />]
  if (name === 'about') return [<About />]
  if (!v) return [<Welcome />]
  const key = v.child.id
  if (name === 'log' && DOMAINS.some((d) => d.id === a) && isDate(b)) return [<Log key={key + a + b} v={v} id={a as DomainId} date={b} />]
  if (name === 'event' && ['meltdown', 'harm', 'safety'].includes(a) && isDate(b) && c) return [<EventForm key={c} v={v} kind={a as EvKind} date={b} id={c} />]
  if (name === 'week' && isDate(a)) return [<Week key={key + a} v={v} week={a} />]
  if (name === 'month' && /^\d{4}-\d\d$/.test(a ?? '')) return [<Month key={key + a} v={v} month={a} />]
  if (name === 'scale' && SCALES.some((s) => s.id === a)) return [<Scale key={key + a} v={v} type={a as ScaleType} />]
  if (name === 'reminders') return [<Reminders v={v} />]
  if (name === 'reviews') return [<Reviews v={v} />, 'reviews']
  if (name === 'trends') return [<Trends key={key} v={v} />, 'trends']
  if (name === 'report') return [<ReportScreen key={key} v={v} />, 'report']
  if (name === 'settings') return [<Settings v={v} />, 'settings']
  return [<Today key={key} v={v} />, 'today']
}
function App() {
  version.value; clock.value
  const [body, tab] = screen(), v = view()
  useEffect(() => { document.title = v && !v.child.sample ? `${v.child.name} - Steady` : 'Steady' }, [v?.child.name])
  return <>
    {(PREVIEW || v?.child.sample) && <p class="ribbon">{PREVIEW ? 'Preview with invented sample data. Nothing you enter is kept.' : 'You are viewing invented sample data.'}</p>}
    {update.value && <p class="ribbon">A new version is ready.<button onClick={update.value}>Update now</button></p>}
    {body}
    {tab && <nav aria-label="Main">{TABS.map(([id, label, Icon]) => <a href={`#/${id}`} aria-current={tab === id ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(id) }}><Icon aria-hidden /><span>{label}</span></a>)}</nav>}
    <Overlays />
  </>
}

const root = document.getElementById('app')!
openStore().then(async () => {
  if (PREVIEW) await loadSample()
  root.textContent = ''
  render(<App />, root)
  // An app left open overnight must move on to the new day.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) clock.value++ })
  setInterval(() => clock.value++, 60_000)
  if (!PREVIEW && 'serviceWorker' in navigator) {
    const { registerSW } = await import('virtual:pwa-register')
    const go = registerSW({ onNeedRefresh: () => (update.value = () => go(true)) })
  }
}).catch((e) => {
  console.error(e)
  root.innerHTML = '<div class="empty"><h2>Steady cannot open its storage</h2><p>Private browsing or blocked site data prevents the app from keeping records. Open it in a normal window, or install it on the phone.</p></div>'
})
