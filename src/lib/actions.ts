import { tr, trn } from './i18n'
import { strToU8, zipSync } from 'fflate'
import type { Doc, ImageObj, MarkObj, Obj, Page, Pt, RedactObj, TextObj, Tool } from '../types'
import { S, emptyDoc, useStore, type Job } from '../store'
import { buildPdf, pageImages, pageText, type ExportOptions } from './export'
import { missingChars } from './faces'
import { center, displaySize, rotate, uid } from './geom'
import { Cancelled, blankPage, imageData, importFile, pagesOf, samplePdf } from './importer'
import { loadDoc, saveDoc } from './persist'
import { charX, forgetSources, getLines, LINE_BASE, sampleColors, sources, type Line } from './pdf'
import { LINE, baseline, refit } from './text'

type PasswordAsk = { file: string; retry: boolean; done: (p: string | null) => void }
let askUi: (a: PasswordAsk) => void = () => {}
export const onAskPassword = (fn: typeof askUi) => { askUi = fn }
const ask = (file: string, retry: boolean) => new Promise<string | null>((done) => askUi({ file, retry, done }))

export function pickFiles(accept: string, multiple = true) {
  return new Promise<File[]>((ok) => {
    const i = document.createElement('input')
    i.type = 'file'; i.accept = accept; i.multiple = multiple
    i.onchange = () => ok([...(i.files ?? [])])
    i.oncancel = () => ok([])
    i.click()
  })
}
export const PDF_OR_IMAGE = 'application/pdf,.pdf,image/*'

export async function busy<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
  useStore.setState({ busy: label })
  try { return await fn() } catch (e) {
    if (!(e instanceof Cancelled)) { console.error(e); S().toast(e instanceof Error ? e.message : tr('Something went wrong.'), true) }
  } finally { useStore.setState({ busy: null }) }
}

async function readAll(files: File[]) {
  const pages: Page[] = []
  for (const f of files) {
    useStore.setState({ busy: tr('Opening {name}', { name: f.name }) })
    try {
      const { source, note } = await importFile(f, ask)
      pages.push(...(await pagesOf(source)))
      if (note) S().toast(note)
    } catch (e) {
      if (!(e instanceof Cancelled)) S().toast((e as Error).message, true)
    }
  }
  return pages
}

/** Keep the open document in this browser before leaving it. False when the person would rather stay. */
async function keepOpenDoc() {
  const { docId, name, doc } = S()
  if (!doc.pages.length) return true
  try { await saveDoc(docId, name, doc); return true } catch (e) {
    console.warn(e)
    return confirm(tr('This browser has no room to keep this document. Leave it anyway? Changes you haven’t exported will be lost.'))
  }
}
const FRESH = { past: [], future: [], tag: null, sel: null, editing: null, picked: [], wheel: null, tool: 'select' as Tool, panel: 'none' as const, dialog: 'none' as const }
const letGo = (next: Doc) => forgetSources(new Set(next.pages.flatMap((p) => p.src ?? [])))
function show(docId: string, name: string, doc: Doc) {
  useStore.setState({ ...FRESH, docId, name, doc, current: doc.pages[0].id, zoom: fitZoom(doc.pages[0]) })
}

export const openFiles = (files: File[], next: { tool?: Tool; job?: Job; name?: string } = {}) => files.length ? busy(tr('Opening'), async () => {
  const pages = await readAll(files)
  if (!pages.length || !(await keepOpenDoc())) return
  letGo({ ...emptyDoc(), pages })
  show(uid(), next.name ?? files[0].name.replace(/\.[a-z0-9]+$/i, ''), { ...emptyDoc(), pages })
  if (next.tool === 'sign') useStore.setState({ dialog: 'sign' })
  else if (next.tool) S().setTool(next.tool)
  if (next.job) startJob(next.job)
}) : Promise.resolve(undefined)
export const startJob = (job: Job) => useStore.setState({ dialog: 'export', job, editing: null })

export const openSample = async () => openFiles([await samplePdf()])
export const openBlank = () => { letGo(emptyDoc()); show(uid(), tr('Untitled'), { ...emptyDoc(), pages: [blankPage()] }); S().setTool('text') }
export const openSaved = (id: string) => busy(tr('Opening'), async () => {
  const d = await loadDoc(id)
  letGo(d.doc)
  await d.restoreFonts() // before showing, or edited lines are drawn in the wrong font
  show(d.id, d.name, d.doc)
})
export const closeDoc = () => busy(tr('Saving'), async () => {
  if (!(await keepOpenDoc())) return
  useStore.setState({ ...FRESH, doc: emptyDoc(), docId: '', name: '', current: null })
  forgetSources(new Set())
})

export const addPagesFrom = (files: File[], after = S().picked.at(-1) ?? S().current) => files.length ? busy(tr('Adding pages'), async () => {
  const pages = await readAll(files)
  if (pages.length) { S().insertPages(pages, after); S().toast(trn(pages.length, 'Added {n} page.', 'Added {n} pages.')) }
}) : Promise.resolve(undefined)
export const addBlank = (after = S().current) => {
  const like = S().doc.pages.find((p) => p.id === after)
  const s = like ? displaySize(like) : { w: 595.28, h: 841.89 }
  S().insertPages([blankPage(s.w, s.h)], after)
}

