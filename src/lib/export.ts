import { tr } from './i18n'
import {
  BlendMode, LineCapStyle, PDFArray, PDFBool, PDFCheckBox, PDFDict, PDFDocument, PDFDropdown, PDFFont, PDFHexString, PDFName,
  PDFNumber, PDFOptionList, PDFPage, PDFRadioGroup, PDFRawStream, PDFRef, PDFStream, PDFString, PDFTextField, StandardFonts,
  concatTransformationMatrix, popGraphicsState, pushGraphicsState, rgb,
} from '@cantoo/pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import handUrl from '@expo-google-fonts/caveat/400Regular/Caveat_400Regular.ttf?url'
import handBoldUrl from '@expo-google-fonts/caveat/700Bold/Caveat_700Bold.ttf?url'
import type { Doc, FieldValue, Obj, Page, TextObj } from '../types'
import { chain, type Face } from './faces'
import { decorObjects } from './decor'
import { boxToPdf, center, invert, mapRect, uid } from './geom'
import { arrowHead, inkPath, scalePath, stampSize, tickPath } from './paths'
import { getWidgets, openPdf, renderPage, sources } from './pdf'
import { LINE, baseline, cssFont, measure, layout, lineX, rasterText } from './text'

export type Quality = 'original' | 'balanced' | 'smallest'
export type ExportOptions = {
  quality?: Quality; flatten?: boolean; password?: string; title?: string; author?: string
  onProgress?: (label: string) => void
}
export type ExportResult = { bytes: Uint8Array; warnings: string[] }

const color = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}
const bytesOf = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer())

/** Fonts and pictures embedded once per output file. */
class Kit {
  private fonts = new Map<string, Promise<PDFFont>>()
  private images = new Map<string, ReturnType<PDFDocument['embedPng']>>()
  constructor(readonly doc: PDFDocument) { doc.registerFontkit(fontkit) }

  font(o: Pick<TextObj, 'font' | 'bold' | 'italic'>) {
    const b = o.bold, i = o.italic, F = StandardFonts
    const std = {
      sans: b ? (i ? F.HelveticaBoldOblique : F.HelveticaBold) : i ? F.HelveticaOblique : F.Helvetica,
      serif: b ? (i ? F.TimesRomanBoldItalic : F.TimesRomanBold) : i ? F.TimesRomanItalic : F.TimesRoman,
      mono: b ? (i ? F.CourierBoldOblique : F.CourierBold) : i ? F.CourierOblique : F.Courier,
      hand: '',
    }[o.font]
    const key = std || (b ? handBoldUrl : handUrl)
    if (!this.fonts.has(key)) {
      this.fonts.set(key, std ? this.doc.embedFont(std) : bytesOf(key).then((f) => this.doc.embedFont(f, { subset: false, features: { calt: false, liga: false } })))
    }
    return this.fonts.get(key)!
  }
  face(f: Face) {
    if (!this.fonts.has(f.id)) this.fonts.set(f.id, this.doc.embedFont(f.data, { subset: false, features: { calt: false, liga: false, kern: false } }))
    return this.fonts.get(f.id)!
  }
  /** pdf-lib labels whole OpenType files as bare CFF data, which strict readers reject. */
  async finish() {
    await this.doc.flush()
    const N = (s: string) => PDFName.of(s)
    for (const f of await Promise.all(this.fonts.values())) {
      const kids = (this.doc.context.lookup(f.ref) as PDFDict).lookup(N('DescendantFonts'))
      const desc = kids instanceof PDFArray && kids.lookup(0, PDFDict).lookup(N('FontDescriptor'))
      const file = desc instanceof PDFDict && desc.lookup(N('FontFile3'))
      if (file instanceof PDFStream) file.dict.set(N('Subtype'), N('OpenType'))
    }
  }
  image(url: string) {
    if (!this.images.has(url)) {
      this.images.set(url, bytesOf(url).then((b) => (url.startsWith('data:image/png') ? this.doc.embedPng(b) : this.doc.embedJpg(b))))
    }
    return this.images.get(url)!
  }
}

