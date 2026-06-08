import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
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

const source = await readFile(CATALOG_PATH, 'utf8')
const objs = splitObjects(extractCatalogArray(source)).map((s) => Function('Math', `return (${s})`)(Math))
const supabase = []
const localNoSketchfab = []
const localHasSketchfab = []
for (const item of objs) {
  const isSupabase = String(item.src || '').includes('supabase.co')
  const hasLocal = existsSync(path.join(PUBLIC_ITEMS_DIR, item.id, 'model.glb'))
  const hasAttr = existsSync(path.join(PUBLIC_ITEMS_DIR, item.id, 'ATTRIBUTION.md'))
  if (isSupabase) supabase.push(item.id)
  else if (hasLocal && !hasAttr) localNoSketchfab.push(item.id)
  else if (hasLocal && hasAttr) localHasSketchfab.push(item.id)
}
console.log(JSON.stringify({ supabase, localNoSketchfab, counts: { supabase: supabase.length, localNoSketchfab: localNoSketchfab.length, localHasSketchfab: localHasSketchfab.length } }, null, 2))
