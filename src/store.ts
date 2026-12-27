import { create } from 'zustand'
import type { Decor, Doc, FieldValue, FontKey, MarkKind, Obj, Page, Pt, ShapeKind, TickKind, Tool } from './types'
import { language, tr, type Language } from './lib/i18n'
import { noDecor } from './lib/decor'
import { clamp, uid } from './lib/geom'
import { refit } from './lib/text'

export const emptyDoc = (): Doc => ({ pages: [], objects: {}, decor: noDecor, forms: {} })

export type Prefs = {
  text: { font: FontKey; size: number; color: string; bold: boolean; italic: boolean }
  pen: { color: string; width: number }
  marker: { color: string; width: number }
  mark: { kind: MarkKind; color: string }
  shape: { kind: ShapeKind; color: string; width: number; fill: string | null }
  tick: { kind: TickKind; color: string }
  stamp: { label: string; color: string }
  white: string
  /** the picture or signature waiting to be placed */
  image: { src: string; w: number; h: number } | null
  sign: { src: string; w: number; h: number } | null
}
export type Panel = 'none' | 'find' | 'decor'
export type Theme = 'system' | 'light' | 'dark'
/** Which toolkit tile the export dialog is serving. */
export type Job = 'save' | 'compress' | 'split' | 'convert'
type Toast = { id: number; text: string; bad?: boolean }

type State = {
  docId: string
  name: string
  doc: Doc
  past: Doc[]
  future: Doc[]
  tag: string | null
  tool: Tool
  prefs: Prefs
  zoom: number
  sel: { page: string; id: string } | null
  editing: string | null
  current: string | null
  picked: string[]
  panel: Panel
  dialog: 'none' | 'sign' | 'export' | 'commands' | 'keys' | 'settings'
  job: Job
  wheel: { x: number; y: number; page: string; at: Pt } | null
  strip: boolean
  theme: Theme
  language: Language
  busy: string | null
  toasts: Toast[]

  set: (s: Partial<State>) => void
  setTool: (t: Tool) => void
  pref: <K extends keyof Prefs>(k: K, v: Prefs[K] extends object | null ? Partial<Prefs[K]> | null : Prefs[K]) => void
  /** Change the document. Consecutive edits with the same tag share one undo step. */
  edit: (fn: (d: Doc) => Doc, tag?: string) => void
  undo: () => void
  redo: () => void
  toast: (text: string, bad?: boolean) => void

  add: (page: string, ...o: Obj[]) => void
  patch: (page: string, id: string, p: Partial<Obj> | ((o: Obj) => Obj), tag?: string) => void
  remove: (page: string, id: string) => void
  setPages: (fn: (p: Page[]) => Page[]) => void
  rotatePages: (ids: string[], by: number) => void
  duplicatePages: (ids: string[]) => void
  deletePages: (ids: string[]) => void
  insertPages: (pages: Page[], after: string | null) => void
  field: (src: string, name: string, v: FieldValue) => void
  decor: (p: Partial<Decor>) => void
}

const readTheme = () => (localStorage.getItem('1tap.theme') as Theme) || 'system'
let toastId = 0

