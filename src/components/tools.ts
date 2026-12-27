import {
  Check, Crop, Eraser, Highlighter, Image, Link2, MousePointer2, PenLine, PencilLine, ScanEye, Shapes, Signature, Stamp,
  StickyNote, TextCursorInput, Type, type LucideIcon,
} from 'lucide-react'
import type { Tool } from '../types'

export type ToolInfo = { id: Tool; label: string; icon: LucideIcon; key: string; hint: string }
export const TOOLS: ToolInfo[] = [
  { id: 'select', label: 'Select', icon: MousePointer2, key: 'V', hint: 'Tap anything you added to move, resize or turn it. Form fields are live too.' },
  { id: 'edit', label: 'Edit text', icon: TextCursorInput, key: 'E', hint: 'Tap a line of printed text and type over it.' },
  { id: 'text', label: 'Add text', icon: Type, key: 'T', hint: 'Tap where the text should go.' },
  { id: 'sign', label: 'Sign', icon: Signature, key: 'S', hint: 'Tap where your signature goes.' },
  { id: 'pen', label: 'Draw', icon: PenLine, key: 'P', hint: 'Draw anywhere on the page.' },
  { id: 'marker', label: 'Marker', icon: PencilLine, key: 'M', hint: 'Freehand see-through ink, good for scans.' },
  { id: 'mark', label: 'Highlight', icon: Highlighter, key: 'H', hint: 'Drag across words. It snaps to the lines you touch.' },
  { id: 'shape', label: 'Shape', icon: Shapes, key: 'R', hint: 'Drag to draw. Hold Shift for squares, circles and straight lines.' },
  { id: 'image', label: 'Picture', icon: Image, key: 'I', hint: 'Tap where the picture goes.' },
  { id: 'stamp', label: 'Stamp', icon: Stamp, key: 'A', hint: 'Tap to stamp the page.' },
  { id: 'tick', label: 'Tick', icon: Check, key: 'C', hint: 'Tap boxes on forms that can’t be typed into.' },
  { id: 'note', label: 'Note', icon: StickyNote, key: 'N', hint: 'Tap to pin a comment other PDF readers can open.' },
  { id: 'link', label: 'Link', icon: Link2, key: 'L', hint: 'Drag over the area that should be clickable.' },
  { id: 'white', label: 'Cover up', icon: Eraser, key: 'W', hint: 'Drag to paint over something. The text underneath can still be copied; use Redact for secrets.' },
  { id: 'redact', label: 'Redact', icon: ScanEye, key: 'X', hint: 'Drag over anything private. On export, that page becomes a picture with the content removed for good.' },
  { id: 'crop', label: 'Crop', icon: Crop, key: 'K', hint: 'Drag the part of the page to keep. Cropping hides the rest; it doesn’t erase it.' },
]
export const toolInfo = (t: Tool) => TOOLS.find((x) => x.id === t)!
