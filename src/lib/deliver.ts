import { notify, PREVIEW } from './store'

/** Hands a file to the phone: the share sheet where it accepts the type, otherwise a download. */
export async function deliver(data: BlobPart, name: string, type: string): Promise<boolean> {
  if (PREVIEW) { notify('Files are switched off in this preview. They work in the installed app.'); return false }
  const file = new File([data], name, { type })
  const touch = matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true } catch (e) { if ((e as Error).name === 'AbortError') return false }
  }
  const url = URL.createObjectURL(file), a = document.createElement('a')
  a.href = url; a.download = name
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}
