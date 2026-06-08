'use client'

import { useEditor } from '@pascal-app/editor'
import { useEffect } from 'react'

const PREFERRED_DEFAULT_PANEL = 'build'

/**
 * OSS editor store persists `activeSidebarPanel: 'ai'` (community default).
 * 3dhome has no AI rail — open Build on first load instead.
 */
export function EditorDefaults() {
  useEffect(() => {
    const editor = useEditor.getState()
    if (editor.activeSidebarPanel === 'ai') {
      editor.setActiveSidebarPanel(PREFERRED_DEFAULT_PANEL)
    }
  }, [])

  return null
}
