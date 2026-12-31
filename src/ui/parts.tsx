import { signal } from '@preact/signals'
import type { ComponentChildren } from 'preact'
import { useEffect, useId, useRef, useState } from 'preact/hooks'
import { AlertTriangle, ChevronLeft, Eye, Minus, Plus } from 'lucide-preact'
import type { Alert } from '../lib/alerts'
import { deliver } from '../lib/deliver'
import { notify, toast } from '../lib/store'
import { back } from './router'

export function Page({ title, sub, parent, children }: { title: string; sub?: string; parent?: string; children: ComponentChildren }) {
  return (
    <main class="page">
      <header class="bar">
        {parent !== undefined && <button class="icon" aria-label="Back" onClick={() => back(parent)}><ChevronLeft /></button>}
        <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      </header>
      <div class="body">{children}</div>
    </main>
  )
}
export const Group = ({ title, hint, children }: { title?: string; hint?: string; children: ComponentChildren }) => (
  <section class="group">{title && <h2>{title}</h2>}{hint && <p class="hint">{hint}</p>}{children}</section>
)
export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ComponentChildren }) {
  const id = useId()
  return <div class="field"><label for={id}>{label}</label>{children(id)}{hint && <p class="hint">{hint}</p>}</div>
}
type InputProps = { label: string; value?: string; onChange: (v: string | undefined) => void; type?: 'text' | 'date' | 'time' | 'password'; hint?: string; max?: string; min?: string; placeholder?: string; required?: boolean }
export const Input = ({ label, value, onChange, hint, type = 'text', ...rest }: InputProps) => (
  <Field label={label} hint={hint}>
    {(id) => <input id={id} type={type as 'text'} dir={type === 'text' ? 'auto' : undefined} value={value ?? ''} autocomplete="off" {...rest} onInput={(e) => onChange(e.currentTarget.value || undefined)} />}
  </Field>
)
export const TextArea = ({ label, value, onChange, hint, rows = 3 }: InputProps & { rows?: number }) => (
  <Field label={label} hint={hint}>
    {(id) => <textarea id={id} rows={rows} dir="auto" value={value ?? ''} onInput={(e) => onChange(e.currentTarget.value || undefined)} />}
  </Field>
)
/** A decimal field that accepts a comma and rejects values outside its limits instead of storing them. */
export function NumberInput({ label, value, onChange, min, max, unit, hint }: { label: string; value?: number; onChange: (v?: number) => void; min: number; max: number; unit?: string; hint?: string }) {
  const [raw, setRaw] = useState(value === undefined ? '' : String(value))
  const n = Number(raw.replace(',', '.')), bad = raw !== '' && !(n >= min && n <= max)
  return (
    <Field label={unit ? `${label} (${unit})` : label} hint={hint}>
      {(id) => <>
        <input id={id} inputMode="decimal" value={raw} aria-invalid={bad} autocomplete="off" onInput={(e) => {
          const t = e.currentTarget.value, x = Number(t.replace(',', '.'))
          setRaw(t)
          onChange(t !== '' && x >= min && x <= max ? x : undefined)
        }} />
        {bad && <p class="error" role="alert">Enter a number from {min} to {max}.</p>}
      </>}
    </Field>
  )
}
export function Stepper({ label, value, onChange, max = 99, unit }: { label: string; value?: number; onChange: (v: number) => void; max?: number; unit?: string }) {
  return (
    <div class="row stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button class="icon" aria-label={`Fewer: ${label}`} disabled={!value} onClick={() => onChange((value ?? 0) - 1)}><Minus /></button>
      <output aria-live="polite">{value ?? '-'}{unit && value !== undefined && <small> {unit}</small>}</output>
      <button class="icon" aria-label={`More: ${label}`} disabled={(value ?? 0) >= max} onClick={() => onChange((value ?? 0) + 1)}><Plus /></button>
      {value === undefined && <button class="link" onClick={() => onChange(0)}>Set 0</button>}
    </div>
  )
}
export const Toggle = ({ label, hint, value, onChange }: { label: string; hint?: string; value?: boolean; onChange: (v: boolean) => void }) => (
  <label class="row toggle"><span>{label}{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={!!value} onChange={(e) => onChange(e.currentTarget.checked)} /></label>
)
export function Choice<T extends string | number>({ label, options, value, onChange, grid }: { label: string; options: { v: T; t: string; s?: string }[]; value?: T; onChange: (v: T | undefined) => void; grid?: boolean }) {
  return (
    <fieldset class={grid ? 'choice grid' : 'choice'}>
      <legend>{label}</legend>
      <div>{options.map((o) => <button type="button" aria-pressed={value === o.v} onClick={() => onChange(value === o.v ? undefined : o.v)}>{o.t}{o.s && <small>{o.s}</small>}</button>)}</div>
    </fieldset>
  )
}
export const Rate10 = ({ label, value, onChange }: { label: string; value?: number; onChange: (v?: number) => void }) => (
  <Choice label={label} value={value} onChange={onChange} grid options={Array.from({ length: 11 }, (_, i) => ({ v: i, t: String(i) }))} />
)
export function Chips({ label, options, value = [], onChange, add }: { label: string; options: string[]; value?: string[]; onChange: (v: string[]) => void; add?: (s: string) => void }) {
  const [text, setText] = useState('')
  const all = [...options, ...value.filter((v) => !options.includes(v))]
  const submit = () => {
    const t = text.trim()
    if (!t) return
    const hit = all.find((o) => o.toLowerCase() === t.toLowerCase()) ?? t
    if (hit === t) add?.(t)
    if (!value.includes(hit)) onChange([...value, hit])
    setText('')
  }
  return (
    <fieldset class="chips">
      <legend>{label}</legend>
      {all.length > 0 && <div>{all.map((o) => <button type="button" dir="auto" aria-pressed={value.includes(o)} onClick={() => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o])}>{o}</button>)}</div>}
      {add && <form onSubmit={(e) => { e.preventDefault(); submit() }}><input aria-label={`Add to: ${label}`} dir="auto" placeholder="Add another" value={text} onInput={(e) => setText(e.currentTarget.value)} /><button class="soft" disabled={!text.trim()}>Add</button></form>}
    </fieldset>
  )
}

