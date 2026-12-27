import { tr } from './i18n'
import { createStore, del, delMany, get, keys, set, setMany } from 'idb-keyval'
import type { Doc } from '../types'
import { chain, registerFace, type Face } from './faces'
import { addSource } from './importer'
import { displaySize, uid } from './geom'
import { renderPage, sources } from './pdf'

const db = createStore('1tappdf', 'desk')
/** A document kept in this browser. Its files and fonts are stored apart, because documents can share them. */
export type Saved = {
  id: string; name: string; savedAt: number; pages: number; size: number; thumb?: string
  doc: Doc; src: { id: string; name: string }[]; fonts: string[]
}

// One at a time, so tidying up never runs in the middle of a save.
let queue: Promise<unknown> = Promise.resolve()
const inTurn = <T,>(fn: () => Promise<T>): Promise<T> => {
  const p = queue.then(fn, fn)
  queue = p.catch(() => {})
  return p
}

const thumbs = new Map<string, string>()
async function thumbOf(doc: Doc) {
  const p = doc.pages[0], s = p.src && sources.get(p.src)
  if (!s) return undefined
  const k = `${p.src}:${p.idx}:${p.rot}`
  if (!thumbs.has(k)) {
    try {
      const page = await s.doc.getPage(p.idx + 1), c = document.createElement('canvas')
      await (await renderPage(page, c, 160 / displaySize({ ...p, crop: null }).w, { rotation: (page.rotate + p.rot) % 360 })).promise
      thumbs.set(k, c.toDataURL('image/jpeg', 0.8))
    } catch { return undefined }
  }
  return thumbs.get(k)
}

export const saveDoc = (id: string, name: string, doc: Doc) => inTurn(async () => {
  const have = new Set(await keys<string>(db)), src = [...new Set(doc.pages.flatMap((p) => p.src ?? []))].map((s) => sources.get(s)!)
  const fonts = [...new Set(Object.values(doc.objects).flat().flatMap((o) => (o.type === 'text' ? chain(o.face) : [])))]
  const saved: Saved = {
    id, name, savedAt: Date.now(), pages: doc.pages.length, size: src.reduce((n, s) => n + s.bytes.length, 0), thumb: await thumbOf(doc),
    doc, src: src.map((s) => ({ id: s.id, name: s.name })), fonts: fonts.map((f) => f.id),
  }
  // One transaction: a document is never listed without the files it needs.
  await setMany([
    ...src.filter((s) => !have.has(`file:${s.id}`)).map((s): [string, unknown] => [`file:${s.id}`, s.bytes]),
    ...fonts.filter((f) => !have.has(`font:${f.id}`)).map(({ id, name, bold, italic, data, local }): [string, unknown] => [`font:${id}`, { name, bold, italic, data, local }]),
    [`doc:${id}`, saved],
  ], db)
})

type Session = Omit<Saved, 'id' | 'size' | 'fonts'>
/** Everything kept here, newest first. Also drops files no document uses any more. */
export const listDocs = () => inTurn(async () => {
  const old = await get<Session>('session', db)
  if (old) {
    // Earlier versions kept a single document.
    const id = uid(), fonts = (await keys<string>(db)).filter((k) => k.startsWith('font:')).map((k) => k.slice(5))
    const files = await Promise.all(old.src.map((s) => get<Uint8Array>(`file:${s.id}`, db)))
    await set(`doc:${id}`, { ...old, id, fonts, size: files.reduce((n, f) => n + (f?.length ?? 0), 0) } satisfies Saved, db)
    await del('session', db)
  }
  const all = await keys<string>(db), docs: Saved[] = []
  for (const k of all) if (k.startsWith('doc:')) docs.push((await get<Saved>(k, db))!)
  const used = new Set(docs.flatMap((d) => [...d.src.map((s) => `file:${s.id}`), ...d.fonts.map((f) => `font:${f}`)]))
  await delMany(all.filter((k) => /^(file|font):/.test(k) && !used.has(k)), db)
  return docs.sort((a, b) => b.savedAt - a.savedAt)
})
export const removeDoc = async (id: string) => { await inTurn(() => del(`doc:${id}`, db)); return listDocs() }

/** Load a kept document's files and fonts, ready to show. */
export async function loadDoc(id: string) {
  const d = await get<Saved>(`doc:${id}`, db)
  if (!d) throw new Error(tr('That document is no longer here.'))
  for (const s of d.src) {
    const bytes = await get<Uint8Array>(`file:${s.id}`, db)
    if (!bytes) throw new Error(tr('The saved copy of this document is incomplete.'))
    if (!sources.has(s.id)) await addSource(s.name, bytes, s.id)
  }
  return { ...d, restoreFonts: async () => { for (const f of d.fonts) { const face = await get<Face>(`font:${f}`, db); if (face) await registerFace(face) } } }
}
