import { useEffect, useState } from 'react'
import { FilePlus2, Files, Highlighter, ImagePlus, ScanEye, Signature, TextCursorInput, type LucideIcon } from 'lucide-react'
import { PDF_OR_IMAGE, openBlank, openFiles, openSample, pickFiles, resume } from '../lib/actions'
import { peekSession, type Session } from '../lib/persist'
import type { Tool } from '../types'

const STARTS: { label: string; note: string; icon: LucideIcon; tool: Tool; accept?: string; find?: boolean }[] = [
  { label: 'Edit text', note: 'Tap a line, type over it', icon: TextCursorInput, tool: 'edit' },
  { label: 'Sign', note: 'Draw, type or scan it', icon: Signature, tool: 'sign' },
  { label: 'Merge', note: 'Pick several files at once', icon: Files, tool: 'select' },
  { label: 'Mark up', note: 'Highlight, draw, comment', icon: Highlighter, tool: 'mark' },
  { label: 'Redact', note: 'Remove private details', icon: ScanEye, tool: 'redact' },
  { label: 'Pictures to PDF', note: 'JPG, PNG, WebP', icon: ImagePlus, tool: 'select', accept: 'image/*' },
]

export function Landing() {
  const [last, setLast] = useState<Session>()
  useEffect(() => { peekSession().then(setLast) }, [])
  const start = async (accept = PDF_OR_IMAGE, tool: Tool = 'select') => openFiles(await pickFiles(accept), tool)
  return (
    <main className="landing">
      <div className="ruler top" aria-hidden>{Array.from({ length: 30 }, (_, i) => <span key={i}>{i}</span>)}</div>
      <div className="ruler side" aria-hidden>{Array.from({ length: 20 }, (_, i) => <span key={i}>{i}</span>)}</div>
      <header className="brand-row"><Logo /><button className="ghost" onClick={openBlank}><FilePlus2 /> Blank page</button></header>
      <section className="hero">
        <div className="pitch">
          <h1>Put a PDF on the mat. Change anything.</h1>
          <p>Edit, sign, fill, merge and redact. Your files are opened in this browser and never uploaded.</p>
        </div>
        <button className="drop-sheet" onClick={() => start()}>
          <span className="cutline" />
          <strong>Open a PDF</strong>
          <span>or drop one anywhere on the mat</span>
          <span className="fold" />
        </button>
      </section>
      <nav className="offcuts" aria-label="Start with a task">
        {STARTS.map((s) => (
          <button key={s.label} onClick={() => start(s.accept, s.tool)}><s.icon /><strong>{s.label}</strong><span>{s.note}</span></button>
        ))}
      </nav>
      <footer>
        {last && last.pages > 0 && <button className="resume" onClick={resume}>Carry on with <b>{last.name}</b>, {last.pages} {last.pages === 1 ? 'page' : 'pages'}</button>}
        <button className="ghost" onClick={openSample}>Try it on a sample agreement</button>
      </footer>
    </main>
  )
}

export const Logo = () => (
  <span className="logo"><svg viewBox="0 0 32 32" aria-hidden><path d="M6 3h13l7 7v19H6z" fill="#ffd60a" /><path d="M19 3v7h7z" fill="#101614" /><path d="M13 15.5l4-2.5v12" fill="none" stroke="#101614" strokeWidth="3.2" /></svg>1TapPdf</span>
)
