import type { FontKey, TextObj } from '../types'
import { chain } from './faces'
import { resizeBox } from './geom'

export const LINE = 1.25
/** The PDF standard fonts share metrics with these system fonts, so what you see is what gets exported. */
export const FAMILY: Record<FontKey, string> = {
  sans: 'Helvetica, Arial, "Liberation Sans", sans-serif',
  serif: '"Times New Roman", Times, "Liberation Serif", serif',
  mono: '"Courier New", Courier, "Liberation Mono", monospace',
  hand: 'Caveat, cursive',
}
/** Baseline position inside a line, as a fraction of the font size. */
export const BASE: Record<FontKey, number> = { sans: 0.97, serif: 0.96, mono: 0.89, hand: 0.95 }

type Style = Pick<TextObj, 'font' | 'size' | 'bold' | 'italic' | 'face'>
export const familyOf = (s: Pick<TextObj, 'font' | 'face'>) => [...chain(s.face).map((f) => `"${f.id}"`), FAMILY[s.font]].join(', ')
export const baseline = (s: Pick<TextObj, 'font' | 'face'>) => (s.face ? 0.97 : BASE[s.font])
export const cssFont = (s: Style) =>
  `${s.italic && s.font !== 'hand' ? 'italic ' : ''}${s.bold ? 700 : 400} ${s.size}px ${familyOf(s)}`

const ctx = document.createElement('canvas').getContext('2d')!
export const measure = (text: string, s: Style) => {
  // Measure large then scale: small sizes get hinted to whole pixels.
  ctx.font = cssFont({ ...s, size: 100 })
  return (ctx.measureText(text).width * s.size) / 100
}

export function layout(o: TextObj): string[] {
  const out: string[] = []
  for (const para of o.text.split('\n')) {
    if (o.auto) { out.push(para); continue }
    let line = ''
    for (const word of para.split(/(?<=\s)/)) {
      if (line && measure((line + word).trimEnd(), o) > o.w + 0.01) { out.push(line.trimEnd()); line = '' }
      line += word
      // A single word wider than the box breaks by character.
      while (measure(line.trimEnd(), o) > o.w + 0.01 && line.trimEnd().length > 1) {
        let n = line.length - 1
        while (n > 1 && measure(line.slice(0, n), o) > o.w) n--
        out.push(line.slice(0, n)); line = line.slice(n)
      }
    }
    out.push(line)
  }
  return out
}

/** Recompute the box from its text while keeping the visual top-left corner still. */
export function refit(o: TextObj): TextObj {
  const lines = layout(o)
  const w = o.auto ? Math.max(o.size * 0.5, ...lines.map((l) => measure(l, o))) : o.w
  const h = lines.length * o.size * LINE
  return { ...o, ...resizeBox(o, o.rot, 1, 1, w, h) }
}

export const lineX = (o: TextObj, line: string) =>
  o.align === 'left' ? 0 : (o.w - measure(line, o)) * (o.align === 'right' ? 1 : 0.5)

/** Used for scripts the embedded fonts can't write (Hindi, Arabic, CJK, emoji…): the browser shapes them, we embed the picture. */
export function rasterText(lines: { text: string; x: number; y: number }[], w: number, h: number, font: string, color: string) {
  const k = 4, pad = h * 0.3, c = document.createElement('canvas')
  c.width = Math.ceil((w + pad * 2) * k); c.height = Math.ceil((h + pad * 2) * k)
  const g = c.getContext('2d')!
  g.scale(k, k); g.translate(pad, pad)
  g.font = font; g.fillStyle = color
  for (const l of lines) g.fillText(l.text, l.x, l.y)
  return { url: c.toDataURL('image/png'), pad }
}
