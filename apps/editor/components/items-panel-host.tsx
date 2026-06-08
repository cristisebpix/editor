'use client'

import { ItemsPanel, useEditor } from '@pascal-app/editor'
import { useEffect } from 'react'

/**
 * Opens the built-in catalog in furnish mode (place items).
 * Production Pascal uses a separate community shell with room presets + API taxonomy.
 */
export function ItemsPanelHost() {
  useEffect(() => {
    const editor = useEditor.getState()
    if (editor.phase !== 'furnish') editor.setPhase('furnish')
    if (editor.mode !== 'build') editor.setMode('build')
    if (editor.tool !== 'item') editor.setTool('item')
    if (!editor.catalogCategory) editor.setCatalogCategory('furniture')
  }, [])

  return <ItemsPanel />
}
