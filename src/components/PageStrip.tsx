import { tr, pagesText } from '../lib/i18n'
import { memo, useRef, useState } from 'react'
import { IoAddCircleOutline, IoDocumentOutline, IoCopyOutline, IoRefreshOutline, IoTrashOutline } from 'react-icons/io5'
import type { Page } from '../types'
import { S, useStore } from '../store'
import { displaySize, visible } from '../lib/geom'
import { PDF_OR_IMAGE, addBlank, addPagesFrom, pickFiles } from '../lib/actions'
import { Objects } from './ObjectBody'
import { PageCanvas, useNear } from './PageCanvas'

const EMPTY: never[] = []
export const goTo = (id: string) => {
  useStore.setState({ current: id })
  document.querySelector(`[data-page="${id}"]`)?.scrollIntoView({ block: 'start' })
}

export function PageStrip() {
  const pages = useStore((s) => s.doc.pages), picked = useStore((s) => s.picked), current = useStore((s) => s.current), open = useStore((s) => s.strip)
  const [over, setOver] = useState<number | null>(null)
  const drag = useRef<string[]>([]), anchor = useRef(0)
  if (!open) return null
  const target = picked.length ? picked : current ? [current] : []
  const click = (e: React.MouseEvent, i: number) => {
    const id = pages[i].id
    if (e.shiftKey) {
      const [a, b] = [anchor.current, i].sort((x, y) => x - y)
      return S().set({ picked: pages.slice(a, b + 1).map((p) => p.id) })
    }
    anchor.current = i
    if (e.ctrlKey || e.metaKey) return S().set({ picked: picked.includes(id) ? picked.filter((x) => x !== id) : [...(picked.length ? picked : current && current !== id ? [current] : []), id] })
    S().set({ picked: [] })
    goTo(id)
    if (window.innerWidth <= 760) S().set({ strip: false })
  }
  const drop = (i: number) => {
    const ids = drag.current
    setOver(null)
    if (!ids.length) return
    S().setPages((ps) => {
      const moving = ps.filter((p) => ids.includes(p.id)), before = ps.slice(0, i).filter((p) => !ids.includes(p.id))
      return [...before, ...moving, ...ps.slice(i).filter((p) => !ids.includes(p.id))]
    })
    drag.current = []
  }
  const label = (action: string) => tr(action) + (picked.length > 1 ? ` · ${pagesText(picked.length)}` : '')
  return (
    <aside className="strip" aria-label={tr('Pages')}>
      <div className="strip-tools">
        <button className="icon" aria-label={label('Rotate')} title={label('Rotate')} onClick={() => S().rotatePages(target, 90)}><IoRefreshOutline /></button>
        <button className="icon" aria-label={label('Duplicate')} title={label('Duplicate')} onClick={() => S().duplicatePages(target)}><IoCopyOutline /></button>
        <button className="icon" aria-label={label('Delete')} title={label('Delete')} onClick={() => S().deletePages(target)}><IoTrashOutline /></button>
      </div>
      <ol onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null) }}>
        {pages.map((p, i) => (
          <li key={p.id} className={over === i ? 'drop-before' : over === pages.length && i === pages.length - 1 ? 'drop-after' : ''}
            draggable onDragStart={(e) => { drag.current = picked.includes(p.id) ? picked : [p.id]; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-page', p.id) }}
            onDragEnd={() => { drag.current = []; setOver(null) }}
            onDragOver={(e) => {
              if (!drag.current.length) return
              e.preventDefault()
              const r = e.currentTarget.getBoundingClientRect()
              setOver(e.clientY > r.top + r.height / 2 ? i + 1 : i)
            }}
            onDrop={(e) => { if (drag.current.length) { e.preventDefault(); drop(over ?? i) } }}>
            <button aria-current={current === p.id} aria-pressed={picked.includes(p.id)} aria-label={tr('Page {n}', { n: i + 1 })} onClick={(e) => click(e, i)}
              onKeyDown={(e) => {
                const d = e.altKey && e.key === 'ArrowUp' ? -1 : e.altKey && e.key === 'ArrowDown' ? 1 : 0
                if (!d || i + d < 0 || i + d >= pages.length) return
                e.preventDefault(); drag.current = [p.id]; drop(d < 0 ? i - 1 : i + 2)
              }}><Thumb page={p} /><span>{i + 1}</span></button>
          </li>
        ))}
      </ol>
      <div className="strip-tools bottom">
        <button className="btn" onClick={async () => addPagesFrom(await pickFiles(PDF_OR_IMAGE))}><IoDocumentOutline /> {tr('Add file')}</button>
        <button className="icon" aria-label={tr('Add blank page')} title={tr('Add blank page')} onClick={() => addBlank()}><IoAddCircleOutline /></button>
      </div>
    </aside>
  )
}

const Thumb = memo(function Thumb({ page }: { page: Page }) {
  const ref = useRef<HTMLDivElement>(null), near = useNear(ref, '400px'), list = useStore((s) => s.doc.objects[page.id] ?? EMPTY)
  const d = displaySize(page), v = visible(page), k = Math.min(96 / d.w, 130 / d.h)
  return (
    <div ref={ref} className="thumb" style={{ width: d.w * k, height: d.h * k }}>
      <div className="rotor" style={{ width: v.w * k, height: v.h * k, transform: `translate(-50%, -50%) rotate(${page.rot}deg)` }}>
        <div className="clip">
          <div className="pts" style={{ width: page.W, height: page.H, transform: `scale(${k})`, left: -v.x * k, top: -v.y * k }}>
            <PageCanvas page={page} scale={k} live={near} />{near && <Objects list={list} />}
          </div>
        </div>
      </div>
    </div>
  )
})
