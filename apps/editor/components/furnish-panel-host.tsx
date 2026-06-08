'use client'

import { useEditor } from '@pascal-app/editor'
import { useEffect } from 'react'
import { FurnishPanel } from './furnish-panel'

export function FurnishPanelHost() {
  useEffect(() => {
    const editor = useEditor.getState()
    if (editor.phase !== 'furnish') editor.setPhase('furnish')
    if (editor.mode !== 'build') editor.setMode('build')
    if (editor.tool !== 'item') editor.setTool('item')
    if (!editor.catalogCategory) editor.setCatalogCategory('furniture')
  }, [])

  return <FurnishPanel />
}
