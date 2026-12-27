import { tr } from '../lib/i18n'
import { useEffect, useState, type ReactNode } from 'react'
import { IoAlbumsOutline, IoArrowDownOutline, IoArrowUpOutline, IoClose, IoCopyOutline, IoRefreshOutline, IoTrashOutline } from 'react-icons/io5'
import { S, selected, useStore } from '../store'
import type { Decor, FontKey, Obj, TextObj } from '../types'
import { chooseImage, find, hitRect, markHits, type Hit } from '../lib/actions'
import { canUseLocal, faceLabel, faces, familyName, loadLocal, missingChars } from '../lib/faces'
import { FAMILY } from '../lib/text'
import { uid } from '../lib/geom'
import { goTo } from './PageStrip'
import { toolInfo } from './tools'

const INKS = ['#111827', '#2563eb', '#dc2626', '#059669', '#f59e0b', '#ffffff']
const LIGHTS = ['#fde047', '#86efac', '#93c5fd', '#f9a8d4', '#fdba74']
const FONTS: [FontKey, string][] = [['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono'], ['hand', 'Handwriting']]

export function Inspector() {
  const panel = useStore((s) => s.panel), o = useStore(selected), tool = useStore((s) => s.tool)
  const idle = panel === 'none' && !o && (tool === 'select' || tool === 'edit' || tool === 'crop' || tool === 'link' || tool === 'note' || tool === 'redact')
  return (
    <aside className={`inspector${idle ? ' idle' : ''}`} aria-label={tr('Options')}>
      {panel === 'find' ? <FindPanel /> : panel === 'decor' ? <DecorPanel /> : o ? <ObjectPanel o={o} /> : tool === 'select' || tool === 'crop' ? <PagePanel /> : <ToolPanel />}
    </aside>
  )
}