export function fitZoom(p?: Page | null, whole = false) {
  if (!p) return 1
  const d = displaySize(p), narrow = window.innerWidth <= 760
  const w = narrow ? window.innerWidth - 32 : window.innerWidth - (S().strip ? 148 : 0) - 148 - 276 - 94
  const byW = w / d.w
  return whole ? Math.min(byW, (window.innerHeight - 56 - 64) / d.h) : Math.max(0.3, Math.min(byW, 1.35))
}

// ---- placing things ----

const at = (page: Page, p: Pt, w: number, h: number) => ({ id: uid(), x: p.x - w / 2, y: p.y - h / 2, w, h, rot: (360 - page.rot) % 360, opacity: 1 })
const pageById = (id: string) => S().doc.pages.find((p) => p.id === id)!

function drop(page: string, o: Obj, keepTool = false) {
  S().add(page, o)
  if (!keepTool) useStore.setState({ tool: 'select', sel: { page, id: o.id } })
}

export function placeText(pageId: string, p: Pt) {
  const page = pageById(pageId), t = S().prefs.text
  const base: TextObj = { ...at(page, p, 1, t.size * LINE), type: 'text', text: '', ...t, align: 'left', bg: null, auto: true }
  // The click marks where the first line starts, not the middle of the box.
  drop(pageId, refit(base))
  useStore.setState({ editing: base.id })
}

/** Place whatever a click-to-place tool is holding. */
export function placeAt(tool: Tool, pageId: string, p: Pt) {
  const page = pageById(pageId), { prefs } = S()
  if (tool === 'text') return placeText(pageId, p)
  if (tool === 'image' || tool === 'sign') {
    const im = prefs[tool]
    if (!im) return tool === 'sign' ? useStore.setState({ dialog: 'sign' }) : void chooseImage()
    const k = Math.min(1, (tool === 'sign' ? 170 : displaySize(page).w * 0.5) / im.w)
    return drop(pageId, { ...at(page, p, im.w * k, im.h * k), type: 'image', src: im.src, label: tool === 'sign' ? 'signature' : 'image' } as ImageObj)
  }
  if (tool === 'tick') return drop(pageId, { ...at(page, p, 16, 16), type: 'tick', ...prefs.tick }, true)
  if (tool === 'stamp') {
    const h = 40
    return drop(pageId, { ...at(page, p, Math.max(70, prefs.stamp.label.length * h * 0.38 + 22), h), type: 'stamp', ...prefs.stamp })
  }
  if (tool === 'note') return drop(pageId, { ...at(page, p, 22, 22), type: 'note', text: '', color: '#fde047' })
}

export async function chooseImage() {
  const [f] = await pickFiles('image/*', false)
  if (!f) return
  await busy(tr('Reading picture'), async () => {
    const { url, w, h } = await imageData(f)
    S().setTool('image')
    S().pref('image', { src: url, w, h })
  })
}

/** Swap a printed line for an editable copy, matched as closely as the standard fonts allow. */
export async function replaceLine(pageId: string, l: Line) {
  const page = pageById(pageId)
  const { bg, ink } = await sampleColors(page.src!, page.idx, l)
  const pad = 1
  // Keep the letters on the printed baseline, then swap in the same font.
  const down = rotate({ x: 0, y: (LINE_BASE - baseline(l)) * l.size }, l.rot)
  const face = l.face && missingChars(l.text, l.face).length < new Set(l.text).size / 2 ? l.face : undefined
  const o = refit({
    id: uid(), type: 'text', text: l.text, font: l.font, face, faceName: l.faceName, size: Math.round(l.size * 100) / 100, color: ink, bold: l.bold, italic: l.italic,
    align: 'left', bg: null, auto: true, opacity: 1, rot: l.rot, x: l.x + down.x, y: l.y + down.y, w: l.w, h: l.h,
    cover: { x: l.x - pad, y: l.y - pad * 0.5, w: l.w + pad * 2, h: l.h + pad * 0.5, rot: l.rot, color: bg },
  })
  S().add(pageId, o)
  useStore.setState({ sel: { page: pageId, id: o.id }, editing: o.id })
}

// ---- finding ----

export type Hit = { page: string; line: Line; from: number; to: number; kind?: string }
const hitBox = (h: Hit, pad: number) => {
  const a = charX(h.line, h.from), b = charX(h.line, h.to), l = h.line, w = b - a + pad * 2, c = center(l)
  const mid = a - pad + w / 2 - l.w / 2, r = (l.rot * Math.PI) / 180
  return { x: c.x + mid * Math.cos(r) - w / 2, y: c.y + mid * Math.sin(r) - l.h / 2, w, h: l.h }
}
export const hitRect = (h: Hit) => ({ ...hitBox(h, 1), rot: h.line.rot })

