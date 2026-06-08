/**
 * Rename catalog items using vision LLM on thumbnail.webp images.
 *
 * Usage:
 *   node scripts/rename-catalog-from-vision.mjs
 *   RENAME_LIMIT=12 node scripts/rename-catalog-from-vision.mjs   # smoke test
 *   RENAME_ONLY=electronics-78,electronics-80 node scripts/rename-catalog-from-vision.mjs
 *   RENAME_BATCH_SIZE=6 RENAME_DELAY_MS=1200 node scripts/rename-catalog-from-vision.mjs
 */
import { existsSync, readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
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
const PUBLIC_ITEMS_DIR = path.join(WORKSPACE_ROOT, 'apps', 'editor', 'public', 'items')
const PROGRESS_PATH = path.join(WORKSPACE_ROOT, '.tmp', 'catalog-rename-progress.json')
const THUMBNAIL_NAME = 'thumbnail.webp'

const BATCH_SIZE = Number(process.env.RENAME_BATCH_SIZE ?? 6)
const DELAY_MS = Number(process.env.RENAME_DELAY_MS ?? 1200)
const LIMIT = Number(process.env.RENAME_LIMIT ?? 0)
const ONLY_IDS = new Set(
  (process.env.RENAME_ONLY ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
)

const VISION_ENDPOINTS = [
  process.env.FAL_VISION_ENDPOINT?.trim(),
  'https://fal.run/openrouter/router/vision',
  'https://fal.run/fal-ai/any-llm/vision',
].filter(Boolean)

const VISION_MODEL =
  process.env.PASCAL_AI_VISION_MODEL?.trim() ||
  process.env.PASCAL_AI_REVIEW_MODEL?.trim() ||
  'google/gemini-2.5-flash'

function loadEnvLocal() {
  const envPath = path.join(WORKSPACE_ROOT, '.env.local')
  if (!existsSync(envPath)) return
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq === -1) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (!process.env[key]) process.env[key] = value
  }
}

function resolveApiKey() {
  return process.env.FAL_KEY?.trim() || process.env.FAL_API_KEY?.trim() || ''
}

function extractText(payload) {
  if (typeof payload === 'string') return payload
  if (!payload || typeof payload !== 'object') return ''
  const obj = payload
  if (typeof obj.output === 'string') return obj.output
  if (typeof obj.text === 'string') return obj.text
  if (typeof obj.response === 'string') return obj.response
  const choices = obj.choices
  if (Array.isArray(choices) && choices[0]?.message?.content) {
    return choices[0].message.content
  }
  return ''
}

function parseCatalogItems(source) {
  if (!source.trim()) return []
  const items = []
  const blockRe = /\{\s*\n\s*id: '([^']+)',[\s\S]*?\n\s*\},/g
  for (const match of source.matchAll(blockRe)) {
    const block = match[0]
    const id = match[1]
    const name = block.match(/name: '([^']*)'/)?.[1] ?? id
    const category = block.match(/category: '([^']*)'/)?.[1] ?? 'furniture'
    const tagsMatch = block.match(/tags: (\[[^\]]*\])/)
    let tags = []
    if (tagsMatch) {
      try {
        tags = JSON.parse(tagsMatch[1].replace(/'/g, '"'))
      } catch {
        tags = []
      }
    }
    items.push({ id, name, category, tags })
  }
  return items
}

function quoteString(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

function formatTags(tags) {
  const unique = [...new Set(tags.map((tag) => String(tag).trim().toLowerCase()).filter(Boolean))]
  return `[${unique.map(quoteString).join(', ')}]`
}

function patchCatalogItem(source, id, name, tags) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const blockRe = new RegExp(
    `(id: '${escaped}'[\\s\\S]*?name: )'[^']*'([\\s\\S]*?tags: )\\[[^\\]]*\\]`,
  )
  if (!blockRe.test(source)) {
    throw new Error(`catalog block not found for ${id}`)
  }
  return source.replace(blockRe, `$1${quoteString(name)}$2${formatTags(tags)}`)
}

function thumbnailDataUrl(itemId) {
  const thumbPath = path.join(PUBLIC_ITEMS_DIR, itemId, THUMBNAIL_NAME)
  const legacy = path.join(PUBLIC_ITEMS_DIR, itemId, 'thumbnail.png')
  const filePath = existsSync(thumbPath) ? thumbPath : legacy
  if (!existsSync(filePath)) throw new Error(`missing thumbnail for ${itemId}`)
  const ext = path.extname(filePath).toLowerCase()
  const mime =
    ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : 'image/jpeg'
  const base64 = readFileSync(filePath).toString('base64')
  return `data:${mime};base64,${base64}`
}

function parseJsonArray(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]
  const candidate = fenced ?? text
  const start = candidate.indexOf('[')
  const end = candidate.lastIndexOf(']')
  if (start === -1 || end === -1) {
    throw new Error(`no JSON array in model output: ${text.slice(0, 300)}`)
  }
  return JSON.parse(candidate.slice(start, end + 1))
}

function normalizeTags(category, visionTags, existingTags) {
  const keep = new Set(['floor', 'source-pack', category])
  for (const tag of existingTags) {
    if (['floor', 'source-pack'].includes(tag)) keep.add(tag)
  }
  const merged = [
    category,
    ...visionTags.map((tag) => tag.toLowerCase().trim()),
    ...keep,
  ]
  return [...new Set(merged.filter(Boolean))].slice(0, 12)
}

