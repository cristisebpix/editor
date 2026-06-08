'use client'

import { useEditor } from '@pascal-app/editor'
import { useViewer } from '@pascal-app/viewer'
import { cn } from '@/lib/utils'
import { Camera, Eye, Sparkles } from 'lucide-react'

export function StudioPanel() {
  const isPreview = useEditor((s) => s.isPreviewMode)
  const setPreviewMode = useEditor((s) => s.setPreviewMode)
  const shading = useViewer((s) => s.shading)
  const setShading = useViewer((s) => s.setShading)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-2">
      <p className="text-muted-foreground text-xs leading-relaxed">
        Walkthrough preview and presentation settings. Cloud renders and share links are part of
        Pascal&apos;s hosted Studio — not in the open-source repo.
      </p>

      <button
        className={cn(
          'flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors',
          isPreview
            ? 'border-foreground/20 bg-accent ring-1 ring-border/60'
            : 'border-border/60 bg-card/60 hover:bg-accent/50',
        )}
        onClick={() => setPreviewMode(!isPreview)}
        type="button"
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
          <Eye aria-hidden className="h-5 w-5" />
        </span>
        <span>
          <span className="block font-medium text-sm">
            {isPreview ? 'Exit preview' : 'Enter preview'}
          </span>
          <span className="text-muted-foreground text-xs">
            Presentation camera — also via command palette (Ctrl+K)
          </span>
        </span>
      </button>

      <div className="rounded-xl border border-border/60 bg-card/40 p-3">
        <p className="mb-2 font-medium text-xs">Shading</p>
        <div className="flex gap-2">
          {(['solid', 'rendered'] as const).map((id) => (
            <button
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs transition-colors',
                shading === id
                  ? 'border-foreground/20 bg-accent'
                  : 'border-border/50 hover:bg-accent/40',
              )}
              key={id}
              onClick={() => setShading(id)}
              type="button"
            >
              {id === 'rendered' ? (
                <Sparkles aria-hidden className="h-3.5 w-3.5" />
              ) : (
                <Camera aria-hidden className="h-3.5 w-3.5" />
              )}
              {id === 'solid' ? 'Solid' : 'Rendered'}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground leading-relaxed">
        Export GLB/STL/OBJ from the <strong className="text-foreground">Settings</strong> tab. Scene
        themes are in the top toolbar.
      </p>
    </div>
  )
}
