import { tr } from './lib/i18n'
import { useEffect, useRef, useState } from 'react'
import { S, selected, setZoom, useStore } from './store'
import { addPagesFrom, onAskPassword, openFiles, placeAt, startJob } from './lib/actions'
import { imageData } from './lib/importer'
import { saveDoc } from './lib/persist'
import { cssFont } from './lib/text'
import { uid } from './lib/geom'
import type { Obj } from './types'
import { TOOLS } from './components/tools'
import { Landing } from './components/Landing'
import { TopBar } from './components/TopBar'
import { ToolTray } from './components/ToolTray'
import { PageStrip } from './components/PageStrip'
import { Stage } from './components/Stage'
import { Inspector } from './components/Inspector'
import { SignDialog } from './components/SignDialog'
import { ExportDialog } from './components/ExportDialog'
import { Commands } from './components/Commands'
import { TapWheel } from './components/TapWheel'
import { Dialog } from './components/Dialog'
import { SettingsDialog } from './components/SettingsDialog'

for (const bold of [false, true]) document.fonts.load(cssFont({ font: 'hand', size: 20, bold, italic: false }))

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]), textarea, select') || t.isContentEditable)
let clip: Obj | null = null

function onKey(e: KeyboardEvent) {
  const s = S(), mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
  if (!s.doc.pages.length || s.busy) return
  const stop = () => e.preventDefault()
  if (mod && k === 'k') { stop(); return s.set({ dialog: s.dialog === 'commands' ? 'none' : 'commands' }) }
  if (s.dialog !== 'none' || document.querySelector('dialog[open]')) return
  if (mod && k === 's') { stop(); return startJob('save') }
  if (mod && k === 'f') { stop(); return s.set({ panel: 'find', sel: null }) }
  if (mod && (k === '=' || k === '+')) { stop(); return setZoom(s.zoom * 1.2) }
  if (mod && k === '-') { stop(); return setZoom(s.zoom / 1.2) }
  if (typing(e.target)) return
  if (mod && k === 'z') { stop(); return e.shiftKey ? s.redo() : s.undo() }
  if (mod && k === 'y') { stop(); return s.redo() }
  const o = selected(s)
  if (mod && k === 'c' && o) { clip = o; return }
  if (mod && (k === 'v' || k === 'd')) {
    const from = k === 'd' ? o : clip, page = s.sel?.page ?? s.current
    if (!from || !page) return
    stop()
    const c = { ...from, id: uid(), x: from.x + 12, y: from.y + 12 } as Obj
    if (c.type === 'text') delete c.cover
    s.add(page, c)
    clip = k === 'v' ? c : clip
    return s.set({ sel: { page, id: c.id }, tool: 'select' })
  }
  if (mod || e.altKey) return
  if (k === 'escape') return s.wheel ? s.set({ wheel: null }) : s.sel ? s.set({ sel: null }) : s.setTool('select')
  if (o && s.sel) {
    if (k === 'delete' || k === 'backspace') { stop(); return s.remove(s.sel.page, o.id) }
    if (k === 'enter' && o.type === 'text') { stop(); return s.set({ editing: o.id }) }
    const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k]
    if (d) { stop(); const n = e.shiftKey ? 10 : 1; return s.patch(s.sel.page, o.id, { x: o.x + d[0] * n, y: o.y + d[1] * n }, `nudge:${o.id}`) }
  }
  if (k === '?') return s.set({ dialog: 'keys' })
  if (k === 'q') return openWheelAtPointer()
  const t = TOOLS.find((x) => x.key.toLowerCase() === k)
  if (t) { stop(); s.setTool(t.id) }
}

let pointer = { x: 0, y: 0 }
function openWheelAtPointer() {
  // Reuse the page's own right-click handling, which knows where on the page this is.
  document.elementFromPoint(pointer.x, pointer.y)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: pointer.x, clientY: pointer.y }))
}

