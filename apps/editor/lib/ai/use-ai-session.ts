'use client'

import { useSyncExternalStore } from 'react'

/**
 * Tracks which SQLite-backed scene the AI Chat should edit. The chat agent
 * mutates a stored scene server-side and the open tab applies changes via SSE,
 * so chat is only "live" when the editor is on a `/scene/[id]` route. The
 * `SceneLoader` sets this id on mount; the Chat panel reads it.
 */

let activeSceneId: string | null = null
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

export function setActiveSceneId(id: string | null): void {
  if (activeSceneId === id) return
  activeSceneId = id
  emit()
}

export function getActiveSceneId(): string | null {
  return activeSceneId
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useActiveSceneId(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => activeSceneId,
    () => null,
  )
}
