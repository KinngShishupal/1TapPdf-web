import { tr } from '../lib/i18n'
import { IoAdd, IoAlbumsOutline, IoApps, IoArrowRedo, IoArrowUndo, IoChevronBack, IoLayersOutline, IoPrintOutline, IoRemove, IoSaveOutline, IoSearch, IoSettingsOutline } from 'react-icons/io5'
import { S, setZoom, useStore } from '../store'
import { closeDoc, fitZoom, printDoc, startJob } from '../lib/actions'
import { Wordmark } from './Landing'

export function TopBar() {
  const name = useStore((s) => s.name), zoom = useStore((s) => s.zoom), panel = useStore((s) => s.panel)
  const canUndo = useStore((s) => s.past.length > 0), canRedo = useStore((s) => s.future.length > 0), strip = useStore((s) => s.strip)
  const toggle = (p: 'find' | 'decor') => S().set({ panel: panel === p ? 'none' : p, sel: null })
  return (
    <header className="topbar">
      <button className="icon round" aria-label={tr('Back to home')} title={tr('Back to home. This document stays in Recent.')} onClick={closeDoc}><IoChevronBack /></button>
      <span className="brand wide-only"><img src="./logo-64.png" alt="" /><Wordmark /></span>
      <button className={`icon${strip ? ' on' : ''}`} aria-label={tr('Pages')} title={tr('Show or hide pages')} onClick={() => S().set({ strip: !strip })}><IoAlbumsOutline /></button>
      <input className="doc-name" aria-label={tr('File name')} value={name} onChange={(e) => S().set({ name: e.target.value })} />
      <button className="icon" aria-label={tr('Undo')} title={tr('Undo (Ctrl Z)')} disabled={!canUndo} onClick={() => S().undo()}><IoArrowUndo /></button>
      <button className="icon" aria-label={tr('Redo')} title={tr('Redo (Ctrl Shift Z)')} disabled={!canRedo} onClick={() => S().redo()}><IoArrowRedo /></button>
      <div className="zoom wide-only">
        <button className="icon" aria-label={tr('Zoom out')} onClick={() => setZoom(zoom / 1.2)}><IoRemove /></button>
        <button className="pct" title={tr('Fit the page')} onClick={() => setZoom(fitZoom(S().doc.pages.find((p) => p.id === S().current) ?? S().doc.pages[0], Math.abs(zoom - fitZoom(S().doc.pages[0])) < 0.01))}>{Math.round(zoom * 100)}%</button>
        <button className="icon" aria-label={tr('Zoom in')} onClick={() => setZoom(zoom * 1.2)}><IoAdd /></button>
      </div>
      <span className="gap" />
      <button className="icon wide-only" aria-label={tr('All actions')} title={tr('Find any action (Ctrl K)')} onClick={() => S().set({ dialog: 'commands' })}><IoApps /></button>
      <button className={`icon${panel === 'find' ? ' on' : ''}`} aria-label={tr('Find')} title={tr('Find text and private details (Ctrl F)')} onClick={() => toggle('find')}><IoSearch /></button>
      <button className={`icon${panel === 'decor' ? ' on' : ''}`} aria-label={tr('Page numbers, watermark, header')} title={tr('Page numbers, watermark, header')} onClick={() => toggle('decor')}><IoLayersOutline /></button>
      <button className="icon wide-only" aria-label={tr('Print')} title={tr('Print')} onClick={printDoc}><IoPrintOutline /></button>
      <button className="icon wide-only" aria-label={tr('Settings')} title={tr('Settings')} onClick={() => S().set({ dialog: 'settings' })}><IoSettingsOutline /></button>
      <button className="btn primary" aria-label={tr('Export')} onClick={() => startJob('save')}><IoSaveOutline /><span className="wide-only">{tr('Export')}</span></button>
    </header>
  )
}
