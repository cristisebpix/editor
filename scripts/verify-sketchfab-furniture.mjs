import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'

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
const FURNISH_PATH = path.join(WORKSPACE_ROOT, 'apps', 'editor', 'lib', 'ai', 'furnish.ts')
const ITEMS_DIR = path.join(WORKSPACE_ROOT, 'apps', 'editor', 'public', 'items')

function splitTopLevelObjects(arraySource) {
  const objects = []
  let depth = 0
  let start = -1
  let inString = false
  let quote = ''
  let escaped = false
  for (let i = 0; i < arraySource.length; i++) {
    const char = arraySource[i]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === quote) inString = false
      continue
    }
    if (char === '"' || char === "'" || char === '`') {
      inString = true
      quote = char
      continue
    }
    if (char === '{') {
      if (depth === 0) start = i
      depth++
    } else if (char === '}') {
      depth--
      if (depth === 0 && start >= 0) {
        objects.push(arraySource.slice(start, i + 1))
        start = -1
      }
    }
  }
  return objects
}

function extractCatalogArray(source) {
  const marker = 'export const CATALOG_ITEMS: AssetInput[] = ['
  const start = source.indexOf(marker)
  if (start < 0) throw new Error('Could not find CATALOG_ITEMS array')
  const arrayStart = source.indexOf('[', start + marker.length - 1)
  let depth = 0
  let inString = false
  let quote = ''
  let escaped = false
  for (let i = arrayStart; i < source.length; i++) {
    const char = source[i]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === quote) inString = false
      continue
    }
    if (char === '"' || char === "'" || char === '`') {
      inString = true
      quote = char
      continue
    }
    if (char === '[') depth++
    if (char === ']') {
      depth--
      if (depth === 0) return source.slice(arrayStart + 1, i)
    }
  }
  throw new Error('Could not parse CATALOG_ITEMS array')
}

function evalCatalogObject(objectSource) {
  return Function('Math', `return (${objectSource})`)(Math)
}

async function fileExists(filePath) {
  try {
    const file = await stat(filePath)
    return file.isFile()
  } catch {
    return false
  }
}

function localPathFromUrl(url) {
  const match = String(url).match(/^http:\/\/localhost:3002\/items\/(.+)$/)
  if (!match) return null
  return path.join(ITEMS_DIR, ...match[1].split('/'))
}

const catalogSource = await readFile(CATALOG_PATH, 'utf8')
const catalog = splitTopLevelObjects(extractCatalogArray(catalogSource)).map(evalCatalogObject)
const targetCategories = new Set(['furniture', 'appliance', 'kitchen', 'bathroom', 'outdoor'])
const managed = catalog.filter((item) => targetCategories.has(item.category))
const furniture = catalog.filter((item) => item.category === 'furniture')
const catalogIds = new Set(catalog.map((item) => item.id))
const errors = []

if (furniture.length !== 57) errors.push(`Expected 57 furniture items, found ${furniture.length}`)
for (const item of managed) {
  if (String(item.id).includes('grey') || String(item.id).includes('gray')) {
    errors.push(`Catalog id still references grey/gray: ${item.id}`)
  }
  const hasLocalModel = await fileExists(path.join(ITEMS_DIR, item.id, 'model.glb'))
  const usesLocal = String(item.src ?? '').includes('localhost:3002')
  if (!hasLocalModel) {
    if (!usesLocal) errors.push(`Catalog item still uses remote asset: ${item.id}`)
    continue
  }
  if (!usesLocal) errors.push(`Catalog item has local model but remote src: ${item.id}`)
  for (const key of ['src', 'thumbnail']) {
    const localPath = localPathFromUrl(item[key])
    if (localPath && !(await fileExists(localPath))) {
      errors.push(`Missing local ${key} for ${item.id}: ${localPath}`)
    }
  }
  const floorPlanPath = localPathFromUrl(item.floorPlanUrl)
  if (floorPlanPath) {
    const floorPlanDir = path.dirname(floorPlanPath)
    const floorPlanBase = path.basename(floorPlanPath)
    const altName =
      floorPlanBase === 'floor-plan.svg'
        ? path.join(floorPlanDir, 'floor-plan.png')
        : path.join(floorPlanDir, 'floor-plan.svg')
    if (!(await fileExists(floorPlanPath)) && !(await fileExists(altName))) {
      errors.push(`Missing local floor plan for ${item.id}`)
    }
  }
}

const furnishSource = await readFile(FURNISH_PATH, 'utf8')
const exactIds = []
for (const match of furnishSource.matchAll(/pick(?:ByIdVariant|Variant)?\(\s*\[([\s\S]*?)\]/g)) {
  exactIds.push(...Array.from(match[1].matchAll(/'([^']+)'/g), (idMatch) => idMatch[1]))
}
for (const id of exactIds) {
  if (
    [
      'bedroom',
      'living',
      'dining',
      'kitchen',
      'bathroom',
      'office',
      'laundry',
      'garage',
      'storage',
      'entry',
      'hallway',
      'garden',
      'yard',
      'patio',
      'pool',
    ].includes(id)
  ) {
    continue
  }
  if (!catalogIds.has(id)) errors.push(`furnish.ts references missing catalog id: ${id}`)
}

if (errors.length > 0) {
  console.error(errors.join('\n'))
  process.exit(1)
}

console.log(`Verified ${catalog.length} catalog items, including ${managed.length} managed local assets across target categories.`)
