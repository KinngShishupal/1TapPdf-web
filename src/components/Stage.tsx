import { tr } from '../lib/i18n'
import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { S, pinch, setZoom, useStore } from '../store'
import { PageView } from './PageView'
import { toolInfo } from './tools'

export function Stage() {
  const ref = useRef<HTMLDivElement>(null)
  const pages = useStore((s) => s.doc.pages), tool = useStore((s) => s.tool)
  useEffect(() => {
    const el = ref.current!
    /** Zoom while keeping the point under (cx, cy) still. */
    const zoomAt = (cx: number, cy: number, z: number) => {
      const r = el.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, before = S().zoom
      const ax = el.scrollLeft + x, ay = el.scrollTop + y
      flushSync(() => setZoom(z))
      const k = S().zoom / before
      el.scrollLeft = ax * k - x; el.scrollTop = ay * k - y
    }
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      zoomAt(e.clientX, e.clientY, S().zoom * Math.exp(-e.deltaY * 0.0022))
    }
    let from = { gap: 1, zoom: 1 }
    const gap = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const touchStart = (e: TouchEvent) => { if (e.touches.length === 2) { pinch.on = true; from = { gap: gap(e.touches), zoom: S().zoom } } }
    const touchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2) return
      e.preventDefault()
      const [a, b] = e.touches
      zoomAt((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2, from.zoom * (gap(e.touches) / from.gap))
    }
    // Pointer events for the lifted fingers arrive first; clear the flag after them.
    const touchEnd = (e: TouchEvent) => { if (!e.touches.length) setTimeout(() => { pinch.on = false }) }
    el.addEventListener('touchstart', touchStart, { passive: true }); el.addEventListener('touchmove', touchMove, { passive: false })
    el.addEventListener('touchend', touchEnd); el.addEventListener('touchcancel', touchEnd)
    let raf = 0
    const scroll = () => {
      S().wheel && S().set({ wheel: null })
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const mid = el.getBoundingClientRect().top + el.clientHeight * 0.4
        for (const p of el.querySelectorAll<HTMLElement>('[data-page]')) {
          if (p.getBoundingClientRect().bottom > mid) { if (S().current !== p.dataset.page) S().set({ current: p.dataset.page! }); break }
        }
      })
    }
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('scroll', scroll, { passive: true })
    return () => {
      el.removeEventListener('touchstart', touchStart); el.removeEventListener('touchmove', touchMove)
      el.removeEventListener('touchend', touchEnd); el.removeEventListener('touchcancel', touchEnd)
      el.removeEventListener('wheel', wheel); el.removeEventListener('scroll', scroll); cancelAnimationFrame(raf)
    }
  }, [])
  return (
    <div className="stage-wrap">
      <div ref={ref} className="stage" onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('[data-page]')) S().set({ sel: null, editing: null, wheel: null }) }}>
        <div className="mat-sheet">{pages.map((p, i) => <PageView key={p.id} page={p} index={i} count={pages.length} />)}</div>
      </div>
      {tool !== 'select' && <p className="hint">{tr(toolInfo(tool).hint)}<button onClick={() => S().setTool('select')}>{tr('Done')}</button></p>}
    </div>
  )
}