const charsets = new WeakMap<PDFFont, Set<number>>()
const canWrite = (f: PDFFont, text: string) => {
  if (!charsets.has(f)) charsets.set(f, new Set(f.getCharacterSet()))
  const set = charsets.get(f)!
  return [...text].every((c) => c === '\n' || set.has(c.codePointAt(0)!))
}

async function drawText(page: PDFPage, o: TextObj, kit: Kit) {
  const font = await kit.font(o), lines = layout(o)
  if (o.bg) page.drawRectangle({ x: 0, y: 0, width: o.w, height: o.h, color: color(o.bg), opacity: o.opacity })
  const at = lines.map((text, i) => ({ text, x: lineX(o, text), y: (i * LINE + baseline(o)) * o.size }))
  const own = await Promise.all(chain(o.face).map(async (f) => ({ font: await kit.face(f), has: (c: string) => f.chars.has(c.codePointAt(0)!) })))
  const fontFor = (c: string) => own.find((f) => f.has(c))?.font ?? (canWrite(font, c) ? font : null)
  if (own.length && [...o.text].every((c) => c === '\n' || fontFor(c))) {
    // Letters the original font lacks fall back one by one, exactly as the browser does on screen.
    for (const l of at) {
      const runs: { from: number; text: string; font: PDFFont }[] = []
      let i = 0
      for (const c of l.text) {
        const f = fontFor(c)!, last = runs.at(-1)
        if (last?.font === f) last.text += c
        else runs.push({ from: i, text: c, font: f })
        i += c.length
      }
      for (const r of runs) page.drawText(r.text, { x: l.x + measure(l.text.slice(0, r.from), o), y: o.h - l.y, size: o.size, font: r.font, color: color(o.color), opacity: o.opacity })
    }
  } else if (canWrite(font, o.text)) {
    for (const l of at) {
      if (l.text) page.drawText(l.text, { x: l.x, y: o.h - l.y, size: o.size, font, color: color(o.color), opacity: o.opacity })
    }
  } else {
    const r = rasterText(at, o.w, o.h, cssFont(o), o.color)
    page.drawImage(await kit.image(r.url), { x: -r.pad, y: -r.pad, width: o.w + r.pad * 2, height: o.h + r.pad * 2, opacity: o.opacity })
  }
}

