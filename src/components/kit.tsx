import type { CSSProperties } from 'react'
import type { IconType } from 'react-icons'
import { IoContract, IoCreate, IoCut, IoGitMerge, IoPencil, IoSaveOutline, IoSettings, IoSwapHorizontal } from 'react-icons/io5'

/** The mobile app's toolkit: same names, icons and colours (DocKeeper/src/lib/tools.ts). */
export type KitKey = 'edit' | 'sign' | 'merge' | 'compress' | 'convert' | 'split' | 'save' | 'settings'
export const KIT: Record<KitKey, { title: string; tagline: string; icon: IconType; colors: [string, string] }> = {
  edit: { title: 'Edit', tagline: 'Mark up & organize', icon: IoPencil, colors: ['#6366F1', '#06B6D4'] },
  merge: { title: 'Merge', tagline: 'Combine files into one', icon: IoGitMerge, colors: ['#7C5CFF', '#B18CFF'] },
  compress: { title: 'Compress', tagline: 'Shrink the file size', icon: IoContract, colors: ['#00C9A7', '#3BF5B5'] },
  sign: { title: 'Sign', tagline: 'Draw, place, done', icon: IoCreate, colors: ['#F72585', '#B5179E'] },
  convert: { title: 'Convert', tagline: 'Photos to PDF & back', icon: IoSwapHorizontal, colors: ['#3A86FF', '#4CC9F0'] },
  split: { title: 'Split', tagline: 'Extract any pages', icon: IoCut, colors: ['#FFB703', '#FB8500'] },
  save: { title: 'Export', tagline: '', icon: IoSaveOutline, colors: ['#8B5CF6', '#EC4899'] },
  settings: { title: 'Settings', tagline: '', icon: IoSettings, colors: ['#8B5CF6', '#EC4899'] },
}
export function Badge({ kit, size = 44 }: { kit: KitKey; size?: number }) {
  const { icon: Icon, colors: [a, b] } = KIT[kit]
  return <span className="badge" aria-hidden style={{ '--a': a, '--b': b, '--s': `${size}px` } as CSSProperties}><Icon /></span>
}
