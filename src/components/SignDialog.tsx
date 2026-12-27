import { tr } from '../lib/i18n'
import { useEffect, useRef, useState } from 'react'
import { IoTrashOutline } from 'react-icons/io5'
import { S } from '../store'
import { busy, pickFiles } from '../lib/actions'
import { imageData } from '../lib/importer'
import { Dialog } from './Dialog'
import { Colors, Pick } from './Inspector'

type Sig = { src: string; w: number; h: number }
const KEY = '1tap.signatures'
const load = (): Sig[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return [] } }
const FACES = ['"Homemade Apple"', '"Dancing Script"', 'Caveat']

/** Crop to the ink; optionally turn light paper transparent first. */
function trim(c: HTMLCanvasElement, paper = false): Sig | null {
  const g = c.getContext('2d')!, d = g.getImageData(0, 0, c.width, c.height), p = d.data
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4
    if (paper) {
      const l = (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11)
      p[i + 3] = Math.round((p[i + 3] * Math.max(0, Math.min(1, (190 - l) / 70))))
    }
    if (p[i + 3] > 12) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  }
  if (x1 < 0) return null
  if (paper) g.putImageData(d, 0, 0)
  const o = document.createElement('canvas')
  o.width = x1 - x0 + 9; o.height = y1 - y0 + 9
  o.getContext('2d')!.drawImage(c, 4 - x0, 4 - y0)
  return { src: o.toDataURL('image/png'), w: o.width, h: o.height }
}

export function SignDialog() {
  const [mode, setMode] = useState<'draw' | 'type' | 'photo'>('draw'), [saved, setSaved] = useState(load)
  const [color, setColor] = useState('#111827'), [name, setName] = useState(''), [face, setFace] = useState(FACES[0]), [photo, setPhoto] = useState<Sig | null>(null)
  const [keep, setKeep] = useState(true)
  const pad = useRef<HTMLCanvasElement>(null), strokes = useRef<{ x: number; y: number }[][]>([]), [inked, setInked] = useState(false)

  const paint = () => {
    const c = pad.current
    if (!c) return
    const g = c.getContext('2d')!
    g.clearRect(0, 0, c.width, c.height)
    g.strokeStyle = g.fillStyle = color; g.lineCap = g.lineJoin = 'round'
    for (const raw of strokes.current) {
      const s = [raw[0], ...raw, raw[raw.length - 1]]
      if (raw.length < 2) { g.beginPath(); g.arc(s[0].x, s[0].y, 4, 0, 7); g.fill(); continue }
      // Faster strokes run thinner, the way a pen does.
      let w = 6
      for (let i = 1; i < s.length - 1; i++) {
        const v = Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y)
        w += (Math.max(2.6, 8 - v * 0.14) - w) * 0.35
        g.lineWidth = w
        g.beginPath(); g.moveTo((s[i - 1].x + s[i].x) / 2, (s[i - 1].y + s[i].y) / 2)
        g.quadraticCurveTo(s[i].x, s[i].y, (s[i].x + s[i + 1].x) / 2, (s[i].y + s[i + 1].y) / 2); g.stroke()
      }
    }
  }
  useEffect(paint)
  const at = (e: React.PointerEvent) => {
    const r = pad.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * 1200, y: ((e.clientY - r.top) / r.height) * 440 }
  }
  const use = (s: Sig, store = false) => {
    if (store) {
      const next = [s, ...saved].slice(0, 6)
      try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { S().toast(tr('No room to keep this signature for next time.'), true) }
    }
    S().setTool('sign')
    S().pref('sign', s)
    S().set({ dialog: 'none', panel: 'none' })
  }
  const done = async () => {
    let s: Sig | null = photo
    if (mode === 'draw') s = trim(pad.current!)
    if (mode === 'type') {
      await document.fonts.load(`600 120px ${face}`, name)
      const c = document.createElement('canvas'), g = c.getContext('2d')!, f = `${face.includes('Dancing') ? '600 ' : ''}120px ${face}, cursive`
      g.font = f; c.width = g.measureText(name).width + 160; c.height = 360
      g.font = f; g.fillStyle = color; g.fillText(name, 80, 210)
      s = trim(c)
    }
    if (s) use(s, keep)
  }
  const fromPhoto = async () => {
    const [f] = await pickFiles('image/*', false)
    if (!f) return
    await busy(tr('Lifting the ink off the paper'), async () => {
      const { url, w, h } = await imageData(f, 1400), i = new Image()
      i.src = url; await i.decode()
      const c = document.createElement('canvas')
      c.width = w; c.height = h; c.getContext('2d')!.drawImage(i, 0, 0)
      const s = trim(c, true)
      if (!s) throw new Error(tr('No dark ink found in that picture.'))
      setPhoto(s)
    })
  }
  const ready = mode === 'draw' ? inked : mode === 'type' ? !!name.trim() : !!photo
  return (
    <Dialog title={tr('Sign PDF')} note={tr('Draw once, sign anything')} kit="sign" wide onClose={() => S().set({ dialog: 'none', ...(S().prefs.sign ? {} : { tool: 'select' }) })}>
      <div className="stack">
        {saved.length > 0 && <div className="saved">{saved.map((s, i) => (
          <div key={i}><button aria-label={tr('Use saved signature {n}', { n: i + 1 })} onClick={() => use(s)}><img src={s.src} alt="" /></button>
            <button className="icon" aria-label={tr('Forget saved signature {n}', { n: i + 1 })} onClick={() => { const n = saved.filter((_, j) => j !== i); setSaved(n); localStorage.setItem(KEY, JSON.stringify(n)) }}><IoTrashOutline /></button></div>
        ))}</div>}
        <Pick label={tr('Method')} value={mode} onChange={setMode} options={[['draw', tr('Draw')], ['type', tr('Type')], ['photo', tr('From a photo')]]} />
        {mode === 'draw' && <div className="pad">
          <canvas ref={pad} width={1200} height={440} aria-label={tr('Draw your signature here')}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); strokes.current.push([at(e)]); setInked(true); paint() }}
            onPointerMove={(e) => { if (e.buttons && strokes.current.length) { strokes.current.at(-1)!.push(at(e)); paint() } }} />
          {inked ? <button className="btn small" onClick={() => { strokes.current = []; setInked(false); paint() }}>{tr('Clear')}</button> : <span>{tr('Sign here')}</span>}
        </div>}
        {mode === 'type' && <>
          <label className="fld">{tr('Your name')}<input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
          <div className="faces">{FACES.map((f) => <button key={f} aria-pressed={face === f} style={{ fontFamily: `${f}, cursive`, color }} onClick={() => setFace(f)}>{name || tr('Your name')}</button>)}</div>
        </>}
        {mode === 'photo' && <div className="pad photo">{photo && <img src={photo.src} alt={tr('Your signature')} />}<button className="btn" onClick={fromPhoto}>{photo ? tr('Choose another photo') : tr('Choose a photo')}</button>{!photo && <span className="tip">{tr('Dark ink on white paper works best. The paper is made see-through.')}</span>}</div>}
        {mode !== 'photo' && <Colors value={color} list={['#111827', '#1d4ed8', '#b91c1c', '#047857']} onChange={(c) => c && setColor(c)} />}
        <div className="row end">
          <label className="check grow"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> {tr('Keep on this device')}</label>
          <button className="btn primary" disabled={!ready} onClick={done}>{tr('Use signature')}</button>
        </div>
      </div>
    </Dialog>
  )
}
