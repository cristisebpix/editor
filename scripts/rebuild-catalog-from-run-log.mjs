/**
 * Rebuild catalog-items.tsx from source-pack import run-log + public/items.
 *
 * Usage:
 *   node scripts/rebuild-catalog-from-run-log.mjs
 */
import { existsSync, readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { THUMBNAIL_FILENAME, formatTuple } from './lib/catalog-glb-pipeline.mjs'

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..')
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
const PUBLIC_ITEMS_DIR = path.join(WORKSPACE_ROOT, 'apps', 'editor', 'public', 'items')
const RUN_LOG_PATH = path.join(WORKSPACE_ROOT, '.tmp', 'source-pack-import', 'run-log.json')
const PROGRESS_PATH = path.join(WORKSPACE_ROOT, '.tmp', 'catalog-rename-progress.json')
const LOCAL_ASSET_BASE_URL = 'http://localhost:3002'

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

function idToStem(id) {
  return id.replace(/-/g, '_')
}

function stemPrefix(stem) {
  return stem.split('_')[0].toLowerCase()
}

function idToName(id) {
  const stem = idToStem(id)
  const [prefix, ...rest] = stem.split('_')
  const label = prefix.charAt(0).toUpperCase() + prefix.slice(1).toLowerCase()
  const number = rest.join('_')
  return number ? `${label} ${number}` : label
}

function catalogCategoryForId(id) {
  return PACK_PREFIX_TO_CATEGORY[stemPrefix(idToStem(id))] ?? 'furniture'
}

function inferTags(id, category) {
  const prefix = stemPrefix(idToStem(id))
  const base = PACK_PREFIX_TAGS[prefix] ?? [prefix.replace(/_/g, ' ')]
  return [...new Set([category, ...base, 'floor', 'source-pack'])]
}

function entryExtras(id, dimensions) {
  const prefix = stemPrefix(idToStem(id))
  const entry = {}
  if (['painting', 'clock', 'curtain'].includes(prefix)) entry.attachTo = 'wall'
  if (['shelf', 'cabinet', 'table', 'tableset'].includes(prefix)) {
    entry.surface = { height: dimensions[1] }
  }
  return entry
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
  if (entry.attachTo) lines.push(`    attachTo: ${quoteString(entry.attachTo)},`)
  if (entry.surface) lines.push(`    surface: { height: ${entry.surface.height} },`)
  lines.push('  },')
  return lines.join('\n')
}

async function main() {
  if (!existsSync(RUN_LOG_PATH)) throw new Error(`missing run log: ${RUN_LOG_PATH}`)
  const runLog = JSON.parse(await readFile(RUN_LOG_PATH, 'utf8'))
  const progress = existsSync(PROGRESS_PATH)
    ? JSON.parse(await readFile(PROGRESS_PATH, 'utf8'))
    : { renamed: {} }

  const entries = runLog
    .filter((row) => row.status === 'ok' && row.dimensions?.length === 3)
    .filter((row) => existsSync(path.join(PUBLIC_ITEMS_DIR, row.id, 'model.glb')))
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map((row) => {
      const renamed = progress.renamed?.[row.id]
      const category = catalogCategoryForId(row.id)
      return {
        id: row.id,
        category,
        name: renamed?.name ?? idToName(row.id),
        tags: renamed?.tags ?? inferTags(row.id, category),
        dimensions: row.dimensions,
        ...entryExtras(row.id, row.dimensions),
      }
    })

  const body = entries.map((entry) => formatCatalogEntry(entry)).join('\n')
  const source = `import type { AssetInput } from '@pascal-app/core'

export const CATALOG_ITEMS: AssetInput[] = [
${body}
]
`
  const tmpPath = `${CATALOG_PATH}.tmp`
  await writeFile(tmpPath, source)
  const verify = readFileSync(tmpPath, 'utf8')
  const count = [...verify.matchAll(/^\s+id: '/gm)].length
  if (count !== entries.length) {
    throw new Error(`catalog verify failed: expected ${entries.length} ids, found ${count}`)
  }
  await writeFile(CATALOG_PATH, source)
  console.log(`Rebuilt catalog with ${entries.length} items -> ${CATALOG_PATH}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
