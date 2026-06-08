'use client'

import { activateEditorTool } from '@/lib/activate-build-variant'
import { useScene } from '@pascal-app/core'
import { useEditor } from '@pascal-app/editor'
import { useEffect, useRef } from 'react'

/**
 * For "New blank project" (loadMode === 'blank'): once the empty
 * Site → Building → Level skeleton is in the store, open the Build panel and
 * pre-select the Wall tool so the user can start drawing walls immediately.
 */
export function StartWithWallTool() {
  const armedRef = useRef(false)

  useEffect(() => {
    const tryActivate = () => {
      if (armedRef.current) return

      const { nodes } = useScene.getState()
      const hasLevel = Object.values(nodes).some((n) => n.type === 'level')
      if (!hasLevel) return

      armedRef.current = true
      useEditor.getState().setActiveSidebarPanel('build')
      activateEditorTool('wall')
    }

    tryActivate()
    return useScene.subscribe(tryActivate)
  }, [])

  return null
}
