import { tr, trn } from '../lib/i18n'
import { useState } from 'react'
import { S, useStore, type Job } from '../store'
import { exportDoc, type SaveAs } from '../lib/actions'
import type { Quality } from '../lib/export'
import type { Page } from '../types'
import { Dialog } from './Dialog'
import { Pick } from './Inspector'
import type { KitKey } from './kit'
import { sources } from '../lib/pdf'

/** "1-3, 7" -> pages, or null when it makes no sense. */
export function parseRange(text: string, pages: Page[]): Page[] | null {
  const out: Page[] = []
  for (const part of text.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/)
    if (!m) return null
    const a = +m[1], b = +(m[2] ?? m[1])
    if (a < 1 || b > pages.length || a > b) return null
    out.push(...pages.slice(a - 1, b))
  }
  return out.length ? [...new Set(out)] : null
}

const HEAD: Record<Job, { title: string; note?: string; go: string; kit: KitKey }> = {
  save: { title: 'Export', go: '', kit: 'save' },
  compress: { title: 'Compress PDF', note: 'Smaller files, same pages', go: 'Compress PDF', kit: 'compress' },
  split: { title: 'Split PDF', note: 'Pick pages to extract, or cut into parts', go: 'Split PDF', kit: 'split' },
  convert: { title: 'Convert', note: 'Photos to PDF, or PDF to photos and text', go: '', kit: 'convert' },
}
const LEVELS: [Quality, string, string][] = [
  ['balanced', 'Balanced', 'Photos are recompressed. Text stays sharp and selectable.'],
  ['smallest', 'Extreme', 'Every page becomes a picture. Best for scans; plain text files may get bigger.'],
]

export function ExportDialog() {
  const pages = useStore((s) => s.doc.pages), picked = useStore((s) => s.picked), doc = useStore((s) => s.doc), job = useStore((s) => s.job), head = HEAD[job]
  const fromPdf = pages.some((p) => p.src && /\.pdf$/i.test(sources.get(p.src)?.name ?? ''))
  const [name, setName] = useState(S().name || 'document'), [format, setFormat] = useState<SaveAs['format']>(job === 'convert' && fromPdf ? 'jpg' : 'pdf')
  const [which, setWhich] = useState<'all' | 'picked' | 'range'>(picked.length > 1 && (job === 'save' || job === 'split') ? 'picked' : 'all'), [range, setRange] = useState(`1-${pages.length}`)
  const [quality, setQuality] = useState<Quality>(job === 'compress' ? 'balanced' : 'original'), [flatten, setFlatten] = useState(false), [password, setPassword] = useState('')
  const [split, setSplit] = useState(job === 'split' ? 1 : 0), [title, setTitle] = useState(''), [author, setAuthor] = useState('')
  const chosen = which === 'all' ? pages : which === 'picked' ? pages.filter((p) => picked.includes(p.id)) : parseRange(range, pages)
  const redacts = !!chosen?.some((p) => doc.objects[p.id]?.some((o) => o.type === 'redact'))
  const go = async () => {
    if (!chosen) return
    S().set({ name })
    // Picking pages makes one file; only "all" is cut into parts.
    const parts = job === 'split' && which !== 'all' ? 0 : split
    if (await exportDoc({ name, format, pages: chosen, quality, flatten, password: password || undefined, split: parts, title, author })) S().set({ dialog: 'none' })
  }
  const pickedOption: ['picked', string][] = picked.length ? [['picked', tr('Picked {n}', { n: picked.length })]] : []
  return (
    <Dialog title={tr(head.title)} note={head.note && tr(head.note)} kit={head.kit} onClose={() => S().set({ dialog: 'none' })}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); go() }}>
        <label className="fld">{tr('File name')}<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        {(job === 'save' || job === 'convert') && <Pick label={tr('Format')} value={format} onChange={setFormat} options={[['pdf', 'PDF'], ['png', 'PNG'], ['jpg', 'JPG'], ['txt', tr('Text')]]} />}
        {job === 'compress' && <div className="levels" role="radiogroup" aria-label={tr('Compression level')}>{LEVELS.map(([v, label, detail]) => (
          <label key={v}><input type="radio" name="level" checked={quality === v} onChange={() => setQuality(v)} /><span><strong>{tr(label)}{v === 'balanced' && <em>{tr('BEST')}</em>}</strong><small>{tr(detail)}</small></span></label>
        ))}</div>}
        {job !== 'compress' && <Pick label={tr('Pages')} value={which} onChange={setWhich} options={job === 'split' ? [['all', tr('Cut into parts')], ...pickedOption, ['range', tr('Extract pages')]] : [['all', tr('All {n}', { n: pages.length })], ...pickedOption, ['range', tr('Range')]]} />}
        {job === 'split' && which === 'all' && <label className="fld">{tr('Pages in each file')}<input type="number" min={1} max={pages.length} value={split} onChange={(e) => setSplit(Math.max(1, Math.round(+e.target.value)))} /><span className="tip">{trn(Math.ceil(pages.length / split), tr('1 file.'), '{n} files, saved together as a zip.')}</span></label>}
        {which === 'range' && <label className="fld">{tr(job === 'split' ? 'Pages to extract' : tr('Pages to export'))}<input value={range} placeholder="1-3, 7" aria-invalid={!chosen} onChange={(e) => setRange(e.target.value)} />{!chosen && <span className="error">{tr('Use numbers from 1 to {n}, like 1-3, 7.', { n: pages.length })}</span>}</label>}
        {job === 'save' && format === 'pdf' && <>
          <h3>{tr('File size')}</h3>
          <Pick label={tr('File size')} value={quality} onChange={setQuality} options={[['original', tr('Original')], ['balanced', tr('Balanced')], ['smallest', tr('Extreme')]]} />
          <p className="tip">{quality === 'original' ? tr('Nothing is recompressed.') : tr(LEVELS.find(([v]) => v === quality)![2])}</p>
          <details><summary>{tr('Password, forms and splitting')}</summary>
            <div className="stack">
              <label className="fld">{tr('Password to open it')}<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={tr('None')} /></label>
              <label className="check"><input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} /> {tr('Lock form answers so they can’t be changed')}</label>
              <label className="fld">{tr('Split into files of this many pages')}<input type="number" min={0} value={split} onChange={(e) => setSplit(Math.max(0, Math.round(+e.target.value)))} /><span className="tip">{tr('0 keeps one file.')}</span></label>
              <label className="fld">{tr('Title')}<input value={title} placeholder={tr('Keep as it is')} onChange={(e) => setTitle(e.target.value)} /></label>
              <label className="fld">{tr('Author')}<input value={author} placeholder={tr('Keep as it is')} onChange={(e) => setAuthor(e.target.value)} /></label>
            </div>
          </details>
        </>}
        {redacts && <p className="tip callout">{tr('Redacted pages will be exported as pictures so nothing under the boxes can be recovered. Your open copy here keeps the original.')}</p>}
        <button className="btn primary big" disabled={!chosen}>{head.go ? tr(head.go) : tr(job === 'convert' ? 'Convert to {format}' : 'Export {format}', { format: format === 'txt' ? tr('Text') : format.toUpperCase() })}</button>
      </form>
    </Dialog>
  )
}
