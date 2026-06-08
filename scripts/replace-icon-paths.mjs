/**
 * Replace /icons/foo.png with /icons/foo.webp in editor source (not item assets).
 */
import { readFile, writeFile, readdir } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SCAN_DIRS = [
  path.join(ROOT, 'apps', 'editor'),
  path.join(ROOT, 'packages', 'editor', 'src'),
  path.join(ROOT, 'packages', 'nodes', 'src'),
]

async function walk(dir, out = []) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    if (['node_modules', '.next', 'dist', 'public'].includes(ent.name)) continue
    const full = path.join(dir, ent.name)
    if (ent.isDirectory()) await walk(full, out)
    else if (/\.(tsx?|jsx?)$/.test(ent.name)) out.push(full)
  }
  return out
}

const re = /\/icons\/([a-zA-Z0-9_-]+)\.png/g
let changed = 0

for (const dir of SCAN_DIRS) {
  const files = await walk(dir)
  for (const file of files) {
    const src = await readFile(file, 'utf8')
    if (!src.includes('/icons/') || !src.includes('.png')) continue
    const next = src.replace(re, (_match, name) => `/icons/${name}.webp`)
    if (next !== src) {
      await writeFile(file, next)
      changed++
    }
  }
}

console.log(`Updated ${changed} file(s).`)
