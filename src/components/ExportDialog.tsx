import { useState } from 'react'
import { S, useStore } from '../store'
import { exportDoc, type SaveAs } from '../lib/actions'
import type { Quality } from '../lib/export'
import type { Page } from '../types'
import { Dialog } from './Dialog'
import { Pick } from './Inspector'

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

export function ExportDialog() {
  const pages = useStore((s) => s.doc.pages), picked = useStore((s) => s.picked), doc = useStore((s) => s.doc)
  const [name, setName] = useState(S().name || 'document'), [format, setFormat] = useState<SaveAs['format']>('pdf')
  const [which, setWhich] = useState<'all' | 'picked' | 'range'>(picked.length > 1 ? 'picked' : 'all'), [range, setRange] = useState(`1-${pages.length}`)
  const [quality, setQuality] = useState<Quality>('original'), [flatten, setFlatten] = useState(false), [password, setPassword] = useState('')
  const [split, setSplit] = useState(0), [title, setTitle] = useState(''), [author, setAuthor] = useState('')
  const chosen = which === 'all' ? pages : which === 'picked' ? pages.filter((p) => picked.includes(p.id)) : parseRange(range, pages)
  const redacts = !!chosen?.some((p) => doc.objects[p.id]?.some((o) => o.type === 'redact'))
  const go = async () => {
    if (!chosen) return
    S().set({ name })
    if (await exportDoc({ name, format, pages: chosen, quality, flatten, password: password || undefined, split, title, author })) S().set({ dialog: 'none' })
  }
  return (
    <Dialog title="Export" onClose={() => S().set({ dialog: 'none' })}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); go() }}>
        <label className="fld">File name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <Pick label="Format" value={format} onChange={setFormat} options={[['pdf', 'PDF'], ['png', 'PNG'], ['jpg', 'JPG'], ['txt', 'Text']]} />
        <Pick label="Pages" value={which} onChange={setWhich} options={[['all', `All ${pages.length}`], ...(picked.length ? [['picked', `Picked ${picked.length}`] as ['picked', string]] : []), ['range', 'Range']]} />
        {which === 'range' && <label className="fld">Pages to export<input value={range} placeholder="1-3, 7" aria-invalid={!chosen} onChange={(e) => setRange(e.target.value)} />{!chosen && <span className="error">Use numbers from 1 to {pages.length}, like 1-3, 7.</span>}</label>}
        {format === 'pdf' && <>
          <h3>File size</h3>
          <Pick label="File size" value={quality} onChange={setQuality} options={[['original', 'Original'], ['balanced', 'Smaller'], ['smallest', 'Smallest']]} />
          <p className="tip">{quality === 'original' ? 'Nothing is recompressed.' : quality === 'balanced' ? 'Photos are recompressed. Text stays sharp and selectable.' : 'Every page becomes a picture. Text can no longer be selected. Best for scans; plain text files may get bigger.'}</p>
          <details><summary>Password, forms and splitting</summary>
            <div className="stack">
              <label className="fld">Password to open it<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="None" /></label>
              <label className="check"><input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} /> Lock form answers so they can’t be changed</label>
              <label className="fld">Split into files of this many pages<input type="number" min={0} value={split} onChange={(e) => setSplit(Math.max(0, Math.round(+e.target.value)))} /><span className="tip">0 keeps one file.</span></label>
              <label className="fld">Title<input value={title} placeholder="Keep as it is" onChange={(e) => setTitle(e.target.value)} /></label>
              <label className="fld">Author<input value={author} placeholder="Keep as it is" onChange={(e) => setAuthor(e.target.value)} /></label>
            </div>
          </details>
        </>}
        {redacts && <p className="tip callout">Redacted pages will be exported as pictures so nothing under the boxes can be recovered. Your open copy here keeps the original.</p>}
        <button className="btn primary big" disabled={!chosen}>Export {format === 'txt' ? 'text' : format.toUpperCase()}</button>
      </form>
    </Dialog>
  )
}
