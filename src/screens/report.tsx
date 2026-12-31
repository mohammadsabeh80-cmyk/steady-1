import { useMemo, useState } from 'preact/hooks'
import { addDays, fmt, fmtFull, today } from '../lib/dates'
import type { View } from '../lib/model'
import { buildReport, signArea, signName } from '../lib/report'
import { Choice, Empty, FileButton, Group, Page, TextArea } from '../ui/parts'
import { CompareTable } from './trends'

let questions = ''
export function ReportScreen({ v }: { v: View }) {
  const [days, setDays] = useState(30), [q, setQ] = useState(questions), to = today(), from = addDays(to, 1 - days)
  const r = useMemo(() => buildReport(v, from, to), [v, from, to])
  return (
    <Page title="Clinic report" sub={`${fmtFull(from)} to ${fmtFull(to)}`}>
      <Choice label="Period" value={days} onChange={(x) => x && setDays(x)} options={[{ v: 7, t: '7 days' }, { v: 30, t: '30 days' }, { v: 90, t: '90 days' }]} />
      {!r.now.daysLogged ? <Empty title="Nothing to report yet" text="There are no daily records in this period." /> : <>
        <TextArea label="Questions for this visit" hint="Printed at the top of the report." value={q} onChange={(x) => setQ((questions = x ?? ''))} />
        <FileButton label="Create PDF" ready="Share or save the PDF" stale={`${days}|${q}|${v.child.id}`} name={`follow-up-${from}-to-${to}.pdf`} type="application/pdf"
          make={async () => (await (await import('../lib/pdf')).reportPdf(r, q)) as BlobPart} />
        <Group title="Signs that need attention">{r.signs.length ? <ul class="signs">{r.signs.map((s) => <li class={s.alert.level}><span><b>{signName(s)}</b><small>{signArea(s)}, last on {fmt(s.days.at(-1)!)}</small></span><strong>{s.days.length}<small> {s.days.length === 1 ? 'day' : 'days'}</small></strong></li>)}</ul> : <p class="hint">None recorded in this period.</p>}</Group>
        <Group title="Main measures" hint={`Recorded on ${r.now.daysLogged} of ${r.now.days} days. Improved and Worse are measured against the baseline, or the period before if there is none.`}><CompareTable rows={r.rows} head={['Now', 'Before', 'Baseline']} /></Group>
        <p class="hint">The PDF adds the ABC record, incidents, medicines, therapy goals, reviews, growth, rating scales and your notes.</p>
      </>}
    </Page>
  )
}
