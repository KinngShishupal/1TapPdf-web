import { Command, Download, FileStack, Minus, PanelLeft, Plus, Printer, Redo2, Search, Undo2, X } from 'lucide-react'
import { S, setZoom, useStore, type Mat } from '../store'
import { closeDoc, fitZoom, printDoc } from '../lib/actions'
import { Logo } from './Landing'

const MATS: Mat[] = ['green', 'blue', 'rose', 'night']
export function TopBar() {
  const name = useStore((s) => s.name), zoom = useStore((s) => s.zoom), panel = useStore((s) => s.panel), mat = useStore((s) => s.mat)
  const canUndo = useStore((s) => s.past.length > 0), canRedo = useStore((s) => s.future.length > 0), strip = useStore((s) => s.strip)
  const toggle = (p: 'find' | 'decor') => S().set({ panel: panel === p ? 'none' : p, sel: null })
  return (
    <header className="topbar">
      <button className="icon home" aria-label="Close document" title="Close document. It stays saved here so you can carry on later." onClick={closeDoc}><X /></button>
      <span className="wide-only"><Logo /></span>
      <button className={`icon${strip ? ' on' : ''}`} aria-label="Pages" title="Show or hide pages" onClick={() => S().set({ strip: !strip })}><PanelLeft /></button>
      <input className="doc-name" aria-label="File name" value={name} onChange={(e) => S().set({ name: e.target.value })} />
      <button className="icon" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!canUndo} onClick={() => S().undo()}><Undo2 /></button>
      <button className="icon" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!canRedo} onClick={() => S().redo()}><Redo2 /></button>
      <div className="zoom wide-only">
        <button className="icon" aria-label="Zoom out" onClick={() => setZoom(zoom / 1.2)}><Minus /></button>
        <button className="pct" title="Fit the page" onClick={() => setZoom(fitZoom(S().doc.pages.find((p) => p.id === S().current) ?? S().doc.pages[0], Math.abs(zoom - fitZoom(S().doc.pages[0])) < 0.01))}>{Math.round(zoom * 100)}%</button>
        <button className="icon" aria-label="Zoom in" onClick={() => setZoom(zoom * 1.2)}><Plus /></button>
      </div>
      <span className="gap" />
      <div className="mats wide-only" role="group" aria-label="Mat colour">{MATS.map((m) => <button key={m} aria-label={`${m} mat`} aria-pressed={m === mat} data-swatch={m} onClick={() => S().set({ mat: m })} />)}</div>
      <button className="icon wide-only" aria-label="All actions" title="Find any action (Ctrl K)" onClick={() => S().set({ dialog: 'commands' })}><Command /></button>
      <button className={`icon${panel === 'find' ? ' on' : ''}`} aria-label="Find" title="Find text and private details (Ctrl F)" onClick={() => toggle('find')}><Search /></button>
      <button className={`icon${panel === 'decor' ? ' on' : ''}`} aria-label="Page numbers, watermark, header" title="Page numbers, watermark, header" onClick={() => toggle('decor')}><FileStack /></button>
      <button className="icon wide-only" aria-label="Print" title="Print" onClick={printDoc}><Printer /></button>
      <button className="btn primary" onClick={() => S().set({ dialog: 'export', editing: null })}><Download /> Export</button>
    </header>
  )
}
