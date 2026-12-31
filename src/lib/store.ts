import { signal } from '@preact/signals'
import { openDB, type IDBPDatabase, type IDBPObjectStore } from 'idb'
import { defaultSettings, uid, type Child, type DayLog, type Ev, type MonthReview, type ScaleEntry, type Settings, type View, type WeekReview } from './model'

export interface Tables { children: Child; days: DayLog; events: Ev; weeks: WeekReview; months: MonthReview; scales: ScaleEntry; settings: Settings }
export type TableName = keyof Tables
export const TABLES: TableName[] = ['children', 'days', 'events', 'weeks', 'months', 'scales', 'settings']
/** The hosted preview keeps everything in memory, so nobody mistakes it for real storage. */
export const PREVIEW = import.meta.env.VITE_PREVIEW === '1'

type Mem = { [K in TableName]: Map<string, Tables[K]> }
const empty = () => Object.fromEntries(TABLES.map((t) => [t, new Map()])) as unknown as Mem
let mem = empty()
let db: IDBPDatabase | undefined
let views = new Map<string, View>()

/** Bumped on every change; reading it subscribes a component. */
export const version = signal(0)
export const toast = signal<{ text: string; undo?: () => void; bad?: boolean } | null>(null)
let toastTimer: ReturnType<typeof setTimeout>
export function notify(text: string, opts: { undo?: () => void; bad?: boolean } = {}) {
  toast.value = { text, ...opts }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = null), opts.bad || opts.undo ? 7000 : 3000)
}
const changed = () => { views = new Map(); version.value++ }
const failed = (e: unknown) => {
  console.error(e)
  notify('Not saved. Check that your phone has free storage, then try again.', { bad: true })
}

export async function openStore() {
  mem = empty()
  if (!PREVIEW) {
    db = await openDB('steady', 1, {
      upgrade(d) { for (const t of TABLES) d.createObjectStore(t, { keyPath: 'id' }) },
      blocking() { db?.close(); location.reload() },
    })
    for (const t of TABLES) for (const row of await db.getAll(t)) (mem[t] as Map<string, unknown>).set(row.id, row)
  }
  changed()
}

/** Commits explicitly: auto-commit waits for the page, so closing the app right after a tap could lose the entry. */
function write(table: TableName, run: (s: IDBPObjectStore<unknown, TableName[], TableName, 'readwrite'>) => unknown) {
  if (!db) return
  try {
    const tx = db.transaction([table], 'readwrite')
    run(tx.objectStore(table) as never)
    tx.commit()
    return tx.done.catch(failed)
  } catch (e) { failed(e) }
}
export function put<K extends TableName>(table: K, row: Tables[K]) {
  mem[table].set(row.id, row)
  changed()
  return write(table, (s) => s.put(row))
}
export function del(table: TableName, id: string) {
  mem[table].delete(id)
  changed()
  return write(table, (s) => s.delete(id))
}

export const settings = (): Settings => (version.value, { ...defaultSettings, ...mem.settings.get('settings') })
export const setSettings = (patch: Partial<Settings>) => put('settings', { ...settings(), ...patch })
export const children = () => (version.value, [...mem.children.values()])
export const activeChild = () => {
  const all = children()
  return all.find((c) => c.id === settings().activeChild) ?? all[0]
}

export function view(childId = activeChild()?.id): View | undefined {
  version.value
  if (!childId) return
  const child = mem.children.get(childId)
  if (!child) return
  let v = views.get(childId)
  if (!v) {
    const mine = <T extends { childId: string }>(m: Map<string, T>) => [...m.values()].filter((r) => r.childId === childId)
    v = {
      child, settings: settings(),
      days: new Map(mine(mem.days).map((d) => [d.date, d])),
      events: mine(mem.events).sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1)),
      weeks: new Map(mine(mem.weeks).map((w) => [w.week, w])),
      months: new Map(mine(mem.months).map((m) => [m.month, m])),
      scales: mine(mem.scales).sort((a, b) => (a.date < b.date ? -1 : 1)),
    }
    views.set(childId, v)
  }
  return v
}

export function patchDay(childId: string, date: string, patch: Partial<DayLog>) {
  const id = `${childId}|${date}`
  put('days', { ...(mem.days.get(id) ?? { id, childId, date }), ...patch })
}
export function patchWeek(childId: string, week: string, patch: Partial<WeekReview>) {
  const id = `${childId}|${week}`
  put('weeks', { ...(mem.weeks.get(id) ?? { id, childId, week, ratings: {}, notes: {}, goals: {} }), ...patch })
}
export function patchMonth(childId: string, month: string, patch: Partial<MonthReview>) {
  const id = `${childId}|${month}`
  put('months', { ...(mem.months.get(id) ?? { id, childId, month, conditions: {}, physical: {} }), ...patch })
}

export type Dump = { [K in TableName]: Tables[K][] }
export const dump = (): Dump => Object.fromEntries(TABLES.map((t) => [t, [...mem[t].values()]])) as unknown as Dump

/** Writes many rows in one transaction: either all of them are stored or none are. */
export async function writeAll(data: Partial<Dump>, replace: boolean) {
  if (db) {
    const tx = db.transaction(TABLES, 'readwrite')
    for (const t of TABLES) {
      if (replace) tx.objectStore(t).clear()
      for (const row of data[t] ?? []) tx.objectStore(t).put(row)
    }
    await tx.done
  }
  if (replace) mem = empty()
  for (const t of TABLES) for (const row of data[t] ?? []) (mem[t] as Map<string, unknown>).set(row.id, row)
  changed()
}
export async function deleteChild(childId: string) {
  const d = dump()
  const keep = <T extends { childId: string }>(rows: T[]) => rows.filter((r) => r.childId !== childId)
  const s = settings()
  await writeAll({
    children: d.children.filter((c) => c.id !== childId),
    days: keep(d.days), events: keep(d.events), weeks: keep(d.weeks), months: keep(d.months), scales: keep(d.scales),
    settings: [{ ...s, activeChild: undefined, timer: s.timer?.childId === childId ? undefined : s.timer }],
  }, true)
}
export const wipe = () => writeAll({}, true)
export const newChild = (): Child => ({ id: uid(), name: '', dob: '', sex: 'boy', toiletTrained: false, foods: [], meds: [], goals: [] })