async function drawObject(page: PDFPage, o: Obj, vt: number[], kit: Kit) {
  if (o.type === 'redact' || o.type === 'note' || o.type === 'link') return
  if (o.type === 'text' && o.cover) {
    const c = o.cover
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...(boxToPdf(vt, c, c.rot) as Six)))
    page.drawRectangle({ x: 0, y: 0, width: c.w, height: c.h, color: color(c.color) })
    page.pushOperators(popGraphicsState())
  }
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...(boxToPdf(vt, o, o.rot) as Six)))
  const { w, h, opacity } = o
  const path = (d: string, c: string, width: number, blendMode?: BlendMode) =>
    page.drawSvgPath(d, { x: 0, y: h, borderColor: color(c), borderWidth: width, borderOpacity: opacity, borderLineCap: LineCapStyle.Round, blendMode })
  switch (o.type) {
    case 'text': await drawText(page, o, kit); break
    case 'image': page.drawImage(await kit.image(o.src), { x: 0, y: 0, width: w, height: h, opacity }); break
    case 'ink': path(inkPath(o.pts, w, h), o.color, o.width, o.marker ? BlendMode.Multiply : undefined); break
    case 'white': page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: color(o.color) }); break
    case 'mark':
      for (const [x, y, rw, rh] of o.rects) {
        const r = { x: x * w, width: rw * w, color: color(o.color), opacity }, top = h - y * h, rowH = rh * h
        if (o.kind === 'highlight') page.drawRectangle({ ...r, y: top - rowH, height: rowH, blendMode: BlendMode.Multiply })
        else page.drawRectangle({ ...r, y: top - rowH * (o.kind === 'strike' ? 0.58 : 0.94), height: Math.max(0.8, rowH * 0.07) })
      }
      break
    case 'shape': {
      const s = { borderColor: color(o.color), borderWidth: o.width, borderOpacity: opacity, opacity: o.fill ? opacity : 0, color: o.fill ? color(o.fill) : undefined }
      if (o.kind === 'rect') page.drawRectangle({ x: 0, y: 0, width: w, height: h, ...s })
      else if (o.kind === 'ellipse') page.drawEllipse({ x: w / 2, y: h / 2, xScale: w / 2, yScale: h / 2, ...s })
      else {
        const a = [o.a[0] * w, o.a[1] * h], b = [o.b[0] * w, o.b[1] * h]
        path(`M${a[0]} ${a[1]} L${b[0]} ${b[1]}`, o.color, o.width)
        if (o.kind === 'arrow') path(arrowHead(a, b, o.width), o.color, o.width)
      }
      break
    }
    case 'tick':
      if (o.kind === 'dot') page.drawEllipse({ x: w / 2, y: h / 2, xScale: w * 0.32, yScale: h * 0.32, color: color(o.color), opacity })
      else path(scalePath(tickPath[o.kind], w, h), o.color, Math.min(w, h) * 0.13)
      break
    case 'stamp': {
      const b = Math.max(1.5, h * 0.06), t = { font: 'sans' as const, bold: true, italic: false }
      page.drawRectangle({ x: b / 2, y: b / 2, width: w - b, height: h - b, borderColor: color(o.color), borderWidth: b, borderOpacity: opacity, opacity: 0 })
      const size = stampSize(o.label, w, h), font = await kit.font(t)
      if (canWrite(font, o.label)) {
        page.drawText(o.label, { x: (w - font.widthOfTextAtSize(o.label, size)) / 2, y: h / 2 - size * 0.36, size, font, color: color(o.color), opacity })
      } else {
        const css = cssFont({ ...t, size }), g = document.createElement('canvas').getContext('2d')!
        g.font = css
        const r = rasterText([{ text: o.label, x: (w - g.measureText(o.label).width) / 2, y: h / 2 + size * 0.36 }], w, h, css, o.color)
        page.drawImage(await kit.image(r.url), { x: -r.pad, y: -r.pad, width: w + r.pad * 2, height: h + r.pad * 2, opacity })
      }
    }
  }
  page.pushOperators(popGraphicsState())
}
type Six = [number, number, number, number, number, number]

/** Links and sticky notes are real PDF annotations, so other readers can use them. */
function addAnnotations(page: PDFPage, objs: Obj[], vt: number[]) {
  const ctx = page.doc.context, inv = invert(vt)
  for (const o of objs) {
    if (o.type !== 'link' && o.type !== 'note') continue
    const r = mapRect(inv, [o.x, o.y, o.x + o.w, o.y + o.h])
    const rect = [r.x, r.y, r.x + r.w, r.y + r.h]
    if (o.type === 'link' && !o.url) continue
    const n = o.type === 'note' ? parseInt(o.color.slice(1), 16) : 0
    page.node.addAnnot(ctx.register(ctx.obj(
      o.type === 'link'
        ? { Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(encodeURI(decodeURI(o.url)).replace(/[()\\]/g, encodeURIComponent)) } }
        : { Type: 'Annot', Subtype: 'Text', Rect: rect, Name: tr('Comment'), F: 4, C: [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255], Contents: PDFHexString.fromText(o.text), T: PDFHexString.fromText('1TapPdf') },
    )))
  }
}

