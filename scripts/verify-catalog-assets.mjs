/**
 * Verify catalog assets meet single-object and performance budgets.
 *
 * Usage: node scripts/verify-catalog-assets.mjs
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { existsSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import {
  MAX_MESH_PRIMITIVES,
  THUMBNAIL_FILENAME,
  assertSingleCatalogObject,
  getRootMeshNodes,
  primitiveCount,
} from './lib/catalog-glb-pipeline.mjs'

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..')
const PUBLIC_ITEMS_DIR = path.join(WORKSPACE_ROOT, 'apps', 'editor', 'public', 'items')
const MAX_GLB_BYTES = Number(process.env.CATALOG_MAX_GLB_KB ?? 8000) * 1024
const MAX_THUMB_BYTES = Number(process.env.CATALOG_MAX_THUMB_KB ?? 24) * 1024

async function main() {
  await MeshoptDecoder.ready
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })

  const ids = (await readdir(PUBLIC_ITEMS_DIR, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

  const issues = []
  let glbTotal = 0
  let thumbTotal = 0

  for (const id of ids) {
    const itemDir = path.join(PUBLIC_ITEMS_DIR, id)
    const modelPath = path.join(itemDir, 'model.glb')
    const thumbPath = path.join(itemDir, THUMBNAIL_FILENAME)
    const legacyThumb = path.join(itemDir, 'thumbnail.png')

    if (!existsSync(modelPath)) {
      issues.push({ id, kind: 'missing-glb' })
      continue
    }

    const glbStat = await stat(modelPath)
    glbTotal += glbStat.size
    if (glbStat.size > MAX_GLB_BYTES) {
      issues.push({ id, kind: 'glb-too-large', sizeKb: Math.round(glbStat.size / 1024) })
    }

    const thumbFile = existsSync(thumbPath) ? thumbPath : existsSync(legacyThumb) ? legacyThumb : null
    if (!thumbFile) {
      issues.push({ id, kind: 'missing-thumbnail' })
    } else {
      const thumbStat = await stat(thumbFile)
      thumbTotal += thumbStat.size
      if (thumbStat.size > MAX_THUMB_BYTES) {
        issues.push({ id, kind: 'thumbnail-too-large', sizeKb: Math.round(thumbStat.size / 1024) })
      }
    }

    try {
      const document = await io.read(modelPath)
      const scene = document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0]
      assertSingleCatalogObject(scene, id)
      const roots = getRootMeshNodes(scene)
      if (roots.length !== 1) {
        issues.push({ id, kind: 'multi-root', count: roots.length })
      }
      const primitives = primitiveCount(document)
      if (primitives > MAX_MESH_PRIMITIVES) {
        issues.push({ id, kind: 'too-many-primitives', count: primitives })
      }
    } catch (error) {
      issues.push({ id, kind: 'glb-read-error', message: error.message })
    }
  }

  console.log(`Checked ${ids.length} catalog items`)
  console.log(`GLB total: ${(glbTotal / 1024 / 1024).toFixed(1)} MB`)
  console.log(`Thumbnail total: ${(thumbTotal / 1024).toFixed(0)} KB (avg ${Math.round(thumbTotal / Math.max(ids.length, 1) / 1024)} KB)`)

  if (issues.length === 0) {
    console.log('All checks passed.')
    return
  }

  console.log(`\n${issues.length} issue(s):`)
  for (const issue of issues) {
    console.log(`- ${issue.id}: ${issue.kind}${issue.sizeKb ? ` (${issue.sizeKb} KB)` : ''}${issue.count ? ` (${issue.count})` : ''}${issue.message ? ` — ${issue.message}` : ''}`)
  }
  process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
