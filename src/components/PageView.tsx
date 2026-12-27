import { tr } from '../lib/i18n'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { Box, CoverObj, InkObj, LinkObj, MarkObj, Obj, Page, Pt, RedactObj, ShapeObj, TextObj } from '../types'
import { S, pinch, useStore } from '../store'
import { center, clamp, displaySize, rectOf, resizeBox, rotate, uid, visible } from '../lib/geom'
import { decorObjects } from '../lib/decor'
import { charX, getLines, getWidgets, type Line, type Widget } from '../lib/pdf'
import { placeAt, replaceLine } from '../lib/actions'
import { LINE, familyOf } from '../lib/text'
import { ObjectBody, Objects, objStyle } from './ObjectBody'
import { PageCanvas, useNear } from './PageCanvas'

const DRAG_TOOLS = new Set(['pen', 'marker', 'mark', 'shape', 'white', 'redact', 'link', 'crop'])
const NONE: Obj[] = []

/** Highlight rows for a drag: full lines between the first and last one touched, like text selection. */
function flow(lines: Line[], a: Pt, b: Pt): Box[] {
  const [p, q] = a.y <= b.y ? [a, b] : [b, a], x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x)
  const hit = lines.filter((l) => Math.abs(l.rot) < 1 && l.y + l.h > p.y && l.y < q.y && l.x < x1 && l.x + l.w > x0).sort((m, n) => m.y - n.y)
  if (!hit.length) return []
  const single = hit[hit.length - 1].y - hit[0].y < hit[0].h * 0.6
  const snap = (l: Line, x: number, end: boolean) => {
    // Word edges either side of x.
    let best = end ? l.w : 0
    for (const m of l.text.matchAll(/\S+/g)) {
      const s = charX(l, m.index), e = charX(l, m.index + m[0].length)
      if (end ? s < x - l.x : e < x - l.x) best = end ? e : best
      else if (!end) { best = s; break }
    }
    return l.x + best
  }
  return hit.flatMap((l, i) => {
    const from = single || i === 0 ? snap(l, single ? x0 : p.x, false) : l.x
    const to = single || i === hit.length - 1 ? snap(l, single ? x1 : q.x, true) : l.x + l.w
    return to > from ? [{ x: from, y: l.y, w: to - from, h: l.h }] : []
  })
}

