import { addDays, addMonthsToDate, parse, startOfWeek, today } from './dates'
import { SCALES, type View } from './model'

const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n')
/** RFC 5545: lines are folded at 75 octets. */
export const fold = (line: string) => {
  const enc = new TextEncoder(), out: string[] = []
  let cur = '', size = 0
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (size + n > 74) { out.push(cur); cur = ' '; size = 1 }
    cur += ch; size += n
  }
  return [...out, cur].join('\r\n')
}

/** Recurring reminders for the phone's own calendar, which rings even when the app is closed. */
export function remindersIcs(v: View, from = today()): string {
  const { remindAt, weekStart } = v.settings, id = v.child.id
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '')
  const at = (d: string, t: string) => `${d.replaceAll('-', '')}T${t.replace(':', '')}00`
  const ev = (key: string, title: string, date: string, time: string, rule?: string) => [
    'BEGIN:VEVENT', `UID:${key}-${id}@steady`, `DTSTAMP:${stamp}`, `DTSTART:${at(date, time)}`, 'DURATION:PT10M',
    ...(rule ? [`RRULE:${rule}`] : []), `SUMMARY:${esc(title)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT',
  ]
  const lastDay = addDays(startOfWeek(from, weekStart), 6)
  const nextFirst = parse(from).getDate() === 1 ? from : `${addMonthsToDate(`${from.slice(0, 7)}-01`, 1)}`
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Steady//Reminders//EN', 'CALSCALE:GREGORIAN',
    ...ev('daily', "Steady: record today", from, remindAt, 'FREQ=DAILY'),
    ...ev('weekly', 'Steady: weekly review', lastDay, remindAt, 'FREQ=WEEKLY'),
    ...ev('monthly', 'Steady: monthly review, measure height and weight', nextFirst, remindAt, 'FREQ=MONTHLY'),
    ...v.child.meds.filter((m) => m.active && m.name.trim()).flatMap((m) => m.times.flatMap((t) => ev(`med-${m.id}-${t.replace(':', '')}`, `Medicine: ${m.name} ${m.dose}`.trim(), from, t, 'FREQ=DAILY'))),
    ...SCALES.flatMap((s) => {
      const last = v.scales.filter((x) => x.type === s.id).at(-1)
      const due = last && addMonthsToDate(last.date, s.from)
      return due && due >= from ? ev(`scale-${s.id}`, `Steady: ${s.name} can be repeated`, due, remindAt) : []
    }),
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}