export const useStore = create<State>()((set, get) => ({
  docId: '', name: '', doc: emptyDoc(), past: [], future: [], tag: null,
  tool: 'select',
  prefs: {
    text: { font: 'sans', size: 14, color: '#111827', bold: false, italic: false },
    pen: { color: '#2563eb', width: 2 }, marker: { color: '#fde047', width: 14 },
    mark: { kind: 'highlight', color: '#fde047' }, shape: { kind: 'rect', color: '#dc2626', width: 2, fill: null },
    tick: { kind: 'check', color: '#111827' }, stamp: { label: 'APPROVED', color: '#059669' }, white: '#ffffff', image: null, sign: null,
  },
  zoom: 1, sel: null, editing: null, current: null, picked: [], panel: 'none', dialog: 'none', job: 'save', wheel: null,
  strip: window.innerWidth > 900, theme: readTheme(), language, busy: null, toasts: [],

  set,
  setTool: (tool) => set({ tool, sel: null, editing: null, wheel: null }),
  pref: (k, v) => set((s) => ({
    prefs: { ...s.prefs, [k]: v && typeof v === 'object' ? { ...(s.prefs[k] as object), ...v } : v },
  })),
  edit: (fn, tag) => set((s) => {
    const doc = fn(s.doc)
    if (doc === s.doc) return s
    const merge = !!tag && tag === s.tag
    return { doc, past: merge ? s.past : [...s.past.slice(-99), s.doc], future: [], tag: tag ?? null }
  }),
  undo: () => set((s) => s.past.length
    ? { doc: s.past.at(-1)!, past: s.past.slice(0, -1), future: [s.doc, ...s.future], tag: null, sel: null, editing: null } : s),
  redo: () => set((s) => s.future.length
    ? { doc: s.future[0], future: s.future.slice(1), past: [...s.past, s.doc], tag: null, sel: null, editing: null } : s),
  toast: (text, bad) => {
    const id = ++toastId
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, bad }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), bad ? 8000 : 5000)
  },

  add: (page, ...o) => get().edit((d) => ({ ...d, objects: { ...d.objects, [page]: [...(d.objects[page] ?? []), ...o] } })),
  patch: (page, id, p, tag) => get().edit((d) => ({
    ...d, objects: {
      ...d.objects, [page]: (d.objects[page] ?? []).map((o) => {
        if (o.id !== id) return o
        const n = typeof p === 'function' ? p(o) : ({ ...o, ...p } as Obj)
        return n.type === 'text' ? refit(n) : n
      }),
    },
  }), tag),
  remove: (page, id) => {
    get().edit((d) => ({ ...d, objects: { ...d.objects, [page]: (d.objects[page] ?? []).filter((o) => o.id !== id) } }))
    set({ sel: null, editing: null })
  },
  setPages: (fn) => get().edit((d) => ({ ...d, pages: fn(d.pages) })),
  rotatePages: (ids, by) => get().setPages((ps) => ps.map((p) => (ids.includes(p.id) ? { ...p, rot: (p.rot + by + 360) % 360 } : p))),
  duplicatePages: (ids) => get().edit((d) => {
    const objects = { ...d.objects }
    const pages = d.pages.flatMap((p) => {
      if (!ids.includes(p.id)) return [p]
      const id = uid()
      objects[id] = (d.objects[p.id] ?? []).map((o) => ({ ...o, id: uid() }))
      return [p, { ...p, id }]
    })
    return { ...d, pages, objects }
  }),
  deletePages: (ids) => {
    const { doc, edit, toast } = get()
    if (doc.pages.every((p) => ids.includes(p.id))) return toast(tr('A document needs at least one page.'), true)
    edit((d) => ({ ...d, pages: d.pages.filter((p) => !ids.includes(p.id)) }))
    set({ sel: null, picked: [] })
  },
  insertPages: (pages, after) => get().setPages((ps) => {
    const i = after ? ps.findIndex((p) => p.id === after) + 1 : ps.length
    return [...ps.slice(0, i), ...pages, ...ps.slice(i)]
  }),
  field: (src, name, v) => get().edit((d) => ({ ...d, forms: { ...d.forms, [src]: { ...d.forms[src], [name]: v } } }), `field:${src}:${name}`),
  decor: (p) => get().edit((d) => ({ ...d, decor: { ...d.decor, ...p } }), `decor:${Object.keys(p)}`),
}))

export const S = () => useStore.getState()
/** On while two fingers are zooming, so the first finger's stroke or drag is dropped. */
export const pinch = { on: false }
export const setZoom = (z: number) => useStore.setState({ zoom: clamp(z, 0.2, 5) })
export const selected = (s: State): Obj | null => (s.sel ? (s.doc.objects[s.sel.page] ?? []).find((o) => o.id === s.sel!.id) ?? null : null)