function buildPrompt(batch) {
  const lines = batch.map((item, index) => {
    return `${index + 1}. id=${item.id} category=${item.category} currentName=${JSON.stringify(item.name)}`
  })
  return `You are labeling 3D furniture/appliance/decor catalog items for a home design app.

Each attached image matches the numbered item below (same order). For every item return:
- "id": exact catalog id from the list
- "name": specific, searchable, user-facing name (2-5 words). Describe WHAT the object is (e.g. "French Door Refrigerator", "Upholstered Dining Chair", "Arc Floor Lamp"). NEVER use numbered placeholders like "Electronics 78" or "Chair 103".
- "tags": 6-10 lowercase search keywords/synonyms a user might type (include object type + room/placement words when obvious, e.g. fridge, refrigerator, kitchen, appliance)

Rules:
- No brand names, no pack/source names, no "sketchfab"/"envato"
- Be specific: distinguish sofa vs armchair vs loveseat, fridge vs dishwasher vs oven, etc.
- Use category as context but name the actual object

Items:
${lines.join('\n')}

Return ONLY a JSON array:
[{"id":"...","name":"...","tags":["..."]}]`
}

async function callVision(prompt, imageUrls) {
  const key = resolveApiKey()
  if (!key) throw new Error('FAL_KEY is not set in .env.local')

  const errors = []
  for (const endpoint of VISION_ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Key ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: VISION_MODEL,
          prompt,
          system_prompt:
            'You identify furniture and home objects from product render thumbnails. Output strict JSON only.',
          image_urls: imageUrls,
          temperature: 0.15,
        }),
      })
      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        throw new Error(`${endpoint} ${response.status}: ${detail.slice(0, 400)}`)
      }
      const raw = await response.json()
      const text = extractText(raw)
      if (!text) throw new Error(`${endpoint} returned empty output`)
      return { text, endpoint }
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error))
    }
  }
  throw new Error(`Vision failed:\n${errors.join('\n')}`)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function loadProgress() {
  if (!existsSync(PROGRESS_PATH)) return { renamed: {} }
  return JSON.parse(await readFile(PROGRESS_PATH, 'utf8'))
}

async function saveProgress(progress) {
  await writeFile(PROGRESS_PATH, `${JSON.stringify(progress, null, 2)}\n`)
}

async function writeCatalogSafely(catalogSource) {
  const itemCount = parseCatalogItems(catalogSource).length
  if (itemCount === 0) {
    throw new Error('refusing to write empty catalog (parse returned 0 items)')
  }
  const tmpPath = `${CATALOG_PATH}.tmp`
  await writeFile(tmpPath, catalogSource)
  const verify = parseCatalogItems(await readFile(tmpPath, 'utf8'))
  if (verify.length !== itemCount) {
    throw new Error(`catalog verify failed before save (${verify.length} != ${itemCount})`)
  }
  await writeFile(CATALOG_PATH, catalogSource)
}

async function main() {
  loadEnvLocal()

  let catalogSource = await readFile(CATALOG_PATH, 'utf8')
  if (!catalogSource.trim()) {
    throw new Error(
      `catalog file is empty: ${CATALOG_PATH}. Run node scripts/rebuild-catalog-from-run-log.mjs first.`,
    )
  }
  let items = parseCatalogItems(catalogSource)
  const progress = await loadProgress()

  if (ONLY_IDS.size > 0) {
    items = items.filter((item) => ONLY_IDS.has(item.id))
  }
  items = items.filter((item) => !progress.renamed[item.id])
  if (LIMIT > 0) items = items.slice(0, LIMIT)

  if (ONLY_IDS.size > 0 && items.length === 0) {
    console.warn(
      `RENAME_ONLY is set (${[...ONLY_IDS].join(', ')}) but no matching items need renaming (already done or missing).`,
    )
    console.warn('Clear RENAME_ONLY to process the full catalog.')
  }

  console.log(`Renaming ${items.length} catalog item(s) with vision (${VISION_MODEL})`)

  let updated = 0
  const failures = []

  for (let index = 0; index < items.length; index += BATCH_SIZE) {
    const batch = items.slice(index, index + BATCH_SIZE)
    const label = `${index + 1}-${index + batch.length}/${items.length}`
    process.stdout.write(`\nBatch ${label}… `)

    try {
      const imageUrls = batch.map((item) => thumbnailDataUrl(item.id))
      const { text, endpoint } = await callVision(buildPrompt(batch), imageUrls)
      const results = parseJsonArray(text)
      const byId = new Map(results.map((row) => [row.id, row]))

      for (const item of batch) {
        const row = byId.get(item.id)
        if (!row?.name) throw new Error(`missing result for ${item.id}`)
        const tags = normalizeTags(item.category, row.tags ?? [], item.tags)
        const name = String(row.name).trim().slice(0, 64)
        catalogSource = patchCatalogItem(catalogSource, item.id, name, tags)
        progress.renamed[item.id] = { name, tags, at: new Date().toISOString() }
        updated++
        console.log(`\n  ${item.id}: ${item.name} -> ${name}`)
      }

      await writeCatalogSafely(catalogSource)
      await saveProgress(progress)
      console.log(`\n  saved (${endpoint})`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      failures.push({ batch: batch.map((item) => item.id), error: message })
      console.log(`FAILED: ${message}`)
    }

    if (index + BATCH_SIZE < items.length) await sleep(DELAY_MS)
  }

  console.log(`\nRenamed ${updated} item(s), ${failures.length} batch failure(s).`)
  console.log(`Progress: ${PROGRESS_PATH}`)
  if (failures.length > 0) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