/** Write answers into a file's form. Returns names whose text the built-in form font can't draw. */
async function fillForm(doc: PDFDocument, values: Record<string, FieldValue>, warnings: string[]) {
  const form = doc.getForm(), font = await doc.embedFont(StandardFonts.Helvetica), odd: string[] = []
  for (const [name, v] of Object.entries(values)) {
    const f = form.getFieldMaybe(name)
    if (!f) continue
    try {
      if (f instanceof PDFTextField) {
        if (canWrite(font, String(v))) { f.setText(String(v)); f.updateAppearances(font) }
        else odd.push(name)
      } else if (f instanceof PDFCheckBox || f instanceof PDFRadioGroup) {
        f.acroField.setValue(PDFName.of(v === false || v === '' ? 'Off' : String(v)))
      } else if (f instanceof PDFDropdown || f instanceof PDFOptionList) {
        // Set the value directly: exported values and the labels people see can differ.
        const opt = f.acroField.getOptions().find((o) => o.value.decodeText() === v)
        if (v === '') f.clear()
        else if (opt) f.select((opt.display ?? opt.value).decodeText())
        else if (f instanceof PDFDropdown) { f.enableEditing(); f.select(String(v)) }
        f.updateAppearances(font)
        if (opt) f.acroField.dict.set(PDFName.of('V'), opt.value)
      }
    } catch (e) {
      console.warn('Form field', name, e)
      warnings.push(tr('The form field “{name}” could not be filled.', { name }))
    }
  }
  return odd
}

const hasForm = (doc: PDFDocument) => doc.catalog.has(PDFName.of('AcroForm'))

function flattenForm(doc: PDFDocument, warnings: string[]) {
  if (!hasForm(doc)) return
  try {
    doc.getForm().flatten({ updateFieldAppearances: false })
  } catch (e) {
    console.warn(e)
    warnings.push(tr('Some form fields could not be flattened.'))
  }
}

/** Readers paint live fields above page content, which would hide a signature placed over one. */
async function coversField(pages: Page[], objsOf: (p: Page) => Obj[]) {
  for (const p of pages) {
    const objs = objsOf(p).filter((o) => o.type !== 'note' && o.type !== 'link')
    if (!p.src || !objs.length) continue
    const widgets = await getWidgets(p.src, p.idx)
    for (const o of objs) {
      const r = (o.rot * Math.PI) / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)), m = center(o)
      const w = (o.w * c + o.h * s) / 2, h = (o.w * s + o.h * c) / 2
      if (widgets.some((f) => f.x < m.x + w && f.x + f.w > m.x - w && f.y < m.y + h && f.y + f.h > m.y - h)) return true
    }
  }
  return false
}

/** Text a form font can't draw is placed over the field as an ordinary text object. */
async function oddFieldObjects(page: Page, names: string[], values: Record<string, FieldValue>): Promise<Obj[]> {
  if (!names.length || !page.src) return []
  return (await getWidgets(page.src, page.idx)).filter((w) => names.includes(w.name)).map((w) => {
    const size = w.size || Math.min(12, w.h * 0.65)
    return {
      id: uid(), type: 'text', text: String(values[w.name]), font: 'sans', size, color: '#000000', bold: false, italic: false, align: 'left',
      bg: null, auto: !w.multiline, rot: 0, opacity: 1, x: w.x + 2, y: w.multiline ? w.y + 2 : w.y + (w.h - size * LINE) / 2, w: w.w - 4, h: size * LINE,
    } as TextObj
  })
}

/**
 * Removing a page from the page tree doesn't remove it from the file: bookmarks, links or form fields
 * can still point at it. Blank every page that isn't in the output, then drop whatever nothing refers to.
 */
