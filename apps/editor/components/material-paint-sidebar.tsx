'use client'

import {
  getMaterialsForCategory,
  toLibraryMaterialRef,
} from '@pascal-app/core'
import { MaterialPaintPanel, useEditor } from '@pascal-app/editor'

export { MaterialPaintPanel }

/** Seeds the first library material when entering paint mode with nothing selected. */
export function seedDefaultPaintMaterial() {
  const editor = useEditor.getState()
  const snapshot = editor.primeMaterialPaintFromSelection()
  if (snapshot.activePaintMaterial?.materialPreset || snapshot.activePaintMaterial?.material) {
    return
  }
  const firstWood = getMaterialsForCategory('wood')[0]
  if (!firstWood) return
  editor.setActivePaintMaterial({
    materialPreset: toLibraryMaterialRef(firstWood.id),
    sourceTarget: editor.activePaintTarget,
  })
}
