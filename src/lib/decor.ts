import type { Decor, Page, TextObj } from '../types'
import { center, displaySize, rotate, visible } from './geom'
import { LINE, refit } from './text'

export const noDecor: Decor = {
  watermark: { text: '', color: '#dc2626', opacity: 0.18, size: 72, angle: -35 },
  numbers: { on: false, format: 'n', pos: 'bc', start: 1 },
  header: '', footer: '',
}

/** Watermark, header, footer and page number as ordinary text objects, upright however the page is turned. */
export function decorObjects(p: Page, i: number, n: number, d: Decor): TextObj[] {
  const s = displaySize(p), v = center(visible(p)), out: TextObj[] = []
  const put = (id: string, text: string, size: number, cx: (w: number) => number, cy: number, rot = 0, more: Partial<TextObj> = {}) => {
    const t = refit({
      id, type: 'text', text, size, font: 'sans', color: '#33403b', bold: false, italic: false, align: 'left', bg: null,
      auto: true, rot: 0, opacity: 1, x: 0, y: 0, w: 1, h: size * LINE, ...more,
    })
    const o = rotate({ x: cx(t.w) - s.w / 2, y: cy - s.h / 2 }, -p.rot)
    out.push({ ...t, x: v.x + o.x - t.w / 2, y: v.y + o.y - t.h / 2, rot: rot - p.rot })
  }
  const m = 36, top = 24, bottom = s.h - 24
  if (d.watermark.text.trim()) {
    const w = d.watermark
    put('wm', w.text, w.size, () => s.w / 2, s.h / 2, w.angle, { bold: true, color: w.color, opacity: w.opacity })
  }
  const num = d.numbers
  const at = (c: string) => (w: number) => (c === 'l' ? m + w / 2 : c === 'r' ? s.w - m - w / 2 : s.w / 2)
  // Header and footer sit opposite the number when they share an edge.
  const side = (edge: string) => (num.on && num.pos[0] === edge && num.pos[1] !== 'r' ? 'r' : num.on && num.pos[0] === edge ? 'l' : 'c')
  if (d.header.trim()) put('hd', d.header, 10, at(side('t')), top)
  if (d.footer.trim()) put('ft', d.footer, 10, at(side('b')), bottom)
  if (num.on) {
    const k = i + num.start, last = n - 1 + num.start
    put('pn', num.format === 'n' ? `${k}` : num.format === 'n/N' ? `${k} / ${last}` : `Page ${k}`, 10,
      at(num.pos[1]), num.pos[0] === 't' ? top : bottom)
  }
  return out
}
