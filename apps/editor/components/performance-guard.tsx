'use client'

import { useScene } from '@pascal-app/editor'
import { useViewer } from '@pascal-app/viewer'
import { Sparkles, X, Zap } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

/**
 * Heavy scenes (lots of furniture/trees) in "Rendered" shading (SSGI + denoise)
 * can overwhelm the WebGPU renderer and crash the tab. When a scene crosses a
 * size threshold we drop to the much cheaper "Solid" shading once, and tell the
 * user how to turn the pretty mode back on.
 */
const HEAVY_ITEM_COUNT = 30

export function PerformanceGuard() {
  const itemCount = useScene((s) => {
    let count = 0
    for (const node of Object.values(s.nodes)) {
      if ((node as { type?: string }).type === 'item') count++
    }
    return count
  })
  const shading = useViewer((s) => s.shading)
  const setShading = useViewer((s) => s.setShading)

  const handledRef = useRef(false)
  const [notice, setNotice] = useState(false)

  useEffect(() => {
    if (handledRef.current) return
    if (itemCount >= HEAVY_ITEM_COUNT && shading === 'rendered') {
      handledRef.current = true
      setShading('solid')
      setNotice(true)
    }
  }, [itemCount, shading, setShading])

  if (!notice) return null

  return (
    <div className="pointer-events-auto absolute bottom-4 left-1/2 z-50 w-full max-w-md -translate-x-1/2 rounded-xl border border-border/70 bg-background/95 p-3 shadow-xl backdrop-blur">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
          <Zap aria-hidden className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm">Switched to Solid shading for performance</p>
          <p className="mt-1 text-muted-foreground text-xs leading-relaxed">
            This scene is large, so the heavy “Rendered” mode was turned off to keep things smooth.
            Turn it back on anytime in the <strong className="text-foreground">Studio</strong> tab
            (sidebar) → <strong className="text-foreground">Shading</strong> →{' '}
            <strong className="text-foreground">Rendered</strong>.
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <button
              className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-2.5 py-1.5 font-medium text-background text-xs hover:bg-foreground/90"
              onClick={() => {
                setShading('rendered')
                setNotice(false)
              }}
              type="button"
            >
              <Sparkles aria-hidden className="h-3.5 w-3.5" />
              Use Rendered anyway
            </button>
            <button
              className="rounded-lg border border-border/70 px-2.5 py-1.5 font-medium text-xs hover:bg-accent/50"
              onClick={() => setNotice(false)}
              type="button"
            >
              Keep Solid
            </button>
          </div>
        </div>
        <button
          aria-label="Dismiss"
          className="rounded-md p-1 text-muted-foreground hover:bg-accent/50"
          onClick={() => setNotice(false)}
          type="button"
        >
          <X aria-hidden className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
