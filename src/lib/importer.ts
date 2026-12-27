import { tr } from './i18n'
import { EncryptedPDFError, PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib'
import type { Page } from '../types'
import { scrub } from './export'
import { uid } from './geom'
import { openPdf, renderPage, sources, type Source } from './pdf'

export type AskPassword = (file: string, retry: boolean) => Promise<string | null>
export class Cancelled extends Error {}

export async function pagesOf(s: Source): Promise<Page[]> {
  const out: Page[] = []
  for (let i = 0; i < s.doc.numPages; i++) {
    const v = (await s.doc.getPage(i + 1)).getViewport({ scale: 1 })
    out.push({ id: uid(), src: s.id, idx: i, W: v.width, H: v.height, vt: [...v.transform], rot: 0, crop: null })
  }
  return out
}

export const blankPage = (W = 595.28, H = 841.89): Page => ({ id: uid(), src: null, idx: 0, W, H, vt: [1, 0, 0, -1, 0, H], rot: 0, crop: null })

export async function addSource(name: string, bytes: Uint8Array, id = uid()) {
  const { doc } = await openPdf(bytes)
  const s: Source = { id, name, bytes, doc }
  sources.set(id, s)
  return s
}

/** Last resort for damaged files that can be displayed but not parsed for editing. */
async function rebuildAsImages(bytes: Uint8Array, password: string | null) {
  const { doc } = await openPdf(bytes, async () => password)
  const out = await PDFDocument.create(), canvas = document.createElement('canvas')
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i), v = p.getViewport({ scale: 1 })
    await (await renderPage(p, canvas, Math.min(200 / 72, 5000 / Math.max(v.width, v.height)))).promise
    const img = await out.embedJpg(canvas.toDataURL('image/jpeg', 0.9))
    out.addPage([v.width, v.height]).drawImage(img, { x: 0, y: 0, width: v.width, height: v.height })
  }
  await doc.loadingTask.destroy()
  return out.save()
}

export async function imageData(file: Blob, max = 2400) {
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file) } catch { throw new Error(tr('This picture format can’t be opened here. Try a PNG or JPG.')) }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k))
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return { url: file.type === 'image/jpeg' ? c.toDataURL('image/jpeg', 0.92) : c.toDataURL('image/png'), w: c.width, h: c.height }
}

/** Turn a PDF or picture into a source. Protected PDFs are unlocked once, here, so everything later sees plain bytes. */
export async function importFile(file: File, ask: AskPassword): Promise<{ source: Source; note?: string }> {
  if (file.type.startsWith('image/')) {
    const img = await imageData(file), d = await PDFDocument.create()
    const pic = img.url.startsWith('data:image/png') ? await d.embedPng(img.url) : await d.embedJpg(img.url)
    const k = Math.min(1, 842 / Math.max(img.w, img.h))
    d.addPage([img.w * k, img.h * k]).drawImage(pic, { x: 0, y: 0, width: img.w * k, height: img.h * k })
    return { source: await addSource(file.name, await d.save()) }
  }
  let bytes = new Uint8Array(await file.arrayBuffer())
  let password: string | null = null
  try {
    let cancelled = false
    const o = await openPdf(bytes, async (retry) => {
      const p = await ask(file.name, retry)
      cancelled = p === null
      return p
    }).catch((e) => { throw cancelled ? new Cancelled() : e })
    password = o.password
    await o.doc.loadingTask.destroy()
  } catch (e) {
    if (e instanceof Cancelled) throw e
    throw new Error(tr('“{name}” isn’t a PDF or picture we can read.', { name: file.name }))
  }
  let note: string | undefined
  try {
    try {
      await PDFDocument.load(bytes, { updateMetadata: false })
    } catch (e) {
      if (!(e instanceof EncryptedPDFError) && password === null) throw e
      const d = await PDFDocument.load(bytes, { password: password ?? '', updateMetadata: false })
      // Also drops the old cross-reference table, which would still mark the file as encrypted.
      await scrub(d)
      bytes = new Uint8Array(await d.save({ updateFieldAppearances: false }))
      note = password ? tr('Unlocked. Set a password again when you export if you still need one.') : undefined
    }
    return { source: await addSource(file.name, bytes), note }
  } catch (e) {
    console.warn('Falling back to page images', e)
    return {
      source: await addSource(file.name, new Uint8Array(await rebuildAsImages(new Uint8Array(await file.arrayBuffer()), password))),
      note: tr('“{name}” is damaged or unusual, so its pages were opened as pictures. You can still mark them up.', { name: file.name }),
    }
  }
}

