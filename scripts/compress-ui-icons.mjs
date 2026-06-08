/**
 * Resize + compress PNG/JPEG icons in apps/editor/public/icons to WebP.
 *
 * Usage:
 *   node scripts/compress-ui-icons.mjs
 *   ICON_MAX_PX=128 ICON_WEBP_QUALITY=78 node scripts/compress-ui-icons.mjs
 */
import { existsSync } from 'node:fs'
import { readdir, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..')
const ICON_DIR = path.join(WORKSPACE_ROOT, 'apps', 'editor', 'public', 'icons')
const MAX_PX = Number(process.env.ICON_MAX_PX ?? 128)
const QUALITY = Number(process.env.ICON_WEBP_QUALITY ?? 78)

async function loadSharp() {
  try {
    return (await import('sharp')).default
  } catch {
    throw new Error('sharp is required — run: bun add -d sharp (from frontend/pascal-editor)')
  }
}

async function compressOne(sharp, filePath) {
  const ext = path.extname(filePath).toLowerCase()
  if (!['.png', '.jpg', '.jpeg'].includes(ext)) return null

  const base = path.basename(filePath, ext)
  const outPath = path.join(ICON_DIR, `${base}.webp`)
  const input = await sharp(filePath)
    .rotate()
    .resize(MAX_PX, MAX_PX, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: QUALITY, effort: 4 })
    .toBuffer()

  await writeFile(outPath, input)
  const before = (await stat(filePath)).size
  const after = input.length
  if (ext !== '.webp') {
    await unlink(filePath).catch(() => {})
  }
  return { base, before, after, outPath }
}

async function main() {
  if (!existsSync(ICON_DIR)) throw new Error(`missing ${ICON_DIR} — run scripts/sync-pascal-assets.ps1 first`)

  const sharp = await loadSharp()
  const entries = await readdir(ICON_DIR)
  let converted = 0
  let totalBefore = 0
  let totalAfter = 0

  for (const name of entries.sort()) {
    const filePath = path.join(ICON_DIR, name)
    const info = await stat(filePath)
    if (!info.isFile()) continue
    const result = await compressOne(sharp, filePath)
    if (!result) continue
    converted++
    totalBefore += result.before
    totalAfter += result.after
    console.log(`${result.base}: ${(result.before / 1024).toFixed(1)} KB → ${(result.after / 1024).toFixed(1)} KB webp`)
  }

  console.log(
    `\nCompressed ${converted} icon(s). ${(totalBefore / 1024).toFixed(0)} KB → ${(totalAfter / 1024).toFixed(0)} KB (${MAX_PX}px max, q${QUALITY})`,
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
