'use client'

import { useEditor } from '@pascal-app/editor'
import { useEffect } from 'react'
import { seedDefaultPaintMaterial } from '@/components/material-paint-sidebar'

/**
 * When paint mode is entered (Build tile or Ctrl+K), open the Build sidebar and seed a
 * default swatch so the picker is never empty.
 */
export function MaterialPaintModeSync() {
  const mode = useEditor((s) => s.mode)

  useEffect(() => {
    if (mode !== 'material-paint') return
    const editor = useEditor.getState()
    if (editor.activeSidebarPanel !== 'build') {
      editor.setActiveSidebarPanel('build')
    }
    if (editor.phase === 'furnish') {
      editor.setPhase('structure')
    }
    seedDefaultPaintMaterial()
  }, [mode])

  return null
}