export const PageView = memo(function PageView({ page, index, count }: { page: Page; index: number; count: number }) {
  const outer = useRef<HTMLDivElement>(null), near = useNear(outer)
  const zoom = useStore((s) => s.zoom), tool = useStore((s) => s.tool)
  const list = useStore((s) => s.doc.objects[page.id] ?? NONE), decor = useStore((s) => s.doc.decor)
  const selId = useStore((s) => (s.sel?.page === page.id ? s.sel.id : null)), editing = useStore((s) => s.editing)
  const [draft, setDraft] = useState<Obj | null>(null)
  const [guide, setGuide] = useState({ x: false, y: false })
  const [lines, setLines] = useState<Line[] | null>(null)
  const [widgets, setWidgets] = useState<Widget[]>([])
  const v = visible(page), size = displaySize(page)
  const sel = list.find((o) => o.id === selId) ?? null
  const decorList = useMemo(() => decorObjects(page, index, count, decor), [page, index, count, decor])

  useEffect(() => {
    if (!near || !page.src) return
    let on = true
    getWidgets(page.src, page.idx).then((w) => on && setWidgets(w)).catch(() => {})
    if (tool === 'edit' || tool === 'mark') getLines(page.src, page.idx).then((l) => on && setLines(l)).catch(() => on && setLines([]))
    return () => { on = false }
  }, [near, page.src, page.idx, tool])

  const toPage = (e: { clientX: number; clientY: number }): Pt => {
    const r = outer.current!.getBoundingClientRect(), c = center(v)
    const d = rotate({ x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }, -page.rot)
    return { x: d.x / zoom + c.x, y: d.y / zoom + c.y }
  }

  /** Follow the pointer until it lifts. */
  const track = (e: React.PointerEvent, move: (p: Pt, ev: PointerEvent) => void, end?: (p: Pt, ev: PointerEvent) => void) => {
    const id = e.pointerId
    const mv = (ev: PointerEvent) => { if (ev.pointerId === id && !pinch.on) move(toPage(ev), ev) }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up)
      setGuide({ x: false, y: false })
      end?.(toPage(ev), ev)
    }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up)
  }

  const startMove = (e: React.PointerEvent, o: Obj) => {
    const from = toPage(e), tag = `move:${uid()}`, mid = center(v)
    track(e, (p) => {
      let x = o.x + p.x - from.x, y = o.y + p.y - from.y
      if (Math.hypot(p.x - from.x, p.y - from.y) * zoom < 3) return
      const gx = Math.abs(x + o.w / 2 - mid.x) * zoom < 5, gy = Math.abs(y + o.h / 2 - mid.y) * zoom < 5
      if (gx) x = mid.x - o.w / 2
      if (gy) y = mid.y - o.h / 2
      setGuide({ x: gx, y: gy })
      S().patch(page.id, o.id, { x, y }, tag)
    })
  }

  const startResize = (e: React.PointerEvent, o: Obj, hx: number, hy: number) => {
    e.stopPropagation(); e.preventDefault()
    const from = toPage(e), tag = `size:${uid()}`
    const locked = o.type === 'image' || o.type === 'tick' || o.type === 'stamp' || o.type === 'note' || (o.type === 'text' && hy !== 0)
    track(e, (p, ev) => {
      const d = rotate({ x: p.x - from.x, y: p.y - from.y }, -o.rot)
      let w = Math.max(4, o.w + d.x * hx), h = Math.max(4, o.h + d.y * hy)
      if (hx && hy && (locked || ev.shiftKey) && o.w && o.h) {
        const k = Math.max(w / o.w, h / o.h)
        w = o.w * k; h = o.h * k
      }
      const box = resizeBox(o, o.rot, hx, hy, w, h)
      S().patch(page.id, o.id, () => {
        if (o.type !== 'text') return { ...o, ...box }
        if (!hy) return { ...o, ...box, auto: false }
        return { ...o, ...box, size: clamp(Math.round(((o.size * w) / o.w) * 10) / 10, 4, 400) }
      }, tag)
    })
  }
  const startRotate = (e: React.PointerEvent, o: Obj) => {
    e.stopPropagation(); e.preventDefault()
    const c = center(o), tag = `rot:${uid()}`
    track(e, (p, ev) => {
      let r = (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 90
      const step = ev.shiftKey ? 15 : 90, near90 = Math.round(r / step) * step
      if (ev.shiftKey || Math.abs(r - near90) < 4) r = near90
      S().patch(page.id, o.id, { rot: (Math.round(r) + 360) % 360 }, tag)
    })
  }

  const startDraw = (e: React.PointerEvent) => {
    const a = toPage(e), { prefs, add } = S(), base = { id: uid(), rot: 0, opacity: 1 }
    let last: Obj | null = null
    const show = (o: Obj | null) => { last = o; setDraft(o) }
    const pts: Pt[] = [a]
    const make = (b: Pt, shift: boolean): Obj | null => {
      if (tool === 'pen' || tool === 'marker') {
        const p = pts[pts.length - 1]
        if (shift) pts.splice(1, pts.length, b)
        else if (Math.hypot(b.x - p.x, b.y - p.y) * zoom > 1.5) pts.push(b)
        const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y), x = Math.min(...xs), y = Math.min(...ys)
        const w = Math.max(...xs) - x || 0.01, h = Math.max(...ys) - y || 0.01
        return { ...base, x, y, w, h, type: 'ink', marker: tool === 'marker', ...prefs[tool], opacity: tool === 'marker' ? 0.55 : 1, pts: pts.map((q) => [(q.x - x) / w, (q.y - y) / h]) } satisfies InkObj
      }
      if (tool === 'mark') {
        const rows = flow(lines ?? [], a, b), free = rectOf(a, b)
        const boxes = rows.length ? rows : lines?.length ? [] : [free]
        if (!boxes.length) return null
        const x = Math.min(...boxes.map((r) => r.x)), y = Math.min(...boxes.map((r) => r.y))
        const w = Math.max(...boxes.map((r) => r.x + r.w)) - x, h = Math.max(...boxes.map((r) => r.y + r.h)) - y
        if (w < 1 || h < 1) return null
        return { ...base, x, y, w, h, type: 'mark', ...prefs.mark, rects: boxes.map((r) => [(r.x - x) / w, (r.y - y) / h, r.w / w, r.h / h]) } satisfies MarkObj
      }
      let q = b
      const line = tool === 'shape' && (prefs.shape.kind === 'line' || prefs.shape.kind === 'arrow')
      if (shift && line) {
        const t = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4), l = Math.hypot(b.x - a.x, b.y - a.y)
        q = { x: a.x + Math.cos(t) * l, y: a.y + Math.sin(t) * l }
      } else if (shift) {
        const l = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
        q = { x: a.x + Math.sign(b.x - a.x) * l, y: a.y + Math.sign(b.y - a.y) * l }
      }
      const r = rectOf(a, q)
      if (Math.max(r.w, r.h) < 3) return null
      if (tool === 'shape') {
        const l: [number, number] = [a.x <= q.x ? 0 : 1, a.y <= q.y ? 0 : 1]
        return { ...base, ...r, type: 'shape', ...prefs.shape, fill: line ? null : prefs.shape.fill, a: l, b: [1 - l[0], 1 - l[1]] } satisfies ShapeObj
      }
      if (Math.min(r.w, r.h) < 2) return null
      if (tool === 'white') return { ...base, ...r, type: 'white', color: prefs.white } satisfies CoverObj
      if (tool === 'link') return { ...base, ...r, type: 'link', url: '' } satisfies LinkObj
      return { ...base, ...r, type: 'redact' } satisfies RedactObj
    }
    if (tool === 'pen' || tool === 'marker') show(make(a, false))
    track(e, (p, ev) => show(make(p, ev.shiftKey)), (_, ev) => {
      setDraft(null)
      if (!last || ev.type === 'pointercancel' || pinch.on) return
      if (tool === 'crop') {
        const x = Math.max(v.x, last.x), y = Math.max(v.y, last.y)
        const crop = { x, y, w: Math.min(v.x + v.w, last.x + last.w) - x, h: Math.min(v.y + v.h, last.y + last.h) - y }
        if (crop.w > 20 && crop.h > 20) S().setPages((ps) => ps.map((p) => (p.id === page.id ? { ...p, crop } : p)))
        S().setTool('select')
        return
      }
      add(page.id, last)
      if (tool === 'shape' || tool === 'link') useStore.setState({ tool: 'select', sel: { page: page.id, id: last.id } })
    })
  }

  const press = useRef(0)
  const onDown = (e: React.PointerEvent) => {
    useStore.setState({ current: page.id, wheel: null })
    if (e.button !== 0) return
    if (e.pointerType === 'touch' && !DRAG_TOOLS.has(tool)) {
      const { clientX: x, clientY: y } = e, at = toPage(e)
      clearTimeout(press.current)
      press.current = window.setTimeout(() => useStore.setState({ wheel: { x, y, page: page.id, at } }), 550)
      const stop = (ev: PointerEvent) => {
        if (ev.type === 'pointermove' && Math.hypot(ev.clientX - x, ev.clientY - y) < 8) return
        clearTimeout(press.current)
        for (const n of ['pointermove', 'pointerup', 'pointercancel'] as const) window.removeEventListener(n, stop)
      }
      for (const n of ['pointermove', 'pointerup', 'pointercancel'] as const) window.addEventListener(n, stop)
    }
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-obj]')
    const o = el && list.find((q) => q.id === el.dataset.obj)
    if (DRAG_TOOLS.has(tool)) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); return startDraw(e) }
    if (o && (tool === 'select' || (tool === 'edit' && o.type === 'text'))) {
      if (editing === o.id) return
      ;(document.activeElement as HTMLElement | null)?.blur()
      useStore.setState({ sel: { page: page.id, id: o.id }, editing: tool === 'edit' ? o.id : null, panel: 'none' })
      return startMove(e, o)
    }
    if (tool === 'select' || tool === 'edit') return useStore.setState({ sel: null, editing: null })
  }
  // Placing happens on click, after any focus change from the press has settled.
  const onClick = (e: React.MouseEvent) => {
    if (tool === 'select' || tool === 'edit' || DRAG_TOOLS.has(tool)) return
    if (!(e.target as HTMLElement).closest('.selection')) placeAt(tool, page.id, toPage(e))
  }

  const pts = { width: page.W, height: page.H, transform: `scale(${zoom})`, left: -v.x * zoom, top: -v.y * zoom }
  const covered = useMemo(() => list.flatMap((o) => (o.type === 'text' && o.cover ? [o.cover] : [])), [list])
  return (
    <div ref={outer} className={`page tool-${tool}`} data-page={page.id} style={{ width: size.w * zoom, height: size.h * zoom, '--z': zoom } as React.CSSProperties}
      onPointerDown={onDown} onClick={onClick}
      onDoubleClick={() => sel?.type === 'text' && tool === 'select' && useStore.setState({ editing: sel.id })}
      onContextMenu={(e) => { e.preventDefault(); useStore.setState({ current: page.id, wheel: { x: e.clientX, y: e.clientY, page: page.id, at: toPage(e) } }) }}>
      <div className="rotor" style={{ width: v.w * zoom, height: v.h * zoom, transform: `translate(-50%, -50%) rotate(${page.rot}deg)` }}>
        <div className="clip">
          <div className="pts" style={pts}>
            {/* Same stacking context as the objects, so highlights blend with the print. */}
            <PageCanvas page={page} scale={zoom} live={near} forms />
            {page.src && widgets.map((w, i) => <Field key={i} w={w} src={page.src!} live={tool === 'select'} />)}
            <Objects list={list} hide={editing} />
            {draft && <div className="obj" style={objStyle(draft)}><ObjectBody o={draft} /></div>}
            <div className="decor"><Objects list={decorList} /></div>
            {tool === 'edit' && lines?.filter((l) => !covered.some((c) => Math.abs(c.x + 1 - l.x) < 1 && Math.abs(c.y + 0.5 - l.y) < 1)).map((l, i) => (
              <button key={i} className="line-hit" aria-label={tr('Edit “{text}”', { text: l.text })} style={{ left: l.x - 2, top: l.y, width: l.w + 4, height: l.h, transform: `rotate(${l.rot}deg)` }}
                onPointerDown={(e) => e.stopPropagation()} onClick={() => replaceLine(page.id, l)} />
            ))}
          </div>
        </div>
        <div className="pts over" style={{ ...pts, width: 0, height: 0 }}>
          {guide.x && <i className="guide" style={{ left: center(v).x, top: v.y, height: v.h, width: 1 / zoom }} />}
          {guide.y && <i className="guide" style={{ top: center(v).y, left: v.x, width: v.w, height: 1 / zoom }} />}
          {sel && <Selection o={sel} page={page.id} editing={editing === sel.id} onResize={startResize} onRotate={startRotate} />}
        </div>
      </div>
      {tool === 'edit' && lines?.length === 0 && <p className="page-msg">{tr('No editable text on this page. It may be a scan: use Whiteout and Add text instead.')}</p>}
    </div>
  )
})

