'use client'

import { useScene } from '@pascal-app/core'
import { Undo, Redo } from 'lucide-react'
import { useStore } from 'zustand'
import { runUndo, runRedo } from '../../../lib/history'
import { cn } from '../../../lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '../primitives/tooltip'

export function HistoryControl() {
  // zundo attaches `temporal` as a vanilla StoreApi, not a hook — subscribe via useStore.
  const canUndo = useStore(useScene.temporal, (state) => state.pastStates.length > 0)
  const canRedo = useStore(useScene.temporal, (state) => state.futureStates.length > 0)

  return (
    <div className="flex items-center gap-1">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            aria-label="Undo"
            className={cn(
              'flex h-11 w-11 items-center justify-center rounded-xl border border-border/50 bg-secondary transition-colors',
              canUndo
                ? 'text-foreground hover:bg-accent active:bg-accent'
                : 'text-muted-foreground/30 cursor-not-allowed opacity-50'
            )}
            disabled={!canUndo}
            onClick={runUndo}
            type="button"
          >
            <Undo className="h-4 w-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top">Undo (Ctrl+Z)</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            aria-label="Redo"
            className={cn(
              'flex h-11 w-11 items-center justify-center rounded-xl border border-border/50 bg-secondary transition-colors',
              canRedo
                ? 'text-foreground hover:bg-accent active:bg-accent'
                : 'text-muted-foreground/30 cursor-not-allowed opacity-50'
            )}
            disabled={!canRedo}
            onClick={runRedo}
            type="button"
          >
            <Redo className="h-4 w-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top">Redo (Ctrl+Y)</TooltipContent>
      </Tooltip>
    </div>
  )
}
