import { useEffect, useRef, useState } from 'preact/hooks'

export interface Pt { x: string; full: string; y: (number | undefined)[] }
interface Props { title: string; unit: string; data: Pt[]; series: string[]; kind?: 'bar' | 'line'; refLine?: { y: number; label: string }; digits?: number; empty?: string }

const niceMax = (m: number) => {
  if (m <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(m))
  return [1, 2, 2.5, 4, 5, 10].map((k) => k * p).find((k) => k >= m)!
}
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [w, set] = useState(320)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => set(Math.max(240, e.contentRect.width)))
    ro.observe(ref.current!)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

/** One axis, one or two series, a tap or keyboard readout, and the same numbers as a table. */
export function Chart({ title, unit, data, series, kind = 'line', refLine, digits = 1, empty }: Props) {
  const [ref, w] = useWidth(), [at, setAt] = useState<number>()
  const vals = data.flatMap((d) => d.y).filter((v): v is number => v !== undefined)
  const f = (v?: number) => (v === undefined ? 'No record' : `${v.toFixed(digits)}${unit}`)
  if (!vals.length) return <figure class="chart"><figcaption>{title}</figcaption><p class="hint">{empty ?? 'Nothing recorded in this period.'}</p></figure>
  const H = 168, L = 30, R = 8, T = 14, B = 24, max = niceMax(Math.max(...vals, refLine?.y ?? 0))
  const step = (w - L - R) / data.length, X = (i: number) => L + step * (i + 0.5), Y = (v: number) => T + (1 - v / max) * (H - T - B)
  const every = Math.ceil(46 / step), cur = at !== undefined ? data[at] : undefined
  const pick = (e: PointerEvent) => {
    const r = (e.currentTarget as Element).getBoundingClientRect()
    setAt(Math.min(data.length - 1, Math.max(0, Math.floor((e.clientX - r.left - L) / step))))
  }
  const path = (s: number) => data.map((d, i) => (d.y[s] === undefined ? '' : `${i && data[i - 1].y[s] !== undefined ? 'L' : 'M'}${X(i)} ${Y(d.y[s]!)}`)).join('')
  const latest = [...data].reverse().find((d) => d.y.some((v) => v !== undefined))!, show = cur ?? latest
  return (
    <figure class="chart">
      <figcaption>{title}</figcaption>
      <p class="readout" aria-live="polite"><span>{show.full}</span>{series.map((s, i) => <b>{series.length > 1 && <i class={`key s${i}`} />}{series.length > 1 && `${s}: `}{f(show.y[i])}</b>)}</p>
      <div ref={ref}>
        <svg width={w} height={H} role="img" tabIndex={0} aria-label={`${title}. Latest: ${f(latest.y[0])}. Use the arrow keys to read values.`}
          onPointerDown={pick} onPointerMove={pick} onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(undefined)} onBlur={() => setAt(undefined)}
          onKeyDown={(e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); setAt(Math.min(data.length - 1, Math.max(0, (at ?? data.length) + d))) } }}>
          {[0, max / 2, max].map((v) => <g><line class="grid" x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} /><text class="tick" x={L - 6} y={Y(v) + 4} text-anchor="end">{+v.toFixed(1)}</text></g>)}
          {cur && <rect class="band" x={L + step * at!} y={T} width={step} height={H - T - B} />}
          {kind === 'bar' ? data.map((d, i) => {
            const v = d.y[0]
            if (v === undefined) return <text class="tick" x={X(i)} y={Y(0) - 5} text-anchor="middle">-</text>
            const bw = Math.min(28, step - 4), y = Y(v), r = Math.min(4, Y(0) - y)
            return v > 0 && <path class="s0 fill" d={`M${X(i) - bw / 2} ${Y(0)}V${y + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${Y(0)}Z`} />
          }) : series.map((_, s) => <><path class={`s${s} line`} d={path(s)} />{data.map((d, i) => d.y[s] !== undefined && (data.length <= 14 || i === at) && <circle class={`s${s} dot`} cx={X(i)} cy={Y(d.y[s]!)} r={4} />)}</>)}
          {refLine && <line class="ref" x1={L} x2={w - R} y1={Y(refLine.y)} y2={Y(refLine.y)} />}
          {data.map((d, i) => (data.length - 1 - i) % every === 0 && <text class="tick" x={X(i)} y={H - 6} text-anchor="middle">{d.x}</text>)}
        </svg>
      </div>
      {refLine && <p class="reflabel">{refLine.label}</p>}
      <details><summary>Show as a table</summary><table><thead><tr><th>Period</th>{series.map((s) => <th>{s}</th>)}</tr></thead><tbody>{data.map((d) => <tr><td>{d.full}</td>{d.y.map((v) => <td>{f(v)}</td>)}</tr>)}</tbody></table></details>
    </figure>
  )
}
export const HBars = ({ title, rows, note }: { title: string; rows: { label: string; n: number }[]; note?: string }) => {
  const max = Math.max(1, ...rows.map((r) => r.n))
  return <figure class="chart"><figcaption>{title}</figcaption>{note && <p class="hint">{note}</p>}
    {rows.length ? <ul class="hbars">{rows.map((r) => <li><span dir="auto">{r.label}</span><div><i style={{ width: `${(r.n / max) * 100}%` }} /></div><b>{r.n}</b></li>)}</ul> : <p class="hint">Nothing recorded in this period.</p>}
  </figure>
}