export default function App() {
  const open = useStore((s) => s.doc.pages.length > 0), doc = useStore((s) => s.doc), name = useStore((s) => s.name)
  const dialog = useStore((s) => s.dialog), theme = useStore((s) => s.theme), language = useStore((s) => s.language), docId = useStore((s) => s.docId), wheel = useStore((s) => s.wheel)
  const [drag, setDrag] = useState(false)

  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const t = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme
      document.documentElement.dataset.theme = t
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#07070f' : '#f5f5fa')
    }
    localStorage.setItem('1tap.theme', theme)
    apply()
    dark.addEventListener('change', apply)
    return () => dark.removeEventListener('change', apply)
  }, [theme])
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => saveDoc(docId, name, doc).catch((e) => {
      console.warn(e)
      if (!sessionStorage.getItem('1tap.nosave')) { sessionStorage.setItem('1tap.nosave', '1'); S().toast(tr('This document can’t be kept between visits: the browser has no room for it. Export before you leave.'), true) }
    }), 1200)
    return () => clearTimeout(t)
  }, [open, docId, doc, name])
  useEffect(() => {
    const move = (e: PointerEvent) => { pointer = { x: e.clientX, y: e.clientY } }
    const paste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith('image/') || x.type === 'application/pdf')
      if (!f.length || typing(e.target)) return
      if (!S().doc.pages.length) openFiles(f)
      else if (f[0].type === 'application/pdf') addPagesFrom(f)
      else pasteImage(f[0])
    }
    window.addEventListener('keydown', onKey); window.addEventListener('pointermove', move); window.addEventListener('paste', paste)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointermove', move); window.removeEventListener('paste', paste) }
  }, [])

  const files = (e: React.DragEvent) => e.dataTransfer.types.includes('Files')
  return (
    // A new key redraws everything in the new language; the document lives in the store and is untouched.
    <div key={language} className="app" onDragOver={(e) => { if (files(e)) { e.preventDefault(); setDrag(true) } }}
      onDragLeave={(e) => { if (!e.relatedTarget) setDrag(false) }}
      onDrop={(e) => {
        if (!files(e)) return
        e.preventDefault(); setDrag(false)
        const f = [...e.dataTransfer.files]
        if (open) addPagesFrom(f); else openFiles(f)
      }}>
      {open ? <>
        <TopBar />
        <main className="desk"><ToolTray /><PageStrip /><Stage /><Inspector /></main>
        {wheel && <TapWheel />}
        {dialog === 'sign' && <SignDialog />}
        {dialog === 'export' && <ExportDialog />}
        {dialog === 'commands' && <Commands />}
        {dialog === 'keys' && <Keys />}
      </> : <Landing />}
      {dialog === 'settings' && <SettingsDialog />}
      {drag && <div className="drop-veil"><p>{open ? tr('Drop to add these pages') : tr('Drop it to open')}</p></div>}
      <PasswordPrompt />
      <Busy />
      <Toasts />
    </div>
  )
}

async function pasteImage(f: File) {
  try {
    const { url, w, h } = await imageData(f), s = S(), p = s.doc.pages.find((q) => q.id === s.current) ?? s.doc.pages[0]
    s.pref('image', { src: url, w, h })
    placeAt('image', p.id, { x: p.W / 2, y: p.H / 2 })
  } catch (e) { S().toast((e as Error).message, true) }
}

function Busy() {
  const busy = useStore((s) => s.busy)
  return busy ? <div className="busy" role="status"><div className="busy-card"><span className="ring" /><p>{busy}</p></div></div> : null
}
function Toasts() {
  const toasts = useStore((s) => s.toasts)
  return <div className="toasts" role="status">{toasts.map((t) => <p key={t.id} className={t.bad ? 'bad' : ''}>{t.text}</p>)}</div>
}

function Keys() {
  return (
    <Dialog title={tr('Keyboard shortcuts')} onClose={() => S().set({ dialog: 'none' })}>
      <dl className="keys">
        {[...TOOLS.map((t) => [t.label, t.key]), ['Tap wheel', 'Q'], ['Find any action', 'Ctrl K'], ['Find text', 'Ctrl F'], ['Export', 'Ctrl S'], ['Undo', 'Ctrl Z'], ['Redo', 'Ctrl Shift Z'], ['Duplicate', 'Ctrl D'], ['Nudge', 'Arrows'], ['Zoom', 'Ctrl + / −']]
          .map(([l, k]) => <div key={l}><dt>{tr(l)}</dt><dd><kbd>{tr(k)}</kbd></dd></div>)}
      </dl>
    </Dialog>
  )
}

function PasswordPrompt() {
  const [ask, setAsk] = useState<{ file: string; retry: boolean; done: (p: string | null) => void } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => onAskPassword(setAsk), [])
  if (!ask) return null
  const finish = (p: string | null) => { setAsk(null); ask.done(p) }
  return (
    <Dialog title={tr('This PDF is locked')} onClose={() => finish(null)}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); finish(input.current!.value) }}>
        <label className="fld">{tr('Password for {file}', { file: ask.file })}<input ref={input} type="password" autoComplete="off" autoFocus /></label>
        {ask.retry && <p className="error">{tr('That password didn’t open it. Try again.')}</p>}
        <div className="row end"><button type="button" className="btn" onClick={() => finish(null)}>{tr('Cancel')}</button><button className="btn primary">{tr('Unlock')}</button></div>
      </form>
    </Dialog>
  )
}