const Head = ({ children, close }: { children: ReactNode; close?: () => void }) => (
  <header><h2>{children}</h2>{close && <button className="icon" aria-label={tr('Close')} onClick={close}><IoClose /></button>}</header>
)
export function Colors({ value, onChange, list = INKS, none }: { value: string | null; onChange: (c: string | null) => void; list?: string[]; none?: string }) {
  return (
    <div className="colors">
      {none && <button className="swatch none" aria-label={none} title={none} aria-pressed={value === null} onClick={() => onChange(null)} />}
      {list.map((c) => <button key={c} className="swatch" style={{ background: c }} aria-label={c} aria-pressed={value === c} onClick={() => onChange(c)} />)}
      <label className={`swatch custom${value && !list.includes(value) ? ' on' : ''}`} style={value && !list.includes(value) ? { background: value } : undefined} title={tr('Any colour')}>
        <input type="color" aria-label={tr('Any colour')} value={value ?? '#111827'} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  )
}
const Slider = ({ label, value, min, max, step = 1, unit = '', onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (n: number) => void }) => (
  <label className="fld"><span className="split">{label}<output>{Math.round(value * 10) / 10}{unit}</output></span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} /></label>
)
export function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, ReactNode][]; onChange: (v: T) => void }) {
  return <div className="pick" role="group" aria-label={label}>{options.map(([v, l]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>
}

type TextStyle = { font: FontKey; size: number; color: string; bold: boolean; italic: boolean; face?: string; fontPicked?: boolean }
function TextStyleFields({ v, set, own }: { v: TextStyle; set: (p: Partial<TextStyle>) => void; own?: boolean }) {
  // One entry per font and style, though a PDF may carry several partial copies.
  const real = own ? [...new Map([...faces.values()].map((f) => [faceLabel(f), f])).values()] : []
  const cur = v.face ? faces.get(v.face) : undefined
  if (cur) real.splice(real.findIndex((f) => faceLabel(f) === faceLabel(cur)), 1, cur)
  const style = (p: { bold?: boolean; italic?: boolean }) => {
    const bold = p.bold ?? v.bold, italic = p.italic ?? v.italic
    if (!cur) return set({ bold, italic })
    const other = [...faces.values()].find((f) => familyName(f.name) === familyName(cur.name) && f.bold === bold && f.italic === italic)
    if (!other) S().toast(tr('This PDF has no {font}, so the closest standard font is used.', { font: faceLabel({ ...cur, bold, italic }) }))
    set({ bold, italic, face: other?.id })
  }
  return <>
    <label className="fld">{tr('Font')}<select value={cur ? cur.id : v.font} onChange={(e) => {
      const f = faces.get(e.target.value)
      set(f ? { face: f.id, bold: f.bold, italic: f.italic } : { face: undefined, fontPicked: true, font: e.target.value as FontKey })
    }}>
      {real.length > 0 && <optgroup label={tr('From this PDF')}>{real.map((f) => <option key={f.id} value={f.id}>{faceLabel(f)}</option>)}</optgroup>}
      <optgroup label={tr('Standard')}>{FONTS.map(([k, l]) => <option key={k} value={k} style={{ fontFamily: FAMILY[k] }}>{tr(l)}</option>)}</optgroup>
    </select></label>
    <div className="row">
      <label className="fld grow">{tr('Size')}<input type="number" min={4} max={400} value={v.size} onChange={(e) => +e.target.value >= 1 && set({ size: Math.min(400, +e.target.value) })} /></label>
      <button className="icon tog" aria-label={tr('Bold')} aria-pressed={v.bold} onClick={() => style({ bold: !v.bold })}><b>B</b></button>
      <button className="icon tog" aria-label={tr('Italic')} aria-pressed={v.italic} disabled={!cur && v.font === 'hand'} onClick={() => style({ italic: !v.italic })}><i>I</i></button>
    </div>
    <Colors value={v.color} onChange={(c) => c && set({ color: c })} />
  </>
}

const STANDARD = /^(arial|helvetica|times|times new roman|courier|courier new)$/i
/** Say so when the PDF's copy of a font can't write what was typed, and offer the full one. */
function FontGap({ o, set }: { o: TextObj; set: (p: Partial<TextObj>) => void }) {
  if (!o.faceName) return null
  const name = familyName(o.faceName), face = o.face ? faces.get(o.face) : undefined
  // Nothing to say once the person has picked a different font themselves.
  if (face ? familyName(face.name) !== name : o.fontPicked || STANDARD.test(name)) return null
  const gap = face ? missingChars(o.text, o.face) : null
  if (gap && !gap.length) return null
  const fetchIt = async () => {
    try {
      const f = await loadLocal(o.faceName!, o.bold, o.italic)
      if (f) set({ face: f.id })
      else S().toast(tr('{font} isn’t installed on this computer, or the browser wasn’t allowed to look.', { font: name }), true)
    } catch (e) { console.warn(e); S().toast(tr('The browser wouldn’t share this computer’s fonts.'), true) }
  }
  return (
    <div className="callout stack">
      <p className="tip">{gap ? tr('This PDF’s copy of {font} doesn’t include {letters}. A similar font fills in.', { font: name, letters: gap.length > 8 ? tr('{letters} and more', { letters: gap.slice(0, 8).join(' ') }) : gap.join(' ') })
        : tr('This PDF names {font} but doesn’t include it, so a similar font is used.', { font: name })}</p>
      {canUseLocal() && <button className="btn" onClick={fetchIt}>{tr('Use {font} from this computer', { font: name })}</button>}
    </div>
  )
}

const NAMES: Record<Obj['type'], string> = {
  text: 'Text', image: 'Picture', ink: 'Drawing', shape: 'Shape', mark: 'Highlight', white: 'Whiteout', redact: 'Redaction', stamp: 'Stamp', tick: 'Tick', note: 'Note', link: 'Link',
}

function ObjectPanel({ o }: { o: Obj }) {
  const sel = useStore((s) => s.sel)!, many = useStore((s) => s.doc.pages.length > 1)
  const set = (p: Partial<Obj>) => S().patch(sel.page, o.id, p, `prop:${o.id}:${Object.keys(p)}:${Math.floor(Date.now() / 1500)}`)
  const order = (front: boolean) => S().edit((d) => {
    const rest = (d.objects[sel.page] ?? []).filter((x) => x.id !== o.id)
    return { ...d, objects: { ...d.objects, [sel.page]: front ? [...rest, o] : [o, ...rest] } }
  })
  const everyPage = () => {
    S().edit((d) => {
      const objects = { ...d.objects }
      for (const p of d.pages) if (p.id !== sel.page) objects[p.id] = [...(objects[p.id] ?? []), { ...o, id: uid(), ...(o.type === 'text' ? { cover: undefined } : {}) } as Obj]
      return { ...d, objects }
    })
    S().toast(tr('Copied to every page, in the same spot.'))
  }
  return <>
    <Head>{o.type === 'image' && o.label === 'signature' ? tr('Signature') : o.type === 'text' && o.cover ? tr('Edited line') : tr(NAMES[o.type])}</Head>
    {o.type === 'text' && <>
      <TextStyleFields v={o} set={set} own />
      <FontGap o={o} set={set} />
      <Pick label={tr('Alignment')} value={o.align} onChange={(align) => set({ align })} options={[['left', tr('Left')], ['center', tr('Centre')], ['right', tr('Right')]]} />
      {o.cover ? <><h3>{tr('Paper colour')}</h3><Colors value={o.cover.color} list={['#ffffff', '#f4f1e8', '#111827']} onChange={(c) => c && set({ cover: { ...o.cover!, color: c } })} /><p className="tip">{tr('The original line is painted over, not erased. Use Redact for anything secret.')}</p></>
        : <><h3>{tr('Background')}</h3><Colors value={o.bg} none={tr('No background')} list={['#ffffff', ...LIGHTS.slice(0, 4)]} onChange={(bg) => set({ bg })} /></>}
    </>}
    {(o.type === 'ink' || o.type === 'shape') && <>
      <Colors value={o.color} list={o.type === 'ink' && o.marker ? LIGHTS : INKS} onChange={(c) => c && set({ color: c })} />
      <Slider label={tr('Thickness')} value={o.width} min={0.5} max={o.type === 'ink' && o.marker ? 40 : 16} step={0.5} unit=" pt" onChange={(width) => set({ width })} />
    </>}
    {o.type === 'shape' && (o.kind === 'rect' || o.kind === 'ellipse') && <><h3>{tr('Fill')}</h3><Colors value={o.fill} none={tr('No fill')} onChange={(fill) => set({ fill })} /></>}
    {o.type === 'mark' && <>
      <Pick label={tr('Style')} value={o.kind} onChange={(kind) => set({ kind, color: kind === 'highlight' ? LIGHTS[0] : '#dc2626' })} options={[['highlight', tr('Highlight')], ['underline', tr('Underline')], ['strike', tr('Strike')]]} />
      <Colors value={o.color} list={o.kind === 'highlight' ? LIGHTS : INKS} onChange={(c) => c && set({ color: c })} />
    </>}
    {(o.type === 'white' || o.type === 'tick' || o.type === 'stamp') && <Colors value={o.color} list={o.type === 'white' ? ['#ffffff', '#f4f1e8', '#111827'] : INKS} onChange={(c) => c && set({ color: c })} />}
    {o.type === 'stamp' && <label className="fld">{tr('Words')}<input value={o.label} maxLength={40} onChange={(e) => set({ label: e.target.value })} /></label>}
    {o.type === 'note' && <label className="fld">{tr('Comment')}<textarea rows={6} autoFocus value={o.text} onChange={(e) => set({ text: e.target.value })} /></label>}
    {o.type === 'link' && <label className="fld">{tr('Web address')}<input type="url" autoFocus placeholder="https://" value={o.url} onChange={(e) => set({ url: e.target.value })}
      onBlur={() => { if (o.url && !/^[a-z][a-z0-9+.-]*:/i.test(o.url)) set({ url: (o.url.includes('@') ? 'mailto:' : 'https://') + o.url }) }} /></label>}
    {o.type === 'redact' && <p className="tip">{tr('When you export, this page is turned into a picture and everything under the box is gone from the file.')}</p>}
    {o.type !== 'redact' && o.type !== 'white' && o.type !== 'link' && o.type !== 'note' && <Slider label={tr('Opacity')} value={Math.round(o.opacity * 100)} min={10} max={100} unit="%" onChange={(n) => set({ opacity: n / 100 })} />}
    <div className="acts">
      <button onClick={() => { const c = { ...o, id: uid(), x: o.x + 12, y: o.y + 12 } as Obj; if (c.type === 'text') delete c.cover; S().add(sel.page, c); S().set({ sel: { page: sel.page, id: c.id } }) }}><IoCopyOutline /> {tr('Duplicate')}</button>
      {many && <button onClick={everyPage}><IoAlbumsOutline /> {tr('Put on every page')}</button>}
      <button onClick={() => order(true)}><IoArrowUpOutline /> {tr('Bring to front')}</button>
      <button onClick={() => order(false)}><IoArrowDownOutline /> {tr('Send to back')}</button>
      <button className="danger" onClick={() => S().remove(sel.page, o.id)}><IoTrashOutline /> {o.type === 'text' && o.cover ? tr('Restore original line') : tr('Delete')}</button>
    </div>
  </>
}

const STAMPS: [string, string][] = [['APPROVED', '#059669'], ['PAID', '#2563eb'], ['DRAFT', '#5d6662'], ['CONFIDENTIAL', '#dc2626'], ['REJECTED', '#dc2626'], ['COPY', '#5d6662']]

function ToolPanel() {
  const tool = useStore((s) => s.tool), p = useStore((s) => s.prefs), { pref } = S(), info = toolInfo(tool)
  return <>
    <Head>{tr(info.label)}</Head>
    <p className="tip">{tr(info.hint)}</p>
    {tool === 'text' && <TextStyleFields v={p.text} set={(v) => pref('text', v)} />}
    {(tool === 'pen' || tool === 'marker') && <>
      <Colors value={p[tool].color} list={tool === 'marker' ? LIGHTS : INKS} onChange={(c) => c && pref(tool, { color: c })} />
      <Slider label={tr('Thickness')} value={p[tool].width} min={0.5} max={tool === 'marker' ? 40 : 16} step={0.5} unit=" pt" onChange={(width) => pref(tool, { width })} />
    </>}
    {tool === 'mark' && <>
      <Pick label={tr('Style')} value={p.mark.kind} onChange={(kind) => pref('mark', { kind, color: kind === 'highlight' ? LIGHTS[0] : '#dc2626' })} options={[['highlight', tr('Highlight')], ['underline', tr('Underline')], ['strike', tr('Strike')]]} />
      <Colors value={p.mark.color} list={p.mark.kind === 'highlight' ? LIGHTS : INKS} onChange={(c) => c && pref('mark', { color: c })} />
    </>}
    {tool === 'shape' && <>
      <Pick label={tr('Shape')} value={p.shape.kind} onChange={(kind) => pref('shape', { kind })} options={[['rect', tr('Box')], ['ellipse', tr('Oval')], ['line', tr('Line')], ['arrow', tr('Arrow')]]} />
      <Colors value={p.shape.color} onChange={(c) => c && pref('shape', { color: c })} />
      <Slider label={tr('Thickness')} value={p.shape.width} min={0.5} max={16} step={0.5} unit=" pt" onChange={(width) => pref('shape', { width })} />
      {(p.shape.kind === 'rect' || p.shape.kind === 'ellipse') && <><h3>{tr('Fill')}</h3><Colors value={p.shape.fill} none={tr('No fill')} onChange={(fill) => pref('shape', { fill })} /></>}
    </>}
    {tool === 'tick' && <>
      <Pick label={tr('Mark')} value={p.tick.kind} onChange={(kind) => pref('tick', { kind })} options={[['check', tr('Tick')], ['cross', tr('Cross')], ['dot', tr('Dot')]]} />
      <Colors value={p.tick.color} onChange={(c) => c && pref('tick', { color: c })} />
    </>}
    {tool === 'stamp' && <>
      <div className="stamps">{STAMPS.map(([label, color]) => <button key={label} style={{ color }} aria-pressed={p.stamp.label === label} onClick={() => pref('stamp', { label, color })}>{label}</button>)}
        <button style={{ color: '#2563eb' }} onClick={() => pref('stamp', { label: new Date().toLocaleDateString(undefined, { dateStyle: 'medium' }), color: '#2563eb' })}>{tr('TODAY’S DATE')}</button></div>
      <label className="fld">{tr('Your own words')}<input value={p.stamp.label} maxLength={40} onChange={(e) => pref('stamp', { label: e.target.value })} /></label>
      <Colors value={p.stamp.color} onChange={(c) => c && pref('stamp', { color: c })} />
    </>}
    {tool === 'white' && <Colors value={p.white} list={['#ffffff', '#f4f1e8', '#111827']} onChange={(c) => c && pref('white', c)} />}
    {tool === 'image' && <>{p.image && <img className="holding" src={p.image.src} alt={tr('Picture to place')} />}<button className="btn" onClick={chooseImage}>{p.image ? tr('Choose another picture') : tr('Choose a picture')}</button></>}
    {tool === 'sign' && <>{p.sign && <img className="holding paper" src={p.sign.src} alt={tr('Signature to place')} />}<button className="btn" onClick={() => S().set({ dialog: 'sign' })}>{p.sign ? tr('Change signature') : tr('Create a signature')}</button></>}
    {tool === 'redact' && <button className="btn" onClick={() => S().set({ panel: 'find' })}>{tr('Find private details for me')}</button>}
  </>
}

function PagePanel() {
  const pages = useStore((s) => s.doc.pages), current = useStore((s) => s.current), picked = useStore((s) => s.picked)
  const i = Math.max(0, pages.findIndex((p) => p.id === current)), p = pages[i], ids = picked.length > 1 ? picked : [p.id]
  const mm = (n: number) => Math.round((n * 25.4) / 72)
  return <>
    <Head>{picked.length > 1 ? tr('{n} pages picked', { n: picked.length }) : tr('Page {n} of {total}', { n: i + 1, total: pages.length })}</Head>
    <p className="tip">{mm(p.crop?.w ?? p.W)} × {mm(p.crop?.h ?? p.H)} mm</p>
    <div className="acts">
      <button onClick={() => S().rotatePages(ids, -90)}><IoRefreshOutline className="mirror" /> {tr('Rotate left')}</button>
      <button onClick={() => S().rotatePages(ids, 90)}><IoRefreshOutline /> {tr('Rotate right')}</button>
      <button onClick={() => S().duplicatePages(ids)}><IoCopyOutline /> {tr('Duplicate')}</button>
      {p.crop && <button onClick={() => S().setPages((ps) => ps.map((q) => (ids.includes(q.id) ? { ...q, crop: null } : q)))}><IoClose /> {tr('Undo crop')}</button>}
      <button className="danger" onClick={() => S().deletePages(ids)}><IoTrashOutline /> {tr('Delete')}</button>
    </div>
    <p className="tip callout"><b>{tr('Right-click or long-press the page')}</b> {tr('for the tap wheel: eight tools around the spot you tapped.')}</p>
  </>
}

function DecorPanel() {
  const d = useStore((s) => s.doc.decor), set = (p: Partial<Decor>) => S().decor(p), w = d.watermark, n = d.numbers
  return <>
    <Head close={() => S().set({ panel: 'none' })}>{tr('On every page')}</Head>
    <h3>{tr('Page numbers')}</h3>
    <label className="check"><input type="checkbox" checked={n.on} onChange={(e) => set({ numbers: { ...n, on: e.target.checked } })} /> {tr('Number the pages')}</label>
    {n.on && <>
      <Pick label={tr('Style')} value={n.format} onChange={(format) => set({ numbers: { ...n, format } })} options={[['n', '1'], ['n/N', '1 / 9'], ['Page n', 'Page 1']]} />
      <div className="row">
        <label className="fld grow">{tr('Position')}<select value={n.pos} onChange={(e) => set({ numbers: { ...n, pos: e.target.value as typeof n.pos } })}>
          {[['bl', tr('Bottom left')], ['bc', tr('Bottom centre')], ['br', tr('Bottom right')], ['tl', tr('Top left')], ['tc', tr('Top centre')], ['tr', tr('Top right')]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="fld num">{tr('Start at')}<input type="number" value={n.start} onChange={(e) => set({ numbers: { ...n, start: Math.round(+e.target.value) || 0 } })} /></label>
      </div>
    </>}
    <h3>{tr('Header and footer')}</h3>
    <label className="fld">{tr('Header')}<input value={d.header} onChange={(e) => set({ header: e.target.value })} /></label>
    <label className="fld">{tr('Footer')}<input value={d.footer} onChange={(e) => set({ footer: e.target.value })} /></label>
    <h3>{tr('Watermark')}</h3>
    <label className="fld">{tr('Words')}<input value={w.text} placeholder="DRAFT" onChange={(e) => set({ watermark: { ...w, text: e.target.value } })} /></label>
    {w.text && <>
      <Colors value={w.color} onChange={(c) => c && set({ watermark: { ...w, color: c } })} />
      <Slider label={tr('Size')} value={w.size} min={16} max={200} unit=" pt" onChange={(size) => set({ watermark: { ...w, size } })} />
      <Slider label={tr('Opacity')} value={Math.round(w.opacity * 100)} min={5} max={100} unit="%" onChange={(o) => set({ watermark: { ...w, opacity: o / 100 } })} />
      <Slider label={tr('Angle')} value={w.angle} min={-90} max={90} step={5} unit="°" onChange={(angle) => set({ watermark: { ...w, angle } })} />
    </>}
  </>
}

function FindPanel() {
  const [q, setQ] = useState(''), [hits, setHits] = useState<Hit[] | null>(null), [mode, setMode] = useState<'text' | 'private'>('text')
  const pages = useStore((s) => s.doc.pages)
  useEffect(() => {
    if (mode === 'text' && !q.trim()) { setHits(null); return }
    let on = true
    const t = setTimeout(() => find(mode === 'private' ? null : q).then((h) => on && setHits(h)).catch((e) => { console.error(e); if (on) setHits([]) }), 200)
    return () => { on = false; clearTimeout(t) }
  }, [q, mode, pages])
  const show = (h: Hit) => {
    goTo(h.page)
    const el = document.querySelector(`[data-page="${h.page}"] .over`)
    document.querySelector('.ping')?.remove()
    const r = hitRect(h), i = document.createElement('i')
    i.className = 'ping'
    i.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;transform:rotate(${r.rot}deg)`
    el?.append(i)
    i.scrollIntoView({ block: 'center' })
    setTimeout(() => i.remove(), 2200)
  }
  const mark = (as: 'highlight' | 'redact') => {
    markHits(hits!, as)
    S().toast(as === 'redact' ? tr('{n} covered. Check each box, then export to remove them for good.', { n: hits!.length }) : tr('{n} highlighted.', { n: hits!.length }))
  }
  return <>
    <Head close={() => S().set({ panel: 'none' })}>{tr('Find')}</Head>
    <Pick label={tr('What to find')} value={mode} onChange={(m) => { setMode(m); setHits(null) }} options={[['text', tr('Words')], ['private', tr('Private details')]]} />
    {mode === 'text' ? <label className="fld">{tr('Words to find')}<input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      : <p className="tip">{tr('Looks for emails, phone, card and ID numbers in the printed text. It won’t catch names, addresses or anything inside pictures, so read through too.')}</p>}
    {hits && <p className="count" role="status">{hits.length === 0 ? tr('Nothing found. Scanned pages have no text to search.') : tr('{n} found', { n: hits.length })}</p>}
    {!!hits?.length && <>
      <div className="row"><button className="btn grow" onClick={() => mark('highlight')}>{tr('Highlight all')}</button><button className="btn danger grow" onClick={() => mark('redact')}>{tr('Redact all')}</button></div>
      <ul className="hits">{hits.slice(0, 200).map((h, i) => (
        <li key={i}><button onClick={() => show(h)}><span>{h.kind && `${tr(h.kind)} · `}{tr('Page {n}', { n: pages.findIndex((p) => p.id === h.page) + 1 })}</span>
          {h.line.text.slice(Math.max(0, h.from - 18), h.from)}<mark>{h.line.text.slice(h.from, h.to)}</mark>{h.line.text.slice(h.to, h.to + 24)}</button></li>
      ))}</ul>
    </>}
  </>
}
