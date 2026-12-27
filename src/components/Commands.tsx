import { useState } from 'react'
import { S, setZoom } from '../store'
import { PDF_OR_IMAGE, addBlank, addPagesFrom, closeDoc, fitZoom, openFiles, pickFiles, printDoc } from '../lib/actions'
import { Dialog } from './Dialog'
import { TOOLS } from './tools'
import { takeTool } from './ToolTray'

export function Commands() {
  const [q, setQ] = useState(''), [at, setAt] = useState(0)
  const cur = () => [S().current ?? S().doc.pages[0].id], page = () => S().doc.pages.find((p) => p.id === cur()[0])
  const all: [string, string, () => void][] = [
    ...TOOLS.map((t) => [t.label, t.key, () => takeTool(t.id)] as [string, string, () => void]),
    ['Merge: add pages from a file', '', async () => addPagesFrom(await pickFiles(PDF_OR_IMAGE))],
    ['Add a blank page', '', () => addBlank()],
    ['Turn this page right', '', () => S().rotatePages(cur(), 90)],
    ['Turn every page right', '', () => S().rotatePages(S().doc.pages.map((p) => p.id), 90)],
    ['Duplicate this page', '', () => S().duplicatePages(cur())],
    ['Delete this page', '', () => S().deletePages(cur())],
    ['Reverse page order', '', () => S().setPages((p) => [...p].reverse())],
    ['Page numbers, header, footer', '', () => S().set({ panel: 'decor', sel: null })],
    ['Watermark', '', () => S().set({ panel: 'decor', sel: null })],
    ['Find text', 'Ctrl F', () => S().set({ panel: 'find', sel: null })],
    ['Find private details to redact', '', () => S().set({ panel: 'find', sel: null })],
    ['Fit page width', '', () => setZoom(fitZoom(page()))],
    ['Fit whole page', '', () => setZoom(fitZoom(page(), true))],
    ['Compress, split or protect with a password', 'Ctrl S', () => S().set({ dialog: 'export' })],
    ['Print', '', printDoc],
    ['Open another PDF', '', async () => openFiles(await pickFiles(PDF_OR_IMAGE))],
    ['Close document', '', closeDoc],
    ['Keyboard shortcuts', '?', () => S().set({ dialog: 'keys' })],
  ]
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), list = all.filter(([l]) => words.every((w) => l.toLowerCase().includes(w)))
  const run = (i: number) => { if (!list[i]) return; S().set({ dialog: 'none' }); list[i][2]() }
  return (
    <Dialog title="Do anything" onClose={() => S().set({ dialog: 'none' })}>
      <input className="cmd" autoFocus aria-label="Find an action" placeholder="Try “sign” or “page numbers”" value={q} onChange={(e) => { setQ(e.target.value); setAt(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt((at + 1) % Math.max(1, list.length)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt((at - 1 + list.length) % Math.max(1, list.length)) }
          if (e.key === 'Enter') { e.preventDefault(); run(at) }
        }} />
      <ul className="cmds">{list.map(([l, k], i) => <li key={l}><button className={i === at ? 'on' : ''} ref={(el) => { if (i === at) el?.scrollIntoView({ block: 'nearest' }) }} onPointerMove={() => setAt(i)} onClick={() => run(i)}>{l}{k && <kbd>{k}</kbd>}</button></li>)}</ul>
      {!list.length && <p className="tip">No action matches that.</p>}
    </Dialog>
  )
}
