import { useEffect, useRef, useState } from 'react'
import type { RenderTask } from 'pdfjs-dist'
import type { Page } from '../types'
import { renderPage, sources } from '../lib/pdf'

/** True once the element has come near the viewport. */
export function useNear(ref: React.RefObject<HTMLElement | null>, margin = '900px') {
  const [near, setNear] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: margin })
    io.observe(ref.current!)
    return () => io.disconnect()
  }, [ref, margin])
  return near
}

export function PageCanvas({ page, scale, live, forms }: { page: Page; scale: number; live: boolean; forms?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { src, idx, W, H } = page
  useEffect(() => {
    if (!live || !src) return
    let task: RenderTask | null = null, off = false
    const timer = setTimeout(async () => {
      const p = await sources.get(src)?.doc.getPage(idx + 1)
      if (!p || off) return
      const k = Math.min(scale * Math.min(devicePixelRatio || 1, 2), Math.sqrt(16e6 / (W * H)))
      // Draw off screen, then swap, so zooming never flashes white.
      const buffer = document.createElement('canvas')
      task = await renderPage(p, buffer, k, { forms, screen: true })
      if (off) return task.cancel()
      try { await task.promise } catch { return }
      const c = ref.current
      if (off || !c) return
      c.width = buffer.width; c.height = buffer.height
      c.getContext('2d')!.drawImage(buffer, 0, 0)
    }, 60)
    return () => { off = true; clearTimeout(timer); task?.cancel() }
  }, [src, idx, W, H, scale, live, forms])
  return <canvas ref={ref} className="page-canvas" />
}