function Selection({ o, page, editing, onResize, onRotate }: {
  o: Obj; page: string; editing: boolean
  onResize: (e: React.PointerEvent, o: Obj, hx: number, hy: number) => void
  onRotate: (e: React.PointerEvent, o: Obj) => void
}) {
  const flat = o.type === 'mark' || o.type === 'note'
  const line = o.type === 'shape' && (o.kind === 'line' || o.kind === 'arrow')
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]]
  const sides = o.type === 'text' ? [[-1, 0], [1, 0]] : o.type === 'white' || o.type === 'redact' || o.type === 'link' || (o.type === 'shape' && !line) ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : []
  return (
    <div className="selection" style={{ left: o.x, top: o.y, width: o.w, height: o.h, transform: `rotate(${o.rot}deg)` }}>
      {editing && o.type === 'text' ? <TextEditor o={o} page={page} /> : !flat && <>
        {[...corners, ...sides].map(([x, y]) => (
          <span key={`${x}${y}`} className={`handle${x && y ? '' : ' side'}`} onPointerDown={(e) => onResize(e, o, x, y)}
            style={{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%`, cursor: x && y ? (x === y ? 'nwse-resize' : 'nesw-resize') : x ? 'ew-resize' : 'ns-resize' }} />
        ))}
        {o.type !== 'link' && <span className="handle turn" title={tr('Turn (Shift for 15° steps)')} onPointerDown={(e) => onRotate(e, o)} />}
      </>}
    </div>
  )
}

function TextEditor({ o, page }: { o: TextObj; page: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const t = ref.current!
    t.focus({ preventScroll: true })
    t.setSelectionRange(o.cover ? 0 : t.value.length, t.value.length)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <textarea ref={ref} className="text-editor" aria-label={tr('Text')} spellCheck={false} value={o.text} wrap={o.auto ? 'off' : 'soft'}
      onPointerDown={(e) => e.stopPropagation()}
      onChange={(e) => S().patch(page, o.id, { text: e.target.value }, `type:${o.id}`)}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') e.currentTarget.blur() }}
      onBlur={() => {
        const now = (S().doc.objects[page] ?? []).find((q) => q.id === o.id)
        if (S().editing === o.id) useStore.setState({ editing: null })
        if (now?.type === 'text' && !now.text.trim() && !now.cover) S().remove(page, o.id)
      }}
      style={{
        width: o.auto ? o.w + o.size * 2 : o.w + 1, height: o.h + 1, fontFamily: familyOf(o), fontSize: o.size, lineHeight: LINE, color: o.color,
        fontWeight: o.bold ? 700 : 400, fontStyle: o.italic && o.font !== 'hand' ? 'italic' : 'normal', background: o.bg ?? 'transparent', caretColor: o.color,
        textAlign: o.auto ? 'left' : o.align,
      }} />
  )
}

function Field({ w, src, live }: { w: Widget; src: string; live: boolean }) {
  const v = useStore((s) => s.doc.forms[src]?.[w.name]) ?? w.value
  const set = (x: string | boolean) => S().field(src, w.name, x)
  const size = w.size || Math.min(12, w.h * 0.65)
  const p = {
    className: `field ${w.kind}`, disabled: w.readOnly || !live, 'aria-label': w.name, title: w.name,
    style: { left: w.x, top: w.y, width: w.w, height: w.h, fontSize: size },
    onPointerDown: (e: React.PointerEvent) => { e.stopPropagation(); useStore.setState({ sel: null, editing: null }) },
    onKeyDown: (e: React.KeyboardEvent) => { if (!(e.ctrlKey || e.metaKey)) e.stopPropagation() },
  }
  if (w.kind === 'check' || w.kind === 'radio') {
    return <input type={w.kind === 'check' ? 'checkbox' : 'radio'} {...p} checked={v === w.on} onChange={(e) => set(e.target.checked ? w.on : false)} />
  }
  if (w.kind === 'choice') {
    return (
      <select {...p} value={String(v)} onChange={(e) => set(e.target.value)}>
        {!w.options.some((o) => o.v === v) && <option value={String(v)}>{String(v)}</option>}
        {w.options.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
      </select>
    )
  }
  const t = { ...p, value: String(v), maxLength: w.max || undefined, onChange: (e: { target: { value: string } }) => set(e.target.value) }
  return w.multiline ? <textarea {...t} /> : <input type="text" {...t} />
}
