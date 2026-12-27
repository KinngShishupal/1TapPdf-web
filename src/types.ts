export type Pt = { x: number; y: number }
export type Box = { x: number; y: number; w: number; h: number }
export type FontKey = 'sans' | 'serif' | 'mono' | 'hand'

/**
 * Object coordinates are PDF points in "sheet space": origin at the top-left of the page as it
 * appears before any rotation the user adds, y pointing down. `rot` is clockwise degrees about the centre.
 */
type Base = Box & { id: string; rot: number; opacity: number }

export type TextObj = Base & {
  type: 'text'
  text: string
  /** built-in family; also stands in for letters `face` lacks */
  font: FontKey
  /** a real font from lib/faces.ts, used before `font` */
  face?: string
  /** name of the printed font this line had */
  faceName?: string
  /** the person chose another font, so stop suggesting the original */
  fontPicked?: boolean
  size: number
  color: string
  bold: boolean
  italic: boolean
  align: 'left' | 'center' | 'right'
  bg: string | null
  /** false once the user drags a side handle: text then wraps at `w` */
  auto: boolean
  /** set when this object replaces text already printed on the page */
  cover?: Box & { rot: number; color: string }
}
export type ImageObj = Base & { type: 'image'; src: string; label: 'image' | 'signature' }
/** Points are fractions of the box, so resizing scales the stroke path. */
export type InkObj = Base & { type: 'ink'; pts: [number, number][]; color: string; width: number; marker: boolean }
export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'arrow'
export type ShapeObj = Base & {
  type: 'shape'; kind: ShapeKind; color: string; width: number; fill: string | null
  a: [number, number]; b: [number, number]
}
export type MarkKind = 'highlight' | 'underline' | 'strike'
export type MarkObj = Base & { type: 'mark'; kind: MarkKind; color: string; rects: [number, number, number, number][] }
export type CoverObj = Base & { type: 'white'; color: string }
export type RedactObj = Base & { type: 'redact' }
export type StampObj = Base & { type: 'stamp'; label: string; color: string }
export type TickKind = 'check' | 'cross' | 'dot'
export type TickObj = Base & { type: 'tick'; kind: TickKind; color: string }
export type NoteObj = Base & { type: 'note'; text: string; color: string }
export type LinkObj = Base & { type: 'link'; url: string }

export type Obj =
  | TextObj | ImageObj | InkObj | ShapeObj | MarkObj | CoverObj | RedactObj | StampObj | TickObj | NoteObj | LinkObj

export type Page = {
  id: string
  /** null for a blank page */
  src: string | null
  idx: number
  W: number
  H: number
  /** PDF user space -> sheet space */
  vt: number[]
  /** clockwise rotation added by the user: 0, 90, 180, 270 */
  rot: number
  crop: Box | null
}

export type Decor = {
  watermark: { text: string; color: string; opacity: number; size: number; angle: number }
  numbers: { on: boolean; format: 'n' | 'n/N' | 'Page n'; pos: 'tl' | 'tc' | 'tr' | 'bl' | 'bc' | 'br'; start: number }
  header: string
  footer: string
}

export type FieldValue = string | boolean
export type Forms = Record<string, Record<string, FieldValue>>

export type Doc = {
  pages: Page[]
  objects: Record<string, Obj[]>
  decor: Decor
  forms: Forms
}

export type Tool =
  | 'select' | 'edit' | 'text' | 'pen' | 'marker' | 'mark' | 'shape' | 'white' | 'redact'
  | 'image' | 'sign' | 'stamp' | 'tick' | 'note' | 'link' | 'crop'
