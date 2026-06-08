/**
 * Import GLB assets from local source packs (zip per item).
 *
 * Usage:
 *   # Import all new folders under .tmp/source-packs/ (skips root 01/ by default)
 *   SOURCE_PACK_APPEND=1 node scripts/import-source-pack.mjs
 *
 *   # Single folder (replaces catalog — first-time import only)
 *   SOURCE_PACK_DIR=.tmp/source-packs/01 SOURCE_PACK_REPLACE_CATALOG=1 node scripts/import-source-pack.mjs
 *
 *   # Explicit folders
 *   SOURCE_PACK_DIRS=.tmp/source-packs/Interior-models-VOL-01-fbx-glb-obj-textures-part-02 node scripts/import-source-pack.mjs
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { center, prune } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import {
  THUMBNAIL_FILENAME,
  dedupeToSingleObject,
  finalizeCatalogGlb,
  formatTuple,
  formatValue,
  hasUsableMaterials,
  primitiveCount,
} from './lib/catalog-glb-pipeline.mjs'

const execFileAsync = promisify(execFile)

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
const SOURCE_PACK_ROOT = path.resolve(
  WORKSPACE_ROOT,
  process.env.SOURCE_PACK_ROOT ?? '.tmp/source-packs',
)
const SOURCE_PACK_DIR = process.env.SOURCE_PACK_DIR
  ? path.resolve(WORKSPACE_ROOT, process.env.SOURCE_PACK_DIR)
  : null
const TEMP_DIR = path.join(WORKSPACE_ROOT, '.tmp', 'source-pack-import')
const RUN_LOG = path.join(TEMP_DIR, 'run-log.json')
const LOCAL_ASSET_BASE_URL = 'http://localhost:3002'
const APPEND_CATALOG = process.env.SOURCE_PACK_APPEND === '1' || process.env.SOURCE_PACK_REPLACE_CATALOG === '0'
const REPLACE_CATALOG = process.env.SOURCE_PACK_REPLACE_CATALOG === '1'
const CLEAR_PUBLIC_ITEMS = process.env.SOURCE_PACK_CLEAR === '1'
const SKIP_EXISTING = process.env.SOURCE_PACK_SKIP_EXISTING !== '0'
const SKIP_ROOT_DIRS = new Set(
  (process.env.SOURCE_PACK_SKIP ?? '01')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean),
)
const ONLY_IDS = new Set(
  (process.env.SOURCE_PACK_ONLY ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
)

const PACK_PREFIX_TO_CATEGORY = {
  aquarium: 'decor',
  bed: 'furniture',
  cabinet: 'furniture',
  carpet: 'decor',
  chair: 'furniture',
  clock: 'decor',
  curtain: 'decor',
  decor: 'decor',
  electronic: 'appliance',
  electronics: 'appliance',
  lamp: 'lighting',
  mattress: 'furniture',
  painting: 'decor',
  plant: 'decor',
  shelf: 'furniture',
  sofa: 'furniture',
  table: 'furniture',
  tableset: 'furniture',
  vase: 'decor',
}

const PACK_PREFIX_TAGS = {
  aquarium: ['aquarium', 'fish tank', 'decor'],
  bed: ['bed', 'bedroom', 'furniture'],
  cabinet: ['cabinet', 'storage', 'furniture'],
  carpet: ['carpet', 'rug', 'decor', 'floor'],
  chair: ['chair', 'seating', 'furniture'],
  clock: ['clock', 'wall', 'decor'],
  curtain: ['curtain', 'drapes', 'decor', 'window'],
  decor: ['decor', 'accessory'],
  electronic: ['electronics', 'appliance', 'tech'],
  electronics: ['electronics', 'appliance', 'tech'],
  lamp: ['lamp', 'lighting', 'light'],
  mattress: ['mattress', 'bed', 'bedroom'],
  painting: ['painting', 'art', 'wall', 'decor'],
  plant: ['plant', 'indoor plant', 'decor'],
  shelf: ['shelf', 'storage', 'bookcase'],
  sofa: ['sofa', 'couch', 'seating'],
  table: ['table', 'furniture'],
  tableset: ['table set', 'dining', 'furniture'],
  vase: ['vase', 'decor'],
}

function quoteString(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

function formatArray(values) {
  if (!values?.length) return '[]'
  return `[${values.map(quoteString).join(', ')}]`
}

function stemPrefix(stem) {
  return stem.split('_')[0].toLowerCase()
}

function zipStemToCatalogId(stem) {
  return stem.replace(/_/g, '-').toLowerCase()
}

function zipStemToName(stem) {
  const [prefix, ...rest] = stem.split('_')
  const label = prefix.charAt(0).toUpperCase() + prefix.slice(1).toLowerCase()
  const number = rest.join('_')
  return number ? `${label} ${number}` : label
}

function inferTags(stem, category) {
  const prefix = stemPrefix(stem)
  const base = PACK_PREFIX_TAGS[prefix] ?? [prefix.replace(/_/g, ' ')]
  return [...new Set([category, ...base, 'floor', 'source-pack'])]
}

function catalogCategoryForStem(stem) {
  return PACK_PREFIX_TO_CATEGORY[stemPrefix(stem)] ?? 'furniture'
}

async function findGlbFiles(dir) {
  const results = []
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.name.toLowerCase().endsWith('.glb')) results.push(full)
    }
  }
  await walk(dir)
  return results
}

async function extractZip(zipPath, destDir) {
  await mkdir(destDir, { recursive: true })
  const escapedZip = zipPath.replace(/'/g, "''")
  const escapedDest = destDir.replace(/'/g, "''")
  await execFileAsync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Expand-Archive -LiteralPath '${escapedZip}' -DestinationPath '${escapedDest}' -Force`,
  ])
  const glbs = await findGlbFiles(destDir)
  if (glbs.length !== 1) {
    throw new Error(`expected 1 GLB in ${path.basename(zipPath)}, found ${glbs.length}`)
  }
  return glbs[0]
}

function formatCatalogEntry(entry) {
  const lines = [
    '  {',
    `    id: ${quoteString(entry.id)},`,
    `    category: ${quoteString(entry.category)},`,
    `    name: ${quoteString(entry.name)},`,
    `    tags: ${formatArray(entry.tags)},`,
    `    thumbnail: ${quoteString(`${LOCAL_ASSET_BASE_URL}/items/${entry.id}/${THUMBNAIL_FILENAME}`)},`,
    `    src: ${quoteString(`${LOCAL_ASSET_BASE_URL}/items/${entry.id}/model.glb`)},`,
    `    floorPlanUrl: ${quoteString(`${LOCAL_ASSET_BASE_URL}/items/${entry.id}/floor-plan.svg`)},`,
    `    dimensions: ${formatTuple(entry.dimensions)},`,
    `    offset: [0, 0, 0],`,
    `    rotation: [0, 0, 0],`,
    `    scale: [1, 1, 1],`,
  ]
  if (entry.attachTo) {
    lines.push(`    attachTo: ${quoteString(entry.attachTo)},`)
  }
  if (entry.surface) {
    lines.push(`    surface: { height: ${formatValue(entry.surface.height)} },`)
  }
  lines.push('  },')
  return lines.join('\n')
}

async function writeCatalog(entries) {
  const body = entries.map((entry) => formatCatalogEntry(entry)).join('\n')
  const source = `import type { AssetInput } from '@pascal-app/core'

export const CATALOG_ITEMS: AssetInput[] = [
${body}
]
`
  await writeFile(CATALOG_PATH, source)
}

async function appendCatalog(entries) {
  const source = await readFile(CATALOG_PATH, 'utf8')
  const existingIds = new Set([...source.matchAll(/^\s+id: '([^']+)'/gm)].map((match) => match[1]))
  const toAdd = entries.filter((entry) => !existingIds.has(entry.id))
  if (toAdd.length === 0) return 0
  const insertAt = source.lastIndexOf('\n]')
  if (insertAt === -1) throw new Error('could not find catalog array terminator')
  const body = toAdd.map((entry) => formatCatalogEntry(entry)).join('\n')
  await writeFile(CATALOG_PATH, `${source.slice(0, insertAt)}\n${body}\n]\n`)
  return toAdd.length
}

async function writeAttribution(itemDir, name, zipName, packLabel) {
  await writeFile(
    path.join(itemDir, 'ATTRIBUTION.md'),
    `# ${name}

- Source: Envato interior models pack (${packLabel})
- Archive: \`${zipName}\`
- License: Commercial (purchased by project owner)
- Local changes: centered floor origin, kept native model scale, removed duplicate catalog-row variants (kept first), preserved original materials, Meshopt-compressed geometry.
`,
  )
}

async function processGlb(sourceGlbPath, itemId, itemDir, io) {
  await mkdir(itemDir, { recursive: true })
  const modelPath = path.join(itemDir, 'model.glb')

  const document = await io.read(sourceGlbPath)
  if (!hasUsableMaterials(document)) throw new Error('model has no usable original materials')
  if (primitiveCount(document) > 900) throw new Error('model has too many primitives')

  const scene = document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0]
  if (!scene) throw new Error('no default scene')

  dedupeToSingleObject(scene)
  await document.transform(prune(), center({ pivot: 'below' }))

  return finalizeCatalogGlb(document, scene, modelPath, itemDir, io)
}

async function clearPublicItems() {
  if (!existsSync(PUBLIC_ITEMS_DIR)) {
    await mkdir(PUBLIC_ITEMS_DIR, { recursive: true })
    return
  }
  for (const entry of await readdir(PUBLIC_ITEMS_DIR, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      await rm(path.join(PUBLIC_ITEMS_DIR, entry.name), { recursive: true, force: true })
    }
  }
}

function jobFromZip(zipPath, packLabel) {
  const zipName = path.basename(zipPath)
  const stem = zipName.replace(/\.zip$/i, '').replace(/_fbx_glb_obj_textures$/i, '')
  const id = zipStemToCatalogId(stem)
  return {
    zipName,
    zipPath,
    packLabel,
    stem,
    id,
    name: zipStemToName(stem),
    category: catalogCategoryForStem(stem),
  }
}

async function collectZipFiles(dir, packLabel, zipFiles) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      await collectZipFiles(full, packLabel, zipFiles)
    } else if (entry.name.toLowerCase().endsWith('.zip')) {
      zipFiles.push(full)
    }
  }
}

async function resolvePackDirs() {
  if (SOURCE_PACK_DIR) return [{ dir: SOURCE_PACK_DIR, label: path.basename(SOURCE_PACK_DIR) }]
  if (process.env.SOURCE_PACK_DIRS) {
    return process.env.SOURCE_PACK_DIRS.split(',')
      .map((value) => value.trim())
      .filter(Boolean)
      .map((value) => ({
        dir: path.resolve(WORKSPACE_ROOT, value),
        label: path.basename(value),
      }))
  }
  const entries = await readdir(SOURCE_PACK_ROOT, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isDirectory() && !SKIP_ROOT_DIRS.has(entry.name))
    .map((entry) => ({
      dir: path.join(SOURCE_PACK_ROOT, entry.name),
      label: entry.name,
    }))
}

async function listZipJobs() {
  const packDirs = await resolvePackDirs()
  const zipFiles = []
  for (const pack of packDirs) {
    if (!existsSync(pack.dir)) continue
    await collectZipFiles(pack.dir, pack.label, zipFiles)
  }

  const byId = new Map()
  for (const zipPath of zipFiles.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
    const packLabel = path.basename(path.dirname(zipPath))
    const job = jobFromZip(zipPath, packLabel)
    if (!byId.has(job.id)) byId.set(job.id, job)
  }
  return [...byId.values()]
}

function entryExtras(job, dimensions) {
  const prefix = stemPrefix(job.stem)
  const entry = {}
  if (['painting', 'clock', 'curtain'].includes(prefix)) entry.attachTo = 'wall'
  if (['shelf', 'cabinet', 'table', 'tableset'].includes(prefix)) {
    entry.surface = { height: dimensions[1] }
  }
  return entry
}

async function main() {
  await MeshoptDecoder.ready
  await MeshoptEncoder.ready
  await mkdir(TEMP_DIR, { recursive: true })

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    })

  let jobs = await listZipJobs()
  if (ONLY_IDS.size > 0) {
    jobs = jobs.filter((job) => ONLY_IDS.has(job.id))
  }

  console.log(`Pack roots: ${(await resolvePackDirs()).map((pack) => pack.label).join(', ')}`)
  console.log(`Items to import: ${jobs.length}`)
  console.log(`Mode: ${APPEND_CATALOG ? 'append' : REPLACE_CATALOG ? 'replace catalog' : 'import only'}`)

  if (CLEAR_PUBLIC_ITEMS) {
    console.log('Clearing existing public/items…')
    await clearPublicItems()
  }

  const results = []
  const catalogEntries = []
  let skipped = 0

  for (const job of jobs) {
    const extractDir = path.join(TEMP_DIR, 'extract', job.id)
    const itemDir = path.join(PUBLIC_ITEMS_DIR, job.id)
    const modelPath = path.join(itemDir, 'model.glb')

    if (SKIP_EXISTING && existsSync(modelPath) && ONLY_IDS.size === 0) {
      skipped++
      continue
    }

    process.stdout.write(`\n${job.id} (${job.category})… `)

    try {
      if (ONLY_IDS.size > 0 && existsSync(itemDir)) {
        await rm(itemDir, { recursive: true, force: true })
      }

      const sourceGlb = await extractZip(job.zipPath, extractDir)
      const dimensions = await processGlb(sourceGlb, job.id, itemDir, io)
      await writeAttribution(itemDir, job.name, job.zipName, job.packLabel)

      const tags = inferTags(job.stem, job.category)
      catalogEntries.push({
        id: job.id,
        category: job.category,
        name: job.name,
        tags,
        dimensions,
        ...entryExtras(job, dimensions),
      })
      results.push({ id: job.id, status: 'ok', dimensions, pack: job.packLabel })
      console.log(`ok ${formatTuple(dimensions)}`)
    } catch (error) {
      results.push({ id: job.id, status: 'error', error: error.message, pack: job.packLabel })
      console.log(`FAILED: ${error.message}`)
    } finally {
      await rm(extractDir, { recursive: true, force: true }).catch(() => {})
    }
  }

  const okEntries = catalogEntries.filter((entry) =>
    results.some((result) => result.id === entry.id && result.status === 'ok'),
  )

  if (REPLACE_CATALOG && ONLY_IDS.size === 0) {
    await writeCatalog(okEntries)
    console.log(`\nWrote ${okEntries.length} catalog entries (replaced catalog).`)
  } else if (APPEND_CATALOG && okEntries.length > 0) {
    const added = await appendCatalog(okEntries)
    console.log(`\nAppended ${added} catalog entries (${okEntries.length} imported).`)
  }

  const previous = existsSync(RUN_LOG) ? JSON.parse(await readFile(RUN_LOG, 'utf8')) : []
  await writeFile(RUN_LOG, `${JSON.stringify([...previous, ...results], null, 2)}\n`)

  const ok = results.filter((result) => result.status === 'ok').length
  const failed = results.length - ok
  console.log(`\nDone: ${ok} imported, ${failed} failed, ${skipped} skipped (already exist).`)
  console.log(`Log: ${RUN_LOG}`)
  if (failed > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
