import { TABLES, type Dump } from './store'

const APP = 'steady-backup', ITER = 310_000
const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s) }
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function keyFrom(pass: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** Serialises everything; AES-256-GCM with a PBKDF2 key when a password is given. */
export async function pack(data: Dump, pass?: string): Promise<string> {
  const head = { app: APP, version: 1, created: new Date().toISOString() }
  if (!pass) return JSON.stringify({ ...head, data })
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(pass, salt, ITER), new TextEncoder().encode(JSON.stringify(data)))
  return JSON.stringify({ ...head, iterations: ITER, salt: b64(salt), iv: b64(iv), box: b64(new Uint8Array(box)) })
}

export class NeedsPassword extends Error {}
export async function unpack(text: string, pass?: string): Promise<Dump> {
  let f: any
  try { f = JSON.parse(text) } catch { throw new Error('This is not a Steady backup file.') }
  if (f?.app !== APP) throw new Error('This is not a Steady backup file.')
  if (f.version !== 1) throw new Error('This backup was made by a newer version of the app. Update the app first.')
  let data = f.data
  if (f.box) {
    if (!pass) throw new NeedsPassword('This backup is protected by a password.')
    try {
      const key = await keyFrom(pass, unb64(f.salt), f.iterations)
      data = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, key, unb64(f.box))))
    } catch { throw new Error('Wrong password, or the file is damaged.') }
  }
  if (!data || TABLES.some((t) => !Array.isArray(data[t]) || data[t].some((r: any) => typeof r?.id !== 'string')))
    throw new Error('This backup file is damaged.')
  return data
}
