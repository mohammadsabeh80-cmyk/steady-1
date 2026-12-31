/** Dates are local calendar strings (YYYY-MM-DD); times are local HH:MM. */
const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d ?? 1, 12)
}
export const today = () => iso(new Date())
export const nowTime = () => hhmm(new Date())
export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
export const addDays = (s: string, n: number) => {
  const d = parse(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}
export const diffDays = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5)
/** Every date from a to b, inclusive. */
export const range = (a: string, b: string) => {
  const out: string[] = []
  for (let d = a; d <= b; d = addDays(d, 1)) out.push(d)
  return out
}
export const startOfWeek = (s: string, weekStart: number) => addDays(s, -((parse(s).getDay() - weekStart + 7) % 7))
export const monthOf = (s: string) => s.slice(0, 7)
export const addMonths = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number)
  return iso(new Date(y, m - 1 + n, 1, 12)).slice(0, 7)
}
export const addMonthsToDate = (s: string, n: number) => {
  const d = parse(s)
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate()
  return iso(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last), 12))
}
export const monthEnd = (month: string) => addDays(`${addMonths(month, 1)}-01`, -1)
export const ageMonths = (dob: string, on: string) => diffDays(dob, on) / 30.4375
export const ageText = (dob: string, on: string) => {
  const m = Math.max(0, Math.floor(ageMonths(dob, on)))
  const y = Math.floor(m / 12)
  return y ? `${y} y ${m % 12} mo` : `${m} mo`
}
export const fmt = (s: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  parse(s).toLocaleDateString('en-GB', o)
export const fmtLong = (s: string) => fmt(s, { weekday: 'long', day: 'numeric', month: 'long' })
export const fmtFull = (s: string) => fmt(s, { day: 'numeric', month: 'short', year: 'numeric' })
export const fmtMonth = (m: string) => fmt(`${m}-01`, { month: 'long', year: 'numeric' })
/** Minutes from one clock time to a later one, wrapping past midnight. */
export const span = (from?: string, to?: string) => {
  if (!from || !to) return undefined
  const [a, b] = [from, to].map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)))
  return (b - a + 1440) % 1440
}
export const dur = (min: number) => {
  const m = Math.round(min)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}
