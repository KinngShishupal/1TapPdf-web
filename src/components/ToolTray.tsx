import { tr } from '../lib/i18n'
import { S, useStore } from '../store'
import { chooseImage } from '../lib/actions'
import type { Tool } from '../types'
import { TOOLS } from './tools'

/** Tools that need something in hand first go and get it. */
export function takeTool(t: Tool) {
  const s = S()
  s.setTool(t)
  s.set({ panel: 'none' })
  if (t === 'sign' && !s.prefs.sign) s.set({ dialog: 'sign' })
  if (t === 'image' && !s.prefs.image) chooseImage()
}

export function ToolTray() {
  const tool = useStore((s) => s.tool)
  return (
    <nav className="tray" aria-label={tr('Tools')}>
      {TOOLS.map((t) => (
        <button key={t.id} data-tool={t.id} aria-pressed={tool === t.id} title={`${tr(t.label)} (${t.key})`} onClick={() => takeTool(t.id)}><t.icon /><span>{tr(t.label)}</span></button>
      ))}
    </nav>
  )
}