const PRIVATE: [string, RegExp][] = [
  ['Email', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ['Card or account', /\b(?:\d[ -]?){13,19}\b/g],
  ['ID number', /\b\d{3}-\d{2}-\d{4}\b|\b[A-Z]{5}\d{4}[A-Z]\b|\b\d{4} \d{4} \d{4}\b/g],
  ['Phone', /(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,5}\)|\d{2,5})[ .-]\d{3,5}[ .-]?\d{3,5}\b/g],
]
export async function find(query: string | null): Promise<Hit[]> {
  const out: Hit[] = []
  const q = query?.toLowerCase()
  for (const p of S().doc.pages) {
    if (!p.src) continue
    for (const line of await getLines(p.src, p.idx)) {
      if (q) {
        const t = line.text.toLowerCase()
        for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) out.push({ page: p.id, line, from: i, to: i + q.length })
      } else if (query === null) {
        const taken: [number, number][] = []
        for (const [kind, re] of PRIVATE) {
          for (const m of line.text.matchAll(re)) {
            const from = m.index, to = from + m[0].length
            if (taken.some(([a, b]) => from < b && to > a)) continue
            taken.push([from, to]); out.push({ page: p.id, line, from, to, kind })
          }
        }
      }
    }
  }
  return out
}
export function markHits(hits: Hit[], as: 'highlight' | 'redact') {
  S().edit((d) => {
    const objects = { ...d.objects }
    for (const h of hits) {
      const base = { ...hitBox(h, as === 'redact' ? h.line.size * 0.25 : 0.5), id: uid(), rot: h.line.rot, opacity: 1 }
      const o: Obj = as === 'redact' ? ({ ...base, type: 'redact' } as RedactObj)
        : ({ ...base, type: 'mark', kind: 'highlight', color: S().prefs.mark.color, rects: [[0, 0, 1, 1]] } as MarkObj)
      objects[h.page] = [...(objects[h.page] ?? []), o]
    }
    return { ...d, objects }
  })
}

// ---- output ----

export const formatBytes = (n: number) => (n < 1024 ** 2 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`)
export function download(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
export type SaveAs = ExportOptions & { format: 'pdf' | 'png' | 'jpg' | 'txt'; pages: Page[]; split: number; name: string }
export const exportDoc = (o: SaveAs) => busy(tr('Preparing'), async () => {
  const doc = S().doc, onProgress = (busy: string) => useStore.setState({ busy })
  const name = (o.name.trim() || 'document').replace(/[\\/:*?"<>|]/g, '-')
  const warnings = new Set<string>()
  const build = async (pages: Page[], more: ExportOptions = {}) => {
    const r = await buildPdf(doc, pages, { ...o, ...more, onProgress })
    r.warnings.forEach((w) => warnings.add(w))
    return r.bytes
  }
  if (o.format === 'pdf' && o.split > 0 && o.pages.length > o.split) {
    const zip: Record<string, Uint8Array> = {}
    for (let i = 0; i < o.pages.length; i += o.split) zip[`${name} part ${i / o.split + 1}.pdf`] = await build(o.pages.slice(i, i + o.split))
    download(zipSync(zip, { level: 0 }), `${name}.zip`, 'application/zip')
  } else if (o.format === 'pdf') {
    const bytes = await build(o.pages)
    download(bytes, `${name}.pdf`, 'application/pdf')
    if (o.quality !== 'original') {
      const before = [...new Set(o.pages.flatMap((p) => p.src ?? []))].reduce((n, id) => n + sources.get(id)!.bytes.length, 0)
      if (before) S().toast(bytes.length < before ? tr('{before} became {after}.', { before: formatBytes(before), after: formatBytes(bytes.length) }) : tr('This file was already as small as it gets.'))
    }
  } else {
    const pdf = await build(o.pages, { password: undefined, quality: 'original', flatten: true })
    if (o.format === 'txt') {
      const t = await pageText(pdf)
      if (!t.trim()) throw new Error(tr('There is no selectable text here. The pages are probably scans.'))
      download(strToU8(t), `${name}.txt`, 'text/plain')
    } else {
      const pics = await pageImages(pdf, o.format, 150, onProgress)
      if (pics.length === 1) download(pics[0], `${name}.${o.format}`, o.format === 'png' ? 'image/png' : 'image/jpeg')
      else download(zipSync(Object.fromEntries(pics.map((p, i) => [`${name} ${String(i + 1).padStart(3, '0')}.${o.format}`, p])), { level: 0 }), `${name}.zip`, 'application/zip')
    }
  }
  S().toast(tr('Saved to your downloads.'))
  warnings.forEach((w) => S().toast(w))
  return true
})

export const printDoc = () => busy(tr('Preparing to print'), async () => {
  const { bytes } = await buildPdf(S().doc, S().doc.pages, { flatten: true, onProgress: (busy) => useStore.setState({ busy }) })
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }))
  document.getElementById('print-frame')?.remove()
  const f = Object.assign(document.createElement('iframe'), { id: 'print-frame', src: url })
  f.style.cssText = 'position:fixed;width:0;height:0;border:0'
  f.onload = () => f.contentWindow?.print()
  document.body.append(f)
})
