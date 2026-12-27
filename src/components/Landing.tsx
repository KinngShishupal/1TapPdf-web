import { tr, pagesText, locale } from '../lib/i18n'
import { useEffect, useState, type CSSProperties } from 'react'
import { IoDocumentOutline, IoFolderOpen, IoFolderOpenOutline, IoPencil, IoSettingsOutline, IoSparkles, IoTrashOutline } from 'react-icons/io5'
import { S } from '../store'
import { PDF_OR_IMAGE, formatBytes, openBlank, openFiles, openSample, openSaved, pickFiles } from '../lib/actions'
import { listDocs, removeDoc, type Saved } from '../lib/persist'
import { Badge, KIT, type KitKey } from './kit'

const START: Partial<Record<KitKey, () => Promise<unknown>>> = {
  edit: async () => openFiles(await pickFiles(PDF_OR_IMAGE), { tool: 'edit' }),
  sign: async () => openFiles(await pickFiles(PDF_OR_IMAGE), { tool: 'sign' }),
  merge: async () => {
    const files = await pickFiles(PDF_OR_IMAGE)
    await openFiles(files, { name: 'Merged' })
    if (files.length && S().doc.pages.length) {
      S().set({ strip: true })
      S().toast(files.length > 1 ? tr('Drag pages on the left to reorder them, then export.') : tr('Use “Add file” on the left to add the next PDF or photo.'))
    }
  },
  compress: async () => openFiles(await pickFiles(PDF_OR_IMAGE, false), { job: 'compress' }),
  convert: async () => openFiles(await pickFiles(PDF_OR_IMAGE), { job: 'convert' }),
  split: async () => openFiles(await pickFiles(PDF_OR_IMAGE, false), { job: 'split' }),
}
const when = (t: number) => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5)
  return days === 0 ? tr('Today') : days === 1 ? tr('Yesterday') : new Date(t).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: days > 300 ? 'numeric' : undefined })
}

export function Landing() {
  const [docs, setDocs] = useState<Saved[]>([]), [ask, setAsk] = useState<string | null>(null)
  useEffect(() => { listDocs().then(setDocs).catch(console.warn) }, [])
  return (
    <div className="home">
      <header className="home-top">
        <div className="brand"><img src="./logo-192.png" alt="" /><div><Wordmark as="h1" /><p>{tr('Every PDF tool, one tap away')}</p></div></div>
        <div className="home-acts">
          {docs.length > 0 && <a className="stat" href="#recent" onClick={(e) => { e.preventDefault(); document.getElementById('recent')?.scrollIntoView({ behavior: 'smooth' }) }}><IoFolderOpen /> {docs.length} · {formatBytes(docs.reduce((n, d) => n + d.size, 0))}</a>}
          <button className="icon round" aria-label={tr('Settings')} title={tr('Settings')} onClick={() => S().set({ dialog: 'settings' })}><IoSettingsOutline /></button>
        </div>
      </header>
      <main className="home-body">
                  <div className="open-hero">
            <div className="stack-art" aria-hidden><i /><i /><i><b /><b /><b /><b /><em><IoPencil /></em></i></div>
            <div className="open-text">
              <h2>{tr('Edit any PDF')}</h2>
              <p>{tr('Change text, mark up, crop and rearrange pages. Your original stays untouched.')}</p>
              <button className="btn primary big" onClick={async () => openFiles(await pickFiles(PDF_OR_IMAGE))}><IoFolderOpenOutline /> {tr('Choose from device')}</button>
              <p className="small-note wide-only">{tr('or drop a file anywhere on this page')}</p>
            </div>
          </div>
        <h2 className="overline">{tr('Toolkit')}</h2>
        <nav className="tiles" aria-label={tr('Toolkit')}>
          {(Object.keys(START) as KitKey[]).map((k) => (
            <button key={k} style={{ '--tone': KIT[k].colors[0] } as CSSProperties} onClick={START[k]}><Badge kit={k} size={46} /><span><strong>{tr(KIT[k].title)}</strong><small>{tr(KIT[k].tagline)}</small></span></button>
          ))}
        </nav>
        <div className="overline-row" id="recent"><h2 className="overline">{tr('Recent')}</h2>
          <div><button className="btn small" onClick={openBlank}><IoDocumentOutline /> {tr('Blank page')}</button><button className="btn small" onClick={openSample}><IoSparkles /> {tr('Try a sample')}</button></div>
        </div>
        {docs.length === 0 ? <div className="empty"><IoSparkles /><p>{tr('Your documents land here. Open a PDF or pick a tool to get started.')}</p></div> : (
          <ul className="docs">{docs.map((d) => (
            <li key={d.id}>
              <button className="doc" onClick={() => openSaved(d.id)}>
                {d.thumb ? <img src={d.thumb} alt="" /> : <Badge kit="edit" size={48} />}
                <span><strong>{d.name || tr('Untitled')}</strong><small>{[pagesText(d.pages), d.size && formatBytes(d.size), when(d.savedAt)].filter(Boolean).join(' · ')}</small></span>
              </button>
              {ask === d.id ? <span className="ask"><button className="btn small" onClick={() => setAsk(null)}>{tr('Keep')}</button><button className="btn small danger" autoFocus onClick={async () => { setDocs(await removeDoc(d.id)); setAsk(null) }}>{tr('Delete')}</button></span>
                : <button className="icon" aria-label={tr('Delete {name}', { name: d.name })} title={tr('Delete from this browser')} onClick={() => setAsk(d.id)}><IoTrashOutline /></button>}
            </li>
          ))}</ul>
        )}
        <p className="home-foot">{tr('Files stay in this browser. Nothing is uploaded.')}</p>
      </main>
    </div>
  )
}

export const Wordmark = ({ as: T = 'span' }: { as?: 'span' | 'h1' }) => <T className="wordmark">1Tap<span>PDF</span></T>
