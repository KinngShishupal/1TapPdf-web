import type { Box, Page, Pt } from '../types'

/** [a b c d e f]: x' = ax + cy + e, y' = bx + dy + f */
export type Mat = number[]

export const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
]
export const invert = (m: Mat): Mat => {
  const d = m[0] * m[3] - m[1] * m[2]
  return [
    m[3] / d, -m[1] / d, -m[2] / d, m[0] / d,
    (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d,
  ]
}
export const apply = (m: Mat, p: Pt): Pt => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] })

export const rotate = (p: Pt, deg: number): Pt => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }
}

export const center = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })

/** Maps a w×h box with a bottom-left, y-up origin (what pdf-lib draws in) to PDF user space. */
export const boxToPdf = (vt: Mat, b: Box, rot: number): Mat => {
  const r = (rot * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), o = center(b)
  const place: Mat = [c, s, -s, c, o.x, o.y]
  return mul(invert(vt), mul(place, [1, 0, 0, -1, -b.w / 2, b.h / 2]))
}

export const rectOf = (a: Pt, b: Pt): Box => ({
  x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y),
})

/** Axis-aligned bounds of a transformed rectangle [x0, y0, x1, y1]. */
export const mapRect = (m: Mat, r: number[]): Box =>
  rectOf(apply(m, { x: r[0], y: r[1] }), apply(m, { x: r[2], y: r[3] }))

export const visible = (p: Page): Box => p.crop ?? { x: 0, y: 0, w: p.W, h: p.H }
export const displaySize = (p: Page) => {
  const v = visible(p)
  return p.rot % 180 ? { w: v.h, h: v.w } : { w: v.w, h: v.h }
}

/** Resize about the opposite handle, honouring rotation. hx/hy are -1, 0 or 1. */
export const resizeBox = (b: Box, rot: number, hx: number, hy: number, nw: number, nh: number): Box => {
  const d = rotate({ x: ((nw - b.w) * hx) / 2, y: ((nh - b.h) * hy) / 2 }, rot), c = center(b)
  return { x: c.x + d.x - nw / 2, y: c.y + d.y - nh / 2, w: nw, h: nh }
}
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const uid = () => crypto.randomUUID().slice(0, 12)
