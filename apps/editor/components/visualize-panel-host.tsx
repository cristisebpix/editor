'use client'

import { Wand2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { VisualizeModal } from './visualize-modal'

/**
 * Sidebar panel for the Visualize tab. Selecting the tab auto-opens the
 * full-screen visualizer; the panel also offers a button to reopen it.
 */
export function VisualizePanelHost() {
  const [open, setOpen] = useState(false)

  // Auto-open the modal the first time the tab is shown.
  useEffect(() => {
    setOpen(true)
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 py-3">
      <p className="text-muted-foreground text-xs leading-relaxed">
        Turn your plan into photorealistic renders — a bird&apos;s-eye view of the whole home and a
        consistent design for every room, powered by Nano Banana.
      </p>
      <button
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2.5 font-medium text-sm text-white transition-opacity hover:opacity-90"
        onClick={() => setOpen(true)}
        type="button"
      >
        <Wand2 className="h-4 w-4" /> Open Visualizer
      </button>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        Pick from 40 design styles, then generate. Each room is rendered to match the styled floor
        plan so the whole home stays consistent.
      </p>

      {open ? <VisualizeModal onClose={() => setOpen(false)} /> : null}
    </div>
  )
}