export const AlertList = ({ items, onPick }: { items: Alert[]; onPick?: (a: Alert) => void }) => (
  <ul class="alerts">
    {items.map((a) => (
      <li class={a.level} key={a.id}>
        {a.level === 'act' ? <AlertTriangle aria-hidden /> : <Eye aria-hidden />}
        <div>
          <b>{a.level === 'act' ? 'Contact the care team' : 'Keep an eye on this'}</b>
          <h3>{a.title}</h3><p dir="auto">{a.detail}</p><p>{a.step}</p>
          {onPick && a.domain && <button class="link" onClick={() => onPick(a)}>Open the record</button>}
        </div>
      </li>
    ))}
  </ul>
)

/** One line per sign on the home screen; urgent ones open by themselves. */
export const AlertBrief = ({ items, onPick }: { items: Alert[]; onPick: (a: Alert) => void }) => (
  <ul class="alerts brief">
    {items.map((a) => (
      <li class={a.level} key={a.id}><details open={a.level === 'act'}>
        <summary>{a.level === 'act' ? <AlertTriangle aria-label="Contact the care team" /> : <Eye aria-label="Keep an eye on this" />}{a.title}</summary>
        <div>{a.level === 'act' && <b>Contact the care team</b>}<p dir="auto">{a.detail}</p><p>{a.step}</p>{a.domain && <button class="link" onClick={() => onPick(a)}>Open the record</button>}</div>
      </details></li>
    ))}
  </ul>
)

interface Ask { title: string; text: string; yes: string; danger?: boolean; done: (ok: boolean) => void }
const ask = signal<Ask | null>(null)
export const confirmDialog = (o: Omit<Ask, 'done'>) => new Promise<boolean>((done) => (ask.value = { ...o, done }))
export function Overlays() {
  const ref = useRef<HTMLDialogElement>(null), a = ask.value, t = toast.value
  useEffect(() => { a ? ref.current?.showModal() : ref.current?.close() }, [a])
  const end = (ok: boolean) => { a?.done(ok); ask.value = null }
  return <>
    <dialog ref={ref} aria-labelledby="ask-title" onCancel={(e) => { e.preventDefault(); end(false) }}>
      {a && <><h2 id="ask-title">{a.title}</h2><p>{a.text}</p><div class="actions"><button class="soft" onClick={() => end(false)}>Cancel</button><button class={a.danger ? 'danger' : 'primary'} onClick={() => end(true)}>{a.yes}</button></div></>}
    </dialog>
    <div class="toasts" role="status">{t && <div class={t.bad ? 'toast bad' : 'toast'}><span>{t.text}</span>{t.undo && <button onClick={() => { t.undo!(); toast.value = null }}>Undo</button>}</div>}</div>
  </>
}

/** Builds a file first and shares it on a second tap: phones only open the share sheet straight from a tap. */
export function FileButton({ label, make, name, type, ready = 'Share or save the file', disabled, onDone, stale }: { label: string; make: () => Promise<BlobPart>; name: string; type: string; ready?: string; disabled?: boolean; onDone?: () => void; stale?: unknown }) {
  const [file, setFile] = useState<BlobPart>(), [busy, setBusy] = useState(false)
  useEffect(() => setFile(undefined), [stale])
  if (file) return <button class="accent wide" onClick={async () => { if (await deliver(file, name, type)) onDone?.() }}>{ready}</button>
  return <button class="primary wide" disabled={busy || disabled} onClick={async () => {
    setBusy(true)
    try { setFile(await make()) } catch (e) { console.error(e); notify('The file could not be created. Try again.', { bad: true }) } finally { setBusy(false) }
  }}>{busy ? 'Preparing...' : label}</button>
}
export const Empty = ({ title, text, children }: { title: string; text: string; children?: ComponentChildren }) => <div class="empty"><h2>{title}</h2><p>{text}</p>{children}</div>
