import { existsSync, readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const CATALOG_PATH = path.join(
  import.meta.dirname,
  '..',
  'packages',
  'editor',
  'src',
  'components',
  'ui',
  'item-catalog',
  'catalog-items.tsx',
)
const PUBLIC_ITEMS_DIR = path.join(import.meta.dirname, '..', 'apps', 'editor', 'public', 'items')
const OUTPUT_PATH = path.join(import.meta.dirname, '..', 'docs', 'sketchfab-import-remaining.md')

function extractCatalogArray(source) {
  const marker = 'export const CATALOG_ITEMS: AssetInput[] = ['
  const start = source.indexOf(marker)
  const arrayStart = source.indexOf('[', start + marker.length - 1)
  let depth = 0
  let inStr = false
  let quote = ''
  let esc = false
  let end = -1
  for (let i = arrayStart; i < source.length; i++) {
    const c = source[i]
    if (inStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === quote) inStr = false
      continue
    }
    if (c === '"' || c === "'") {
      inStr = true
      quote = c
      continue
    }
    if (c === '[') depth++
    if (c === ']') {
      depth--
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  return source.slice(arrayStart + 1, end)
}

function splitObjects(s) {
  const out = []
  let d = 0
  let st = -1
  let inS = false
  let q = ''
  let e = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (inS) {
      if (e) e = false
      else if (c === '\\') e = true
      else if (c === q) inS = false
      continue
    }
    if (c === '"' || c === "'") {
      inS = true
      q = c
      continue
    }
    if (c === '{') {
      if (d === 0) st = i
      d++
    } else if (c === '}') {
      d--
      if (d === 0 && st >= 0) {
        out.push(s.slice(st, i + 1))
        st = -1
      }
    }
  }
  return out
}

function itemStatus(item) {
  const modelPath = path.join(PUBLIC_ITEMS_DIR, item.id, 'model.glb')
  const hasLocal = existsSync(modelPath)
  const hasAttr = existsSync(path.join(PUBLIC_ITEMS_DIR, item.id, 'ATTRIBUTION.md'))
  const isSupabase = String(item.src || '').includes('supabase.co')
  if (isSupabase && !hasLocal) return 'missing-local'
  if (isSupabase && hasLocal) return 'supabase-catalog'
  if (hasLocal && !hasAttr) {
    try {
      const size = readFileSync(modelPath).length
      const text = readFileSync(modelPath).toString('utf8')
      if (text.includes('KHR_draco_mesh_compression')) return 'draco-local'
      if (size < 50000) return 'grey-pascal-local'
      return 'local-unverified'
    } catch {
      return 'local-unverified'
    }
  }
  return null
}

const source = await readFile(CATALOG_PATH, 'utf8')
const items = splitObjects(extractCatalogArray(source)).map((s) => Function('Math', `return (${s})`)(Math))
const remaining = items
  .map((item) => ({ item, status: itemStatus(item) }))
  .filter((entry) => entry.status !== null)
  .sort((a, b) => {
    const cat = a.item.category.localeCompare(b.item.category)
    if (cat !== 0) return cat
    return a.item.name.localeCompare(b.item.name)
  })

const byCategory = {}
for (const { item, status } of remaining) {
  byCategory[item.category] ??= []
  byCategory[item.category].push({ item, status })
}

const statusLabel = {
  'missing-local': 'No local GLB (Supabase only)',
  'supabase-catalog': 'Local GLB exists but catalog still Supabase',
  'grey-pascal-local': 'Grey Pascal placeholder GLB (~7–10 KB)',
  draco: 'Draco-compressed GLB (needs re-import)',
  'draco-local': 'Draco-compressed GLB (needs re-import)',
  'local-unverified': 'Local GLB without Sketchfab attribution',
}

const ids = remaining.map(({ item }) => item.id)
const idsCsv = ids.join(',')

let md = `# Sketchfab import — remaining catalog items

Generated: ${new Date().toISOString().slice(0, 10)}

**${remaining.length} items** still need a proper Sketchfab import (colored materials, Meshopt compression, \`ATTRIBUTION.md\`, catalog sync).

| Status | Count |
|--------|------:|
`

const statusCounts = {}
for (const { status } of remaining) {
  statusCounts[status] = (statusCounts[status] ?? 0) + 1
}
for (const [status, count] of Object.entries(statusCounts).sort((a, b) => b[1] - a[1])) {
  md += `| ${statusLabel[status] ?? status} | ${count} |\n`
}

md += `
## By category

`

for (const category of Object.keys(byCategory).sort()) {
  const rows = byCategory[category]
  md += `### ${category} (${rows.length})\n\n`
  md += `| ID | Name | Status |\n|----|------|--------|\n`
  for (const { item, status } of rows) {
    md += `| \`${item.id}\` | ${item.name} | ${statusLabel[status] ?? status} |\n`
  }
  md += '\n'
}

md += `## Flat ID list (${ids.length})

Use with the importer when Sketchfab rate limits have reset:

\`\`\`powershell
cd frontend/pascal-editor
$env:SKETCHFAB_ONLY_IDS='${idsCsv}'
node scripts/prepare-sketchfab-furniture.mjs
\`\`\`

Or import one item at a time:

\`\`\`powershell
$env:SKETCHFAB_ONLY_IDS='tv-stand'
node scripts/prepare-sketchfab-furniture.mjs
\`\`\`

## All IDs (one per line)

\`\`\`
${ids.join('\n')}
\`\`\`

## After import completes

\`\`\`powershell
$env:SKETCHFAB_SYNC_CATALOG='1'; node scripts/prepare-sketchfab-furniture.mjs
$ids = node scripts/list-local-catalog-ids.mjs
node scripts/render-item-thumbnails.mjs @ids
node scripts/audit-catalog-materials.mjs
\`\`\`
`

await writeFile(OUTPUT_PATH, md)
console.log(`Wrote ${OUTPUT_PATH} (${remaining.length} items)`)