export async function scrub(doc: PDFDocument) {
  await doc.flush()
  const ctx = doc.context, live = new Set(doc.getPages().map((p) => p.ref))
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (obj instanceof PDFDict && !(obj instanceof PDFStream) && !live.has(ref) && obj.get(PDFName.of(tr('Type'))) === PDFName.of('Page')) {
      ctx.assign(ref, ctx.obj({}))
    }
  }
  const seen = new Set<PDFRef>(), stack: unknown[] = [ctx.trailerInfo.Root, ctx.trailerInfo.Info]
  while (stack.length) {
    const o = stack.pop()
    if (o instanceof PDFRef) {
      if (!seen.has(o)) { seen.add(o); stack.push(ctx.lookup(o)) }
    } else if (o instanceof PDFArray) stack.push(...o.asArray())
    else if (o instanceof PDFDict) for (const [, v] of o.entries()) stack.push(v)
    else if (o instanceof PDFStream) stack.push(o.dict)
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!seen.has(ref)) ctx.delete(ref)
}

const jpeg = (c: HTMLCanvasElement, q: number) =>
  new Promise<Uint8Array>((ok, no) => c.toBlob(async (b) => (b ? ok(new Uint8Array(await b.arrayBuffer())) : no(new Error(tr('This page is too large to convert.')))), 'image/jpeg', q))

/** Re-encode photos inside the file; text and vectors stay sharp. */
async function shrinkImages(doc: PDFDocument) {
  const N = (s: string) => PDFName.of(s), ctx = doc.context
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue
    const d = obj.dict
    if (d.lookup(N('Subtype')) !== N('Image') || d.lookup(N('Filter')) !== N('DCTDecode') || d.has(N('Decode')) || d.has(N('Mask'))) continue
    const cs = d.lookup(N('ColorSpace'))
    const icc = cs instanceof PDFArray && cs.lookup(0) === N('ICCBased') ? cs.lookup(1) : null
    const n = icc instanceof PDFStream ? icc.dict.lookup(N('N')) : null
    if (cs !== N('DeviceRGB') && cs !== N('DeviceGray') && !(n instanceof PDFNumber && n.asNumber() !== 4)) continue
    try {
      const bmp = await createImageBitmap(new Blob([obj.contents as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }))
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k))
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
      bmp.close()
      const out = await jpeg(c, 0.68)
      if (out.length > obj.contents.length * 0.9) continue
      const dict = d.clone(ctx)
      dict.set(N('Width'), ctx.obj(c.width)); dict.set(N('Height'), ctx.obj(c.height))
      dict.set(N('ColorSpace'), N('DeviceRGB')); dict.set(N('BitsPerComponent'), ctx.obj(8)); dict.set(N('Length'), ctx.obj(out.length))
      dict.delete(N('DecodeParms'))
      ctx.assign(ref, PDFRawStream.of(dict, out))
    } catch { /* an image the browser can't decode is left as it is */ }
  }
}

