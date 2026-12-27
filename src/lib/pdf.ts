import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { Box, FontKey } from '../types'
import { cleanName, faces, registerFace } from './faces'
import { mapRect, mul, rotate } from './geom'
import { measure } from './text'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
const asset = (p: string) => new URL(`${import.meta.env.BASE_URL}pdfjs/${p}/`, location.href).href

export type Source = { id: string; name: string; bytes: Uint8Array; doc: PDFDocumentProxy }
/** Opened files. They live outside React state: large, immutable, and shared by every undo step. */
export const sources = new Map<string, Source>()

export async function openPdf(bytes: Uint8Array, onPassword?: (retry: boolean) => Promise<string | null>) {
  // pdf.js transfers its buffer to the worker, so hand it a copy.
  const task = pdfjs.getDocument({
    data: bytes.slice(), cMapUrl: asset('cmaps'), cMapPacked: true,
    standardFontDataUrl: asset('standard_fonts'), wasmUrl: asset('wasm'), iccUrl: asset('iccs'),
    fontExtraProperties: true, // keeps font names and files, which text editing reuses
  })
  let password: string | null = null
  if (onPassword) {
    task.onPassword = (update: (p: string | Error) => void, reason: number) => {
      onPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD).then((p) => {
        password = p
        update(p ?? new Error('cancelled'))
      })
    }
  }
  return { doc: await task.promise, password: password as string | null }
}

export async function renderPage(
  page: PDFPageProxy, canvas: HTMLCanvasElement, scale: number, opts: { rotation?: number; forms?: boolean; screen?: boolean } = {},
) {
  const viewport = page.getViewport({ scale, rotation: opts.rotation ?? page.rotate })
  canvas.width = Math.max(1, Math.round(viewport.width))
  canvas.height = Math.max(1, Math.round(viewport.height))
  const task = page.render({
    canvas, viewport,
    // "display" waits on animation frames, which stop in a background tab; exports must not stall there.
    intent: opts.screen ? 'display' : 'print',
    annotationMode: opts.forms ? pdfjs.AnnotationMode.ENABLE_FORMS : pdfjs.AnnotationMode.ENABLE,
  })
  return task
}

/** Where a printed line's baseline sits in its box, as a fraction of the font size. */
export const LINE_BASE = 0.96
export type Line = Box & {
  text: string; rot: number; size: number; font: FontKey; bold: boolean; italic: boolean
  face?: string; faceName?: string
  segs: { at: number; str: string; x: number; w: number }[]
}

const caches: Map<string, unknown>[] = []
const memo = <T,>(fn: (src: string, idx: number) => Promise<T>) => {
  const cache = new Map<string, Promise<T>>()
  caches.push(cache)
  return (src: string, idx: number) => {
    const k = `${src}:${idx}`
    if (!cache.has(k)) cache.set(k, fn(src, idx))
    return cache.get(k)!
  }
}

async function readFont(page: PDFPageProxy, id: string, generic: string) {
  let f: { name?: string; bold?: boolean; italic?: boolean; data?: Uint8Array; missingFile?: boolean } = {}
  try { f = page.commonObjs.get(id) as typeof f } catch { /* not resolved: fall back to the generic family */ }
  const name = cleanName(f.name ?? ''), fam = `${name} ${generic}`
  const font: FontKey = /mono|courier|consol/i.test(fam) ? 'mono'
    : /times|georgia|garamond|roman|cambria|serif/i.test(fam) && !/sans/i.test(fam) ? 'serif' : 'sans'
  const bold = !!f.bold || /bold|black|semib|heavy/i.test(name), italic = !!f.italic || /ital|obliq/i.test(name)
  // Fonts the PDF only names, without including them, have no file to reuse.
  const face = f.data && !f.missingFile ? await registerFace({ name: name || 'Original font', bold, italic, data: new Uint8Array(f.data) }) : null
  return { font, bold, italic, face: face?.id, faceName: name || undefined }
}

