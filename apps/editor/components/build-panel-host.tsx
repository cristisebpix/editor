'use client'

import { useEditor } from '@pascal-app/editor'
import { useEffect } from 'react'
import { BuildPanel } from './build-panel'

/** Opens structure build mode when the Build tab is selected. */
export function BuildPanelHost() {
  useEffect(() => {
    const editor = useEditor.getState()
    if (editor.phase === 'furnish') {
      editor.setPhase('structure')
    } else if (editor.phase !== 'structure' && editor.phase !== 'site') {
      editor.setPhase('structure')
    }
    if (editor.mode === 'build' && editor.phase === 'furnish') {
      editor.setMode('select')
    }
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BuildPanel />
    </div>
  )
}
