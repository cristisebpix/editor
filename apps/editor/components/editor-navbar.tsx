'use client'

import type { SaveStatus } from '@pascal-app/editor'
import { cn } from '@/lib/utils'
import { CloudUpload } from 'lucide-react'
import Link from 'next/link'
import { useScene } from '@pascal-app/core'
import { applySceneGraphToEditor, type SceneGraph } from '@pascal-app/editor'
import { useCallback, useState } from 'react'

const SAVE_LABELS: Record<SaveStatus, string> = {
  idle: '',
  pending: 'Unsaved changes',
  saving: 'Saving…',
  saved: 'Saved locally',
  paused: 'Autosave paused',
  error: 'Save error',
}

export type EditorSaveControlsProps = {
  title?: string
  saveStatus?: SaveStatus
  sceneId?: string
  sceneVersion?: number
}

export function EditorSaveControls({
  title = 'Untitled project',
  saveStatus = 'idle',
  sceneId,
  sceneVersion,
}: EditorSaveControlsProps) {
  const [serverStatus, setServerStatus] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const handleSaveToServer = useCallback(async () => {
    const nodes = useScene.getState().nodes
    const rootNodeIds = useScene.getState().rootNodeIds
    const graph: SceneGraph = { nodes, rootNodeIds }

    setIsSaving(true)
    setServerStatus(null)
    try {
      if (sceneId) {
        const response = await fetch(`/api/scenes/${sceneId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(sceneVersion !== undefined ? { 'If-Match': String(sceneVersion) } : {}),
          },
          body: JSON.stringify({ name: title, graph }),
        })
        if (!response.ok) {
          setServerStatus(`Server save failed (${response.status})`)
          return
        }
        setServerStatus('Saved to server')
        return
      }

      const response = await fetch('/api/scenes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: title, graph }),
      })
      if (!response.ok) {
        setServerStatus(`Create failed (${response.status})`)
        return
      }
      const meta = (await response.json()) as { id: string; graph?: SceneGraph }
      setServerStatus('Created on server')
      if (meta.graph) applySceneGraphToEditor(meta.graph)
      window.location.href = `/scene/${meta.id}`
    } catch (error) {
      setServerStatus(error instanceof Error ? error.message : 'Save failed')
    } finally {
      setIsSaving(false)
    }
  }, [sceneId, sceneVersion, title])

  const statusText = serverStatus || SAVE_LABELS[saveStatus]

  return (
    <div className="flex h-full shrink-0 items-center gap-2 px-2" data-testid="editor-save-controls">
      {statusText ? (
        <span
          className={cn(
            'hidden whitespace-nowrap text-xs sm:inline',
            saveStatus === 'error' || serverStatus?.toLowerCase().includes('failed')
              ? 'text-destructive'
              : 'text-muted-foreground',
          )}
        >
          {statusText}
        </span>
      ) : null}
      <button
        className="inline-flex h-full items-center gap-1.5 px-2.5 font-medium text-muted-foreground/80 text-xs transition-colors hover:bg-black/5 hover:text-foreground/90 disabled:opacity-50 dark:hover:bg-white/8"
        disabled={isSaving}
        onClick={handleSaveToServer}
        title="Save to local SQLite via /api/scenes"
        type="button"
      >
        <CloudUpload aria-hidden className="h-3.5 w-3.5" />
        {isSaving ? 'Saving…' : sceneId ? 'Save' : 'Save to server'}
      </button>
      <Link
        className="inline-flex h-full items-center px-2.5 font-medium text-muted-foreground/80 text-xs transition-colors hover:bg-black/5 hover:text-foreground/90 dark:hover:bg-white/8"
        href="/projects"
      >
        Projects
      </Link>
    </div>
  )
}

export function EditorNavbar({ title = 'Untitled project' }: { title?: string }) {
  return (
    <div
      className="flex h-11 shrink-0 items-center gap-3 border-border/40 border-b bg-sidebar/90 px-4 backdrop-blur-sm"
      data-testid="editor-navbar"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-foreground font-bold text-[10px] text-background">
          3D
        </span>
        <span className="truncate font-semibold text-sm tracking-tight">{title}</span>
      </div>
    </div>
  )
}
