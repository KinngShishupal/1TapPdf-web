import { tr } from '../lib/i18n'
import { useEffect, useRef, type ReactNode } from 'react'
import { IoClose } from 'react-icons/io5'
import { Badge, type KitKey } from './kit'

export function Dialog({ title, note, kit, onClose, children, wide }: { title: string; note?: string; kit?: KitKey; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); d.querySelector<HTMLElement>('input:not([type=color]):not([type=checkbox]):not([type=radio])')?.focus(); return () => d.close() }, [])
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }}
      onPointerDown={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="dialog-body">
        <header>{kit && <Badge kit={kit} size={38} />}<div className="grow"><h2>{title}</h2>{note && <p>{note}</p>}</div><button className="icon" aria-label={tr('Close')} onClick={onClose}><IoClose /></button></header>
        {children}
      </div>
    </dialog>
  )
}
