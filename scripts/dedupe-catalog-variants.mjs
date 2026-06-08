/**
 * Enforce exactly one root mesh per catalog GLB and refresh dimensions.
 *
 * Usage:
 *   node scripts/dedupe-catalog-variants.mjs
 *   DEDUPE_ONLY=mattress-01,shelf-07 node scripts/dedupe-catalog-variants.mjs
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { center, prune } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { existsSync } from 'node:fs'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  assertSingleCatalogObject,
  boundsDimensions,
  dedupeToSingleObject,
  finalizeCatalogGlb,
  formatTuple,
  formatValue,
  getRootMeshNodes,
} from './lib/catalog-glb-pipeline.mjs'

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..')
const PUBLIC_ITEMS_DIR = path.join(WORKSPACE_ROOT, 'apps', 'editor', 'public', 'items')
const CATALOG_PATH = path.join(
  WORKSPACE_ROOT,
  'packages',
  'editor',
  'src',
  'components',
  'ui',
  'item-catalog',
  'catalog-items.tsx',
)
const ONLY_IDS = new Set(
  (process.env.DEDUPE_ONLY ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
)

function patchCatalogEntry(source, id, dimensions) {
  const tuple = formatTuple(dimensions)
  const blockPattern = new RegExp(
    `(\\{\\s*\\n\\s*id: '${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}',[\\s\\S]*?dimensions: )\\[[^\\]]+\\]`,
  )
  if (!blockPattern.test(source)) {
    throw new Error(`catalog entry not found for ${id}`)
  }
  let next = source.replace(blockPattern, `$1${tuple}`)
  const surfacePattern = new RegExp(
    `(id: '${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'[\\s\\S]*?surface: \\{ height: )[0-9.]+( \\},)`,
  )
  if (surfacePattern.test(next)) {
    next = next.replace(surfacePattern, `$1${formatValue(dimensions[1])}$2`)
  }
  return next
}

async function main() {
  await MeshoptDecoder.ready
  await MeshoptEncoder.ready

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    })

  let ids = (await readdir(PUBLIC_ITEMS_DIR, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

  if (ONLY_IDS.size > 0) {
    ids = ids.filter((id) => ONLY_IDS.has(id))
  }

  let catalogSource = await readFile(CATALOG_PATH, 'utf8')
  const fixed = []
  const failures = []

  for (const id of ids) {
    const modelPath = path.join(PUBLIC_ITEMS_DIR, id, 'model.glb')
    const itemDir = path.join(PUBLIC_ITEMS_DIR, id)
    if (!existsSync(modelPath)) continue

    try {
      const document = await io.read(modelPath)
      const scene = document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0]
      if (!scene) throw new Error('no default scene')

      const before = getRootMeshNodes(scene).length
      const { removed, kept } = dedupeToSingleObject(scene)
      if (removed > 0) {
        await document.transform(prune(), center({ pivot: 'below' }))
        const dimensions = await finalizeCatalogGlb(document, scene, modelPath, itemDir, io)
        catalogSource = patchCatalogEntry(catalogSource, id, dimensions)
        fixed.push({ id, before, removed, kept, dimensions })
        console.log(`${id}: ${before} -> 1 (kept ${kept}) ${formatTuple(dimensions)}`)
      } else {
        assertSingleCatalogObject(scene, id)
      }
    } catch (error) {
      failures.push({ id, error: error.message })
      console.error(`${id}: FAILED ${error.message}`)
    }
  }

  if (fixed.length > 0) {
    await writeFile(CATALOG_PATH, catalogSource)
  }

  console.log(`\nFixed ${fixed.length} item(s), ${failures.length} failure(s).`)
  if (failures.length > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
