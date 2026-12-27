import { tr } from '../lib/i18n'
import { useEffect, useRef } from 'react'
import { S, useStore } from '../store'
import { placeAt } from '../lib/actions'
import { clamp } from '../lib/geom'
import type { Tool } from '../types'
import { toolInfo } from './tools'
import { takeTool } from './ToolTray'

const ITEMS: Tool[] = ['text', 'sign', 'tick', 'mark', 'redact', 'white', 'pen', 'edit']
const R = 118, r = 40
const pt = (rad: number, deg: number) => [rad * Math.cos((deg * Math.PI) / 180), rad * Math.sin((deg * Math.PI) / 180)].map((n) => n.toFixed(2)).join(' ')

/** Right-click, long-press or Q: eight tools around the exact spot you tapped. Placing tools act there at once. */
export function TapWheel() {
  const w = useStore((s) => s.wheel)!, ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }) }, [])
  const pick = (t: Tool) => {
    S().set({ wheel: null })
    if (t === 'text' || t === 'tick' || (t === 'sign' && S().prefs.sign)) placeAt(t, w.page, w.at)
    else takeTool(t)
  }
  return (
    <div className="wheel-veil" onPointerDown={() => S().set({ wheel: null })} onContextMenu={(e) => { e.preventDefault(); S().set({ wheel: null }) }}>
      <div ref={ref} className="wheel" role="menu" aria-label={tr('Tools at this spot')} onPointerDown={(e) => e.stopPropagation()}
        style={{ left: clamp(w.x, R + 8, innerWidth - R - 8), top: clamp(w.y, R + 8, innerHeight - R - 8) }}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
          if (!d) return
          e.preventDefault(); e.stopPropagation()
          const b = [...ref.current!.querySelectorAll('button')], i = b.indexOf(document.activeElement as HTMLButtonElement)
          b[(i + d + b.length) % b.length].focus()
        }}>
        <svg viewBox={`${-R} ${-R} ${R * 2} ${R * 2}`} aria-hidden>
          {ITEMS.map((t, i) => {
            const a = i * 45 - 112.5, b = a + 45
            return <path key={t} data-i={i} onClick={() => pick(t)} d={`M${pt(r, a)} L${pt(R, a)} A${R} ${R} 0 0 1 ${pt(R, b)} L${pt(r, b)} A${r} ${r} 0 0 0 ${pt(r, a)}Z`} />
          })}
        </svg>
        {ITEMS.map((t, i) => {
          const { icon: Icon, label } = toolInfo(t), a = ((i * 45 - 90) * Math.PI) / 180
          return <button key={t} role="menuitem" style={{ left: R + Math.cos(a) * 80, top: R + Math.sin(a) * 80 }} onClick={() => pick(t)}><Icon />{tr(label)}</button>
        })}
        <i className="wheel-dot" />
      </div>
    </div>
  )
}