/** Assemble the output. `pages` may be a subset of the document; `all` supplies numbering context. */
export async function buildPdf(doc: Doc, pages: Page[], opt: ExportOptions = {}): Promise<ExportResult> {
  const warnings: string[] = [], say = opt.onProgress ?? (() => {})
  const objsOf = (p: Page) => doc.objects[p.id] ?? []
  const redacted = pages.filter((p) => objsOf(p).some((o) => o.type === 'redact'))
  let flatten = !!opt.flatten || redacted.length > 0 || opt.quality === 'smallest'
  if (!flatten && (await coversField(pages, objsOf))) {
    flatten = true
    warnings.push(tr('Something you added sits on top of a form field, so the form answers were locked to keep it visible.'))
  }
  say(tr('Laying out pages'))

  // The first file opened stays the base, so its bookmarks, metadata and live form survive.
  const base = pages.find((p) => p.src)?.src ?? null
  const valuesOf = (src: string) => doc.forms[src] ?? {}
  const odd = new Map<string, string[]>()
  const open = async (src: string, flat: boolean) => {
    const d = await PDFDocument.load(sources.get(src)!.bytes, { updateMetadata: false })
    if (hasForm(d)) {
      const names = await fillForm(d, valuesOf(src), warnings)
      if (flat) { odd.set(src, names); flattenForm(d, warnings) }
      else for (const name of names) {
        const f = d.getForm().getTextField(name)
        f.acroField.dict.set(PDFName.of('V'), PDFHexString.fromText(String(valuesOf(src)[name])))
        for (const w of f.acroField.getWidgets()) w.dict.delete(PDFName.of('AP'))
        d.getForm().acroForm.dict.set(PDFName.of('NeedAppearances'), PDFBool.True)
      }
    }
    return d
  }
  const out = base ? await open(base, flatten) : await PDFDocument.create()
  const own = base ? out.getPages() : []
  const kept = new Set(pages.filter((p) => p.src === base).map((p) => p.idx))
  if (base && !flatten && hasForm(out) && kept.size < own.length) {
    const gone = new Set<PDFRef>()
    own.forEach((p, i) => { if (!kept.has(i)) for (const a of p.node.Annots()?.asArray() ?? []) if (a instanceof PDFRef) gone.add(a) })
    for (const f of out.getForm().getFields()) {
      const refs = f.acroField.getWidgets().map((w) => out.context.getObjectRef(w.dict))
      if (refs.length && refs.every((r) => r && gone.has(r))) try { out.getForm().removeField(f) } catch (e) { console.warn(e) }
    }
  }
  // Attributes inherited from the old page tree must be written onto each page before it moves.
  for (const p of own) {
    for (const k of ['Resources', 'MediaBox', 'CropBox', tr('Rotate')]) {
      const name = PDFName.of(k), v = p.node.getInheritableAttribute(name)
      if (v && !p.node.has(name)) p.node.set(name, v)
    }
  }
  for (let i = own.length - 1; i >= 0; i--) { out.removePage(i); out.context.assign(own[i].ref, own[i].node) }

  const copies = new Map<string, PDFDocument>(), used = new Set<number>()
  for (const p of pages) {
    if (!p.src) out.addPage([p.W, p.H])
    else if (p.src === base && !used.has(p.idx)) { used.add(p.idx); out.addPage(own[p.idx]) }
    else {
      if (!copies.has(p.src)) copies.set(p.src, await open(p.src, true))
      const [c] = await out.copyPages(copies.get(p.src)!, [p.idx])
      out.addPage(c)
    }
  }

  const kit = new Kit(out), placed = out.getPages()
  for (let i = 0; i < pages.length; i++) {
    say(tr('Page {n} of {total}', { n: i + 1, total: pages.length }))
    const p = pages[i], page = placed[i]
    const flat = flatten || p.src !== base
    const extra = p.src && flat ? await oddFieldObjects(p, odd.get(p.src) ?? [], valuesOf(p.src)) : []
    const n = doc.pages.findIndex((q) => q.id === p.id)
    for (const o of [...extra, ...objsOf(p), ...decorObjects(p, n, doc.pages.length, doc.decor)]) await drawObject(page, o, p.vt, kit)
    if (p.rot) page.setRotation({ type: 'degrees', angle: (page.getRotation().angle + p.rot) % 360 } as never)
    if (p.crop) {
      const r = mapRect(invert(p.vt), [p.crop.x, p.crop.y, p.crop.x + p.crop.w, p.crop.y + p.crop.h])
      page.setCropBox(r.x, r.y, r.w, r.h)
    }
    if (!redacted.includes(p)) addAnnotations(page, objsOf(p), p.vt)
  }

  await kit.finish()

  // Pages that become pictures: redacted ones (so what was under the box is truly gone) or all of them at "smallest".
  const flatPages = opt.quality === 'smallest' ? pages : redacted
  if (flatPages.length) {
    const shot = await openPdf(await out.save({ updateFieldAppearances: false, useObjectStreams: true }))
    const small = opt.quality === 'smallest', canvas = document.createElement('canvas')
    for (const p of flatPages) {
      const i = pages.indexOf(p)
      say(tr(objsOf(p).some((o) => o.type === 'redact') ? 'Redacting page {n}' : 'Compressing page {n}', { n: i + 1 }))
      const view = await shot.doc.getPage(i + 1)
      const k = Math.min(small ? 110 / 72 : 200 / 72, 5000 / Math.max(p.W, p.H))
      // Render as cropped, unrotated; sheet space starts at the crop corner.
      await (await renderPage(view, canvas, k, { rotation: (view.rotate - p.rot + 360) % 360 })).promise
      const g = canvas.getContext('2d')!, v = p.crop ?? { x: 0, y: 0, w: p.W, h: p.H }
      g.fillStyle = '#000'
      for (const o of objsOf(p)) {
        if (o.type !== 'redact') continue
        g.save()
        g.scale(k, k); g.translate(o.x - v.x + o.w / 2, o.y - v.y + o.h / 2); g.rotate((o.rot * Math.PI) / 180)
        g.fillRect(-o.w / 2, -o.h / 2, o.w, o.h)
        g.restore()
      }
      const img = await out.embedJpg(await jpeg(canvas, small ? 0.6 : 0.88))
      out.removePage(i)
      const page = out.insertPage(i, [v.w, v.h])
      page.drawImage(img, { x: 0, y: 0, width: v.w, height: v.h })
      if (p.rot) page.setRotation({ type: 'degrees', angle: p.rot } as never)
      addAnnotations(page, objsOf(p), [1, 0, 0, -1, v.x, v.y + v.h])
      view.cleanup()
    }
    await shot.doc.loadingTask.destroy()
  }

  if (redacted.length) {
    // Titles, bookmarks, tags and attachments can repeat the words that were just blacked out.
    for (const k of ['Outlines', 'StructTreeRoot', 'MarkInfo', 'Metadata', 'Names', 'AcroForm', 'PieceInfo', 'AF']) out.catalog.delete(PDFName.of(k))
    out.context.trailerInfo.Info = out.context.register(out.context.obj({}))
    warnings.push(tr('Redacted pages were turned into images, and bookmarks, tags and file details were removed.'))
  } else if (used.size < own.length) out.catalog.delete(PDFName.of('StructTreeRoot'))
  if (opt.title) out.setTitle(opt.title)
  if (opt.author) out.setAuthor(opt.author)
  out.setModificationDate(new Date())

  await scrub(out)
  if (opt.quality === 'balanced') { say(tr('Compressing images')); await shrinkImages(out) }
  say(tr('Writing file'))
  if (opt.password) out.encrypt({ userPassword: opt.password, ownerPassword: opt.password })
  const bytes = await out.save({ useObjectStreams: true, updateFieldAppearances: false, addDefaultPage: false })
  return { bytes, warnings: [...new Set(warnings)] }
}

