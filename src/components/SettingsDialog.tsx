import { tr } from '../lib/i18n'
import type { IconType } from 'react-icons'
import { IoDesktopOutline, IoMoonOutline, IoSunnyOutline } from 'react-icons/io5'
import { S, useStore, type Theme } from '../store'
import { applyLanguage, type Language } from '../lib/i18n'
import { goTo } from './PageStrip'
import { Dialog } from './Dialog'

const THEMES: { value: Theme; label: string; icon: IconType; swatch: [string, string] }[] = [
  { value: 'system', label: 'System', icon: IoDesktopOutline, swatch: ['#F5F5FA', '#07070F'] },
  { value: 'light', label: 'Light', icon: IoSunnyOutline, swatch: ['#F5F5FA', '#FFFFFF'] },
  { value: 'dark', label: 'Dark', icon: IoMoonOutline, swatch: ['#07070F', '#181828'] },
]
// Each name is in its own script, so anyone can find theirs.
const LANGUAGES: { value: Language; name: string; english: string; letter: string }[] = [
  { value: 'en', name: 'English', english: 'English', letter: 'A' },
  { value: 'hi', name: 'हिन्दी', english: 'Hindi', letter: 'अ' },
]
const choose = (language: Language) => {
  const at = S().current
  applyLanguage(language)
  S().set({ language })
  if (at) requestAnimationFrame(() => goTo(at)) // the redraw starts at the top
}

export function SettingsDialog() {
  const theme = useStore((s) => s.theme), language = useStore((s) => s.language)
  return (
    <Dialog title={tr('Settings')} kit="settings" onClose={() => S().set({ dialog: 'none' })}>
      <h3 className="overline">{tr('Theme')}</h3>
      <div className="themes" role="radiogroup" aria-label={tr('Theme')}>{THEMES.map((t) => (
        <label key={t.value}>
          <input type="radio" name="theme" checked={theme === t.value} onChange={() => S().set({ theme: t.value })} />
          <span className="theme-swatch" style={{ background: `linear-gradient(90deg, ${t.swatch[0]} 50%, ${t.swatch[1]} 50%)` }}><i><t.icon /></i></span>
          {tr(t.label)}
        </label>
      ))}</div>
      <h3 className="overline">{tr('Language')}</h3>
      <div className="langs" role="radiogroup" aria-label={tr('Language')}>{LANGUAGES.map((l) => (
        <label key={l.value} lang={l.value}>
          <i>{l.letter}</i><span><strong>{l.name}</strong>{l.name !== l.english && <small lang="en">{l.english}</small>}</span>
          <input type="radio" name="language" checked={language === l.value} onChange={() => choose(l.value)} />
        </label>
      ))}</div>
    </Dialog>
  )
}
