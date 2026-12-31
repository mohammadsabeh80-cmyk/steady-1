import data from '../data/growth.json'
import type { Sex } from './model'

export type Measure = 'weight' | 'height' | 'bmi'
type LMS = [number, number, number]
const tables = data as unknown as Record<Measure, Record<Sex, LMS[]>>

export const bmiOf = (kg: number, cm: number) => kg / (cm / 100) ** 2
export const maxAge = (m: Measure) => tables[m].boy.length - 1

const lms = (m: Measure, sex: Sex, age: number): LMS | undefined => {
  const t = tables[m][sex]
  if (age < 0 || age > t.length - 1) return
  const i = Math.floor(age), f = age - i
  if (!f) return t[i]
  return t[i].map((v, k) => v + f * (t[i + 1][k] - v)) as LMS
}
const at = ([l, m, s]: LMS, z: number) => (Math.abs(l) < 1e-7 ? m * Math.exp(s * z) : m * (1 + l * s * z) ** (1 / l))

/** WHO z-score, with WHO's linear adjustment beyond 3 SD for weight and BMI. */
export function zScore(measure: Measure, sex: Sex, age: number, value: number): number | undefined {
  const p = lms(measure, sex, age)
  if (!p || !(value > 0)) return
  const [l, m, s] = p
  const z = Math.abs(l) < 1e-7 ? Math.log(value / m) / s : ((value / m) ** l - 1) / (l * s)
  if (measure === 'height' || Math.abs(z) <= 3) return z
  return z > 0 ? 3 + (value - at(p, 3)) / (at(p, 3) - at(p, 2)) : -3 + (value - at(p, -3)) / (at(p, -2) - at(p, -3))
}
export function valueAt(measure: Measure, sex: Sex, age: number, z: number) {
  const p = lms(measure, sex, age)
  return p && at(p, z)
}
/** Standard normal CDF as a percentile (Zelen and Severo approximation). */
export function percentile(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const tail = 0.3989422804 * Math.exp((-z * z) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return 100 * (z > 0 ? 1 - tail : tail)
}
export const percentileText = (z: number) => {
  const p = percentile(z)
  if (p < 1) return 'below 1st'
  if (p > 99) return 'above 99th'
  const n = Math.round(p), s = n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
  return `${n}${s}`
}
/** The 3rd, 15th, 50th, 85th and 97th centile lines printed on WHO charts. */
export const CURVES = [{ p: 3, z: -1.881 }, { p: 15, z: -1.036 }, { p: 50, z: 0 }, { p: 85, z: 1.036 }, { p: 97, z: 1.881 }]
/** One major centile band; a shift this large is conventionally read as crossing centiles. */
export const BAND = 0.67
