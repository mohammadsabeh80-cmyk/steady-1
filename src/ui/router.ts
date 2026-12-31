import { signal } from '@preact/signals'
const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
export const route = signal(read())
let depth = 0
addEventListener('hashchange', () => { route.value = read(); scrollTo(0, 0) })
export const go = (path: string) => { depth++; location.hash = `/${path}` }
/** Steps back inside the app; falls back to a parent screen when opened directly. */
export const back = (parent: string) => {
  if (depth > 0) { depth--; history.back() } else location.replace(`#/${parent}`)
}
