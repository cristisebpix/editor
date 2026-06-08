import { center, getBounds, meshopt, prune, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'

export const THUMBNAIL_FILENAME = 'thumbnail.webp'
export const MAX_MESH_PRIMITIVES = 900

export function formatValue(value) {
  return Number(value.toFixed(4))
}

export function formatTuple(values) {
  return `[${values.map((value) => formatValue(value)).join(', ')}]`
}

export function boundsDimensions(bounds) {
  return [
    bounds.max[0] - bounds.min[0],
    bounds.max[1] - bounds.min[1],
    bounds.max[2] - bounds.min[2],
  ]
}

export function getRootMeshNodes(scene) {
  return scene.listChildren().filter((node) => node.getMesh())
}

export function countMeshLeaves(node) {
  let count = node.getMesh?.() ? 1 : 0
  for (const child of node.listChildren()) {
    count += countMeshLeaves(child)
  }
  return count
}

export function pickVariantToKeep(roots) {
  const sorted = [...roots].sort((a, b) => a.getName().localeCompare(b.getName()))
  return (
    sorted.find((node) => /(?:^|_)0?1(?:[^0-9]|$)/.test(node.getName())) ??
    sorted[0]
  )
}

/**
 * Envato/source packs often ship catalog rows: color swatches, size variants, or
 * product lineups as sibling root meshes. Keep only the first numbered variant.
 */
export function dedupeToSingleObject(scene) {
  const roots = getRootMeshNodes(scene)
  if (roots.length <= 1) {
    return { removed: 0, kept: roots[0]?.getName() ?? null, reason: null }
  }

  const keep = pickVariantToKeep(roots)
  let removed = 0
  for (const node of roots) {
    if (node === keep) continue
    node.dispose()
    removed++
  }
  return { removed, kept: keep.getName(), reason: 'multi-root-catalog-row' }
}

export function hasUsableMaterials(document) {
  const root = document.getRoot()
  const materials = root.listMaterials()
  if (materials.length === 0) return false
  const textured = root.listTextures().length > 0
  const colored = materials.some((material) => {
    const color = material.getBaseColorFactor()
    return color && color.slice(0, 3).some((channel) => channel < 0.92)
  })
  return textured || colored
}

export function primitiveCount(document) {
  return document
    .getRoot()
    .listMeshes()
    .reduce((count, mesh) => count + mesh.listPrimitives().length, 0)
}

export function createFloorPlanSvg(width, depth) {
  const aspect = width / Math.max(depth, 0.001)
  const rectW = aspect >= 1 ? 420 : 420 * aspect
  const rectH = aspect >= 1 ? 420 / aspect : 420
  const x = (512 - rectW) / 2
  const y = (512 - rectH) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="none"/>
  <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${rectW.toFixed(1)}" height="${rectH.toFixed(1)}" rx="28" fill="#d5d2ca" stroke="#8f8a82" stroke-width="18"/>
</svg>`
}

export async function finalizeCatalogGlb(document, scene, modelPath, itemDir, io) {
  await document.transform(
    center({ pivot: 'below' }),
    weld({}),
    prune(),
    meshopt({
      encoder: MeshoptEncoder,
      level: 'medium',
    }),
  )

  const dimensions = boundsDimensions(getBounds(scene))
  if (dimensions.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error('invalid dimensions after processing')
  }

  const rootMeshes = getRootMeshNodes(scene)
  if (rootMeshes.length !== 1) {
    throw new Error(`expected 1 root mesh after dedupe, found ${rootMeshes.length}`)
  }

  if (primitiveCount(document) > MAX_MESH_PRIMITIVES) {
    throw new Error(`model has too many primitives (${primitiveCount(document)} > ${MAX_MESH_PRIMITIVES})`)
  }

  await io.write(modelPath, document)
  await writeFile(path.join(itemDir, 'floor-plan.svg'), createFloorPlanSvg(dimensions[0], dimensions[2]))
  return dimensions
}

export function assertSingleCatalogObject(scene, itemId = 'item') {
  const rootMeshes = getRootMeshNodes(scene)
  if (rootMeshes.length !== 1) {
    throw new Error(`${itemId}: expected 1 root mesh, found ${rootMeshes.length} (${rootMeshes.map((n) => n.getName()).join(', ')})`)
  }
}