/** The lines of text printed on a page, in sheet space. */
export const getLines = memo(async (src, idx): Promise<Line[]> => {
  const page = await sources.get(src)!.doc.getPage(idx + 1)
  await page.getOperatorList() // loads fonts, so their real names (bold, italic) are known
  const vt = page.getViewport({ scale: 1 }).transform
  const { items, styles } = await page.getTextContent()
  const fonts = new Map<string, Awaited<ReturnType<typeof readFont>>>()
  for (const it of items) {
    if ('str' in it && it.str.trim() && !fonts.has(it.fontName)) fonts.set(it.fontName, await readFont(page, it.fontName, styles[it.fontName]?.fontFamily ?? ''))
  }
  const lines: (Line & { ox: number; oy: number; used: Map<string, number> })[] = []
  let cur: (typeof lines)[number] | null = null
  for (const it of items) {
    if (!('str' in it)) continue
    if (it.str) {
      const m = mul(vt, it.transform)
      const size = Math.hypot(m[2], m[3]) || Math.hypot(m[0], m[1])
      const rot = (Math.atan2(m[1], m[0]) * 180) / Math.PI
      // A wide space is a column gap, not a word gap.
      if (!it.str.trim() && it.width > size * 1.2) cur = null
      else if (size > 0.5) {
        // Position in the line's own frame, where the baseline is horizontal.
        const p = rotate({ x: m[4], y: m[5] }, -rot)
        const gap: number = cur ? p.x - (cur.ox + cur.w) : 0
        const joins: boolean = !!cur && Math.abs(cur.rot - rot) < 0.5 && Math.abs(cur.oy - p.y) < size * 0.25 &&
          Math.abs(cur.size - size) < size * 0.35 && gap > -size * 0.5 && gap < size * 1.2
        if (joins && cur) {
          if (gap > size * 0.15 && !/\s$/.test(cur.text) && !/^\s/.test(it.str)) cur.text += ' '
          cur.segs.push({ at: cur.text.length, str: it.str, x: p.x - cur.ox, w: it.width })
          cur.text += it.str
          cur.w = Math.max(cur.w, p.x + it.width - cur.ox)
          if (it.str.trim()) cur.used.set(it.fontName, (cur.used.get(it.fontName) ?? 0) + it.str.length)
        } else if (it.str.trim()) {
          cur = {
            x: 0, y: 0, w: it.width, h: size * 1.25, ox: p.x, oy: p.y, rot, size, text: it.str, used: new Map([[it.fontName, it.str.length]]),
            ...fonts.get(it.fontName)!,
            segs: [{ at: 0, str: it.str, x: 0, w: it.width }],
          }
          lines.push(cur)
        } else cur = null
      }
    }
    if (it.hasEOL) cur = null
  }
  return lines.map(({ ox, oy, used, ...line }) => {
    // A line mixing fonts takes the one most of it is set in.
    const l = { ...line, ...fonts.get([...used].sort((a, b) => b[1] - a[1])[0][0])! }
    const c = rotate({ x: ox + l.w / 2, y: oy - l.size * LINE_BASE + l.h / 2 }, l.rot)
    return { ...l, text: l.text.trimEnd(), x: c.x - l.w / 2, y: c.y - l.h / 2 }
  })
})

/** x offset inside a line of the character at index i. */
export function charX(l: Line, i: number) {
  for (let k = l.segs.length - 1; k >= 0; k--) {
    const s = l.segs[k]
    if (i >= s.at) {
      const full = measure(s.str, l) || 1
      return s.x + s.w * Math.min(1, measure(s.str.slice(0, i - s.at), l) / full)
    }
  }
  return 0
}

export type Widget = Box & {
  name: string; kind: 'text' | 'check' | 'radio' | 'choice'
  on: string; value: string; options: { v: string; label: string }[]
  multiline: boolean; readOnly: boolean; max: number; size: number; multi: boolean
}

export const getWidgets = memo(async (src, idx): Promise<Widget[]> => {
  const page = await sources.get(src)!.doc.getPage(idx + 1)
  const vt = page.getViewport({ scale: 1 }).transform
  const out: Widget[] = []
  for (const a of await page.getAnnotations()) {
    if (a.subtype !== 'Widget' || a.hidden || !a.fieldName) continue
    const kind = a.fieldType === 'Tx' ? 'text' : a.fieldType === 'Ch' ? 'choice' : a.checkBox ? 'check' : a.radioButton ? 'radio' : null
    if (!kind) continue
    const v = Array.isArray(a.fieldValue) ? a.fieldValue[0] : a.fieldValue
    out.push({
      ...mapRect(vt, a.rect), name: a.fieldName, kind, value: v ?? '',
      on: String((kind === 'radio' ? a.buttonValue : a.exportValue) ?? 'Yes'),
      options: (a.options ?? []).map((o: { exportValue: string; displayValue: string }) => ({ v: o.exportValue, label: o.displayValue })),
      multiline: !!a.multiLine, readOnly: !!a.readOnly, max: a.maxLen || 0, multi: !!a.multiSelect,
      size: a.defaultAppearanceData?.fontSize || 0,
    })
  }
  return out
})

/** Guess paper and ink colours around a piece of printed text so its replacement blends in. */
let sample: { key: string; canvas: HTMLCanvasElement } | null = null
export async function sampleColors(src: string, idx: number, box: Box) {
  const key = `${src}:${idx}`, k = 2
  if (sample?.key !== key) {
    const canvas = document.createElement('canvas')
    const page = await sources.get(src)!.doc.getPage(idx + 1)
    await (await renderPage(page, canvas, k)).promise
    sample = { key, canvas }
  }
  const g = sample.canvas.getContext('2d')!
  const w = Math.max(1, Math.round(box.w * k)), h = Math.max(1, Math.round(box.h * k))
  const { data } = g.getImageData(Math.round(box.x * k), Math.round(box.y * k), w, h)
  const count = new Map<string, { n: number; c: number[] }>()
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue
    const c = [data[i], data[i + 1], data[i + 2]], id = c.map((v) => v >> 3).join()
    const e = count.get(id)
    if (e) e.n++
    else count.set(id, { n: 1, c })
  }
  const bg = [...count.values()].sort((a, b) => b.n - a.n)[0]?.c ?? [255, 255, 255]
  let ink = [0, 0, 0], far = 40
  for (const { c } of count.values()) {
    const d = Math.hypot(c[0] - bg[0], c[1] - bg[1], c[2] - bg[2])
    if (d > far) { far = d; ink = c }
  }
  const hex = (c: number[]) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')
  return { bg: hex(bg), ink: hex(ink) }
}

/** Let go of the previous document's files, fonts and cached text. */
export function forgetSources(keep: Set<string>) {
  faces.clear()
  caches.forEach((c) => c.clear())
  for (const [id, s] of sources) {
    if (keep.has(id)) continue
    sources.delete(id)
    // Its last page drawings are still being cancelled.
    setTimeout(() => s.doc.loadingTask.destroy().catch(() => {}), 2000)
  }
}