/** A practice document with text, a picture-free layout and a small form. */
export async function samplePdf() {
  const d = await PDFDocument.create()
  d.setTitle('Studio rental agreement')
  const f = await d.embedFont(StandardFonts.Helvetica), b = await d.embedFont(StandardFonts.HelveticaBold), t = await d.embedFont(StandardFonts.TimesRoman)
  const ink = rgb(0.067, 0.094, 0.153), soft = rgb(0.33, 0.33, 0.44)
  const p = d.addPage([595, 842])
  p.drawRectangle({ x: 0, y: 742, width: 595, height: 100, color: rgb(0.486, 0.302, 0.922) })
  p.drawText('Studio rental agreement', { x: 48, y: 785, size: 26, font: b, color: rgb(1, 1, 1) })
  p.drawText('Northlight Studios, Unit 4', { x: 48, y: 763, size: 11, font: f, color: rgb(0.93, 0.9, 1) })
  const body = [
    'This agreement covers the rental of the studio for one day, from 9:00 to 18:00.',
    'The booking fee is $240 and is due seven days before the rental date.',
    'Equipment must be returned to the cupboard it came from, clean and dry.',
    'Questions? Write to bookings@northlight.example or call +1 (555) 010-4477.',
  ]
  body.forEach((l, i) => p.drawText(l, { x: 48, y: 700 - i * 22, size: 12, font: t, color: ink }))
  const form = d.getForm()
  const row = (label: string, y: number) => p.drawText(label, { x: 48, y, size: 10, font: b, color: soft })
  row('Full name', 588); row('Rental date', 538); row('Notes', 488); row('Extras', 394)
  const box = { borderColor: rgb(0.7, 0.68, 0.82), borderWidth: 1, backgroundColor: rgb(0.97, 0.97, 0.99), font: f }
  const name = form.createTextField('name'); name.addToPage(p, { x: 48, y: 558, width: 300, height: 24, ...box }); name.setFontSize(12)
  const date = form.createTextField('date'); date.addToPage(p, { x: 48, y: 508, width: 300, height: 24, ...box }); date.setFontSize(12)
  const notes = form.createTextField('notes'); notes.enableMultiline(); notes.addToPage(p, { x: 48, y: 418, width: 499, height: 64, ...box }); notes.setFontSize(12)
  ;['Lighting kit', 'Backdrops', 'Assistant'].forEach((l, i) => {
    form.createCheckBox(`extra.${l}`).addToPage(p, { x: 48 + i * 130, y: 368, width: 15, height: 15, ...box })
    p.drawText(l, { x: 70 + i * 130, y: 371, size: 11, font: f, color: ink })
  })
  row('Studio', 338)
  const pick = form.createDropdown('studio'); pick.addOptions(['Daylight room', 'Blackout room', 'Kitchen set']); pick.addToPage(p, { x: 48, y: 306, width: 300, height: 24, ...box })
  p.drawLine({ start: { x: 48, y: 180 }, end: { x: 280, y: 180 }, thickness: 1, color: ink })
  p.drawText(tr('Signature'), { x: 48, y: 164, size: 10, font: f, color: soft })
  const q = d.addPage([595, 842])
  q.drawText('House rules', { x: 48, y: 770, size: 22, font: b, color: ink })
  ;['1. Leave the space the way you found it.', '2. No open flames, smoke machines or glitter.', '3. Load in through the rear door only.', '4. The last person out sets the alarm.']
    .forEach((l, i) => q.drawText(l, { x: 48, y: 730 - i * 24, size: 13, font: t, color: ink }))
  return new File([new Uint8Array(await d.save())], 'Studio rental agreement.pdf', { type: 'application/pdf' })
}