/** Pictures of finished pages, taken from the exported PDF so they match it exactly. */
export async function pageImages(bytes: Uint8Array, type: 'png' | 'jpg', dpi: number, onProgress: (s: string) => void) {
  const { doc } = await openPdf(bytes), out: Uint8Array[] = [], canvas = document.createElement('canvas')
  for (let i = 1; i <= doc.numPages; i++) {
    onProgress(tr('Picture {n} of {total}', { n: i, total: doc.numPages }))
    const page = await doc.getPage(i), v = page.getViewport({ scale: 1 })
    await (await renderPage(page, canvas, Math.min(dpi / 72, 8000 / Math.max(v.width, v.height)))).promise
    out.push(type === 'jpg' ? await jpeg(canvas, 0.9) : await new Promise<Uint8Array>((ok) => canvas.toBlob(async (b) => ok(new Uint8Array(await b!.arrayBuffer())), 'image/png')))
  }
  await doc.loadingTask.destroy()
  return out
}

export async function pageText(bytes: Uint8Array) {
  const { doc } = await openPdf(bytes), out: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent()
    out.push(items.map((t) => ('str' in t ? t.str + (t.hasEOL ? '\n' : '') : '')).join('').trim())
  }
  await doc.loadingTask.destroy()
  return out.join('\n\n')
}
