import { clear, createStore, get, keys, set, setMany, del } from 'idb-keyval'
import type { Doc } from '../types'
import { sources } from './pdf'
import { addSource } from './importer'
import { chain, registerFace, type Face } from './faces'

const db = createStore('1tappdf', 'desk')
export type Session = { name: string; savedAt: number; pages: number; doc: Doc; src: { id: string; name: string }[] }

const usedBy = (doc: Doc) => [...new Set(doc.pages.flatMap((p) => p.src ?? []))]

export async function saveSession(name: string, doc: Doc) {
  const have = new Set(await keys<string>(db)), ids = usedBy(doc)
  await setMany(ids.filter((id) => !have.has(`file:${id}`)).map((id) => [`file:${id}`, sources.get(id)!.bytes]), db)
  const inUse = new Set(Object.values(doc.objects).flat().flatMap((o) => (o.type === 'text' ? chain(o.face) : [])))
  await setMany([...inUse].filter((f) => !have.has(`font:${f.id}`)).map(({ id, name, bold, italic, data, local }) => [`font:${id}`, { name, bold, italic, data, local }]), db)
  await set('session', {
    name, savedAt: Date.now(), pages: doc.pages.length, doc, src: ids.map((id) => ({ id, name: sources.get(id)!.name })),
  } satisfies Session, db)
  // Files from an earlier document are no longer needed.
  for (const k of have) if (k.startsWith('file:') && !sources.has(k.slice(5))) await del(k, db)
  const keep = new Set([...inUse].map((f) => `font:${f.id}`))
  for (const k of have) if (k.startsWith('font:') && !keep.has(k)) await del(k, db)
}
export const peekSession = () => get<Session>('session', db).catch(() => undefined)
export async function restoreSession() {
  const s = await peekSession()
  if (!s) return null
  for (const { id, name } of s.src) {
    const bytes = await get<Uint8Array>(`file:${id}`, db)
    if (!bytes) throw new Error('The saved copy of this document is incomplete.')
    if (!sources.has(id)) await addSource(name, bytes, id)
  }
  for (const k of await keys<string>(db)) {
    const f = k.startsWith('font:') && (await get<Face>(k, db))
    if (f) await registerFace(f)
  }
  return s
}
export const clearSession = () => clear(db)
