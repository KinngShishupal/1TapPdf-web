import { tr } from '../lib/i18n'
import { memo } from 'react'
import { IoChatbubbleEllipses } from 'react-icons/io5'
import type { Obj } from '../types'
import { arrowHead, inkPath, scalePath, stampSize, tickPath } from '../lib/paths'
import { FAMILY, LINE, baseline, familyOf, layout, lineX } from '../lib/text'

const svg = { position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' } as const

/** How an object looks, in page points. Mirrors drawObject() in lib/export.ts. */
export const ObjectBody = memo(function ObjectBody({ o }: { o: Obj }) {
  const { w, h } = o
  const box = `0 0 ${Math.max(w, 0.01)} ${Math.max(h, 0.01)}`
  switch (o.type) {
    case 'text':
      return (
        <svg style={{ ...svg, background: o.bg ?? undefined }} viewBox={box} preserveAspectRatio="none">
          {layout(o).map((l, i) => (
            <text key={i} x={lineX(o, l)} y={(i * LINE + baseline(o)) * o.size} fill={o.color} xmlSpace="preserve"
              style={{ fontFamily: familyOf(o), fontSize: o.size, fontWeight: o.bold ? 700 : 400, fontStyle: o.italic && o.font !== 'hand' ? 'italic' : 'normal', whiteSpace: 'pre' }}>{l}</text>
          ))}
        </svg>
      )
    case 'image': return <img src={o.src} alt={o.label} draggable={false} style={{ width: '100%', height: '100%', display: 'block' }} />
    case 'ink':
      return (
        <svg style={{ ...svg, mixBlendMode: o.marker ? 'multiply' : undefined }}>
          <path d={inkPath(o.pts, w, h)} fill="none" stroke={o.color} strokeWidth={o.width} strokeLinecap="round" />
        </svg>
      )
    case 'mark':
      return (
        <svg style={svg}>
          {o.rects.map(([x, y, rw, rh], i) => {
            const H = rh * h
            return o.kind === 'highlight'
              ? <rect key={i} x={x * w} y={y * h} width={rw * w} height={H} fill={o.color} />
              : <rect key={i} x={x * w} y={y * h + H * (o.kind === 'strike' ? 0.58 : 0.94) - Math.max(0.8, H * 0.07)} width={rw * w} height={Math.max(0.8, H * 0.07)} fill={o.color} />
          })}
        </svg>
      )
    case 'shape': {
      const s = { stroke: o.color, strokeWidth: o.width, fill: o.fill ?? 'none' }
      const a = [o.a[0] * w, o.a[1] * h], b = [o.b[0] * w, o.b[1] * h]
      return (
        <svg style={svg}>
          {o.kind === 'rect' && <rect width={w} height={h} {...s} />}
          {o.kind === 'ellipse' && <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} {...s} />}
          {(o.kind === 'line' || o.kind === 'arrow') && <path d={`M${a} L${b}`} {...s} fill="none" strokeLinecap="round" />}
          {o.kind === 'arrow' && <path d={arrowHead(a, b, o.width)} {...s} fill="none" strokeLinecap="round" />}
        </svg>
      )
    }
    case 'tick':
      return (
        <svg style={svg}>
          {o.kind === 'dot' ? <ellipse cx={w / 2} cy={h / 2} rx={w * 0.32} ry={h * 0.32} fill={o.color} />
            : <path d={scalePath(tickPath[o.kind], w, h)} fill="none" stroke={o.color} strokeWidth={Math.min(w, h) * 0.13} strokeLinecap="round" />}
        </svg>
      )
    case 'stamp': {
      const b = Math.max(1.5, h * 0.06), size = stampSize(o.label, w, h)
      return (
        <svg style={svg}>
          <rect x={b / 2} y={b / 2} width={w - b} height={h - b} fill="none" stroke={o.color} strokeWidth={b} />
          <text x={w / 2} y={h / 2 + size * 0.36} textAnchor="middle" fill={o.color} style={{ fontFamily: FAMILY.sans, fontSize: size, fontWeight: 700 }}>{o.label}</text>
        </svg>
      )
    }
    case 'white': return <div style={{ width: '100%', height: '100%', background: o.color }} />
    case 'redact': return <div className="redact" />
    case 'link': return <div className="link-area" title={o.url || tr('No address yet')} />
    case 'note': return <div className="note-pin" style={{ background: o.color }} title={o.text}><IoChatbubbleEllipses size="70%" strokeWidth={2} /></div>
  }
})

export const objStyle = (o: Obj) => ({
  left: o.x, top: o.y, width: o.w, height: o.h, transform: o.rot ? `rotate(${o.rot}deg)` : undefined,
  opacity: o.type === 'redact' ? 1 : o.opacity,
  mixBlendMode: (o.type === 'mark' && o.kind === 'highlight') || (o.type === 'ink' && o.marker) ? 'multiply' as const : undefined,
})

export function Objects({ list, hide }: { list: Obj[]; hide?: string | null }) {
  return <>
    {list.map((o) => o.type === 'text' && o.cover && (
      <div key={`c${o.id}`} className="cover" style={{ left: o.cover.x, top: o.cover.y, width: o.cover.w, height: o.cover.h, background: o.cover.color, transform: `rotate(${o.cover.rot}deg)` }} />
    ))}
    {list.map((o) => <div key={o.id} data-obj={o.id} className="obj" style={{ ...objStyle(o), visibility: o.id === hide ? 'hidden' : undefined }}><ObjectBody o={o} /></div>)}
  </>
}
