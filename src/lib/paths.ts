/** Shapes drawn identically on screen (SVG) and in the exported PDF. */
export const inkPath = (pts: [number, number][], w: number, h: number) => {
  const p = pts.map(([x, y]) => [x * w, y * h]), f = (n: number) => n.toFixed(2)
  if (p.length < 3) return `M${f(p[0][0])} ${f(p[0][1])} L${f((p[1] ?? p[0])[0] + 0.01)} ${f((p[1] ?? p[0])[1])}`
  let d = `M${f(p[0][0])} ${f(p[0][1])}`
  for (let i = 1; i < p.length - 1; i++) {
    d += ` Q${f(p[i][0])} ${f(p[i][1])} ${f((p[i][0] + p[i + 1][0]) / 2)} ${f((p[i][1] + p[i + 1][1]) / 2)}`
  }
  const l = p[p.length - 1]
  return `${d} L${f(l[0])} ${f(l[1])}`
}
export const tickPath = { check: 'M0.08 0.55 L0.38 0.85 L0.92 0.16', cross: 'M0.15 0.15 L0.85 0.85 M0.85 0.15 L0.15 0.85' }
export const scalePath = (d: string, w: number, h: number) => {
  let i = 0
  return d.replace(/[\d.]+/g, (n) => String(+n * (i++ % 2 ? h : w)))
}
export const arrowHead = (a: number[], b: number[], width: number) => {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]), l = 6 + width * 3
  const p = (s: number) => `${(b[0] - l * Math.cos(t + s)).toFixed(2)} ${(b[1] - l * Math.sin(t + s)).toFixed(2)}`
  return `M${p(0.45)} L${b[0].toFixed(2)} ${b[1].toFixed(2)} L${p(-0.45)}`
}
export const stampSize = (label: string, w: number, h: number) => Math.min(h * 0.5, (w * 0.86) / (label.length * 0.68))
