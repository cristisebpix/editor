/**
 * Visual test harness for the floor-plan tracer.
 *
 * Run: node --experimental-strip-types scripts/floorplan-trace-test.ts
 *
 * Decodes each test plan with sharp, runs the SAME traceFloorplan() the browser
 * uses, and renders an overlay (walls = red, doors = orange, windows = blue,
 * rooms = green) composited over the source so we can eyeball accuracy.
 */
import { readdirSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { traceFloorplan } from '../apps/editor/lib/floorplan/trace-walls.ts'

const ASSETS =
  'C:/Users/crist/.cursor/projects/c-Users-crist-OneDrive-Desktop-Herd-3dhome/assets'
const OUT = join(process.cwd(), '.tmp/floorplan-test/outputs')
mkdirSync(OUT, { recursive: true })

// One representative file per distinct plan (by filename substring).
const WANT = [
  'modern-house-floor-plan-semi',
  '530396964',
  'Exam_Practise',
  'image-25135b3b',
  '1-Mobile-5',
  'index-generator',
  'image__24_',
]

const all = readdirSync(ASSETS).filter((f) => f.toLowerCase().endsWith('.png'))

const MAX_DIM = 1100

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

async function run() {
  for (const key of WANT) {
    const candidates = all.filter((f) => f.includes(key))
    if (candidates.length === 0) {
      console.log(`! no file for ${key}`)
      continue
    }
    // Read bytes via fs (handles Windows long paths) and feed sharp a Buffer.
    let file: string | null = null
    let meta: sharp.Metadata | null = null
    let input: Buffer | null = null
    for (const cand of candidates) {
      try {
        const buf = readFileSync(join(ASSETS, cand))
        meta = await sharp(buf).metadata()
        file = cand
        input = buf
        break
      } catch {
        /* try next candidate */
      }
    }
    if (!file || !meta || !input) {
      console.log(`! all candidates unreadable for ${key}`)
      continue
    }
    const longSide = Math.max(meta.width ?? MAX_DIM, meta.height ?? MAX_DIM)
    const scale = longSide > MAX_DIM ? MAX_DIM / longSide : 1
    const w = Math.max(1, Math.round((meta.width ?? MAX_DIM) * scale))
    const h = Math.max(1, Math.round((meta.height ?? MAX_DIM) * scale))

    const { data } = await sharp(input)
      .resize(w, h, { fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    const imageData = { width: w, height: h, data: new Uint8ClampedArray(data) } as ImageData
    const traced = traceFloorplan(imageData)

    const parts: string[] = []
    for (const r of traced.rooms) {
      const [a, , c] = r.polygon
      parts.push(
        `<rect x="${a![0]}" y="${a![1]}" width="${c![0] - a![0]}" height="${c![1] - a![1]}" fill="rgba(34,197,94,0.10)" stroke="rgba(34,197,94,0.9)" stroke-width="2"/>`,
      )
    }
    for (const wl of traced.walls) {
      parts.push(
        `<line x1="${wl.x1}" y1="${wl.y1}" x2="${wl.x2}" y2="${wl.y2}" stroke="rgba(239,68,68,0.75)" stroke-width="${Math.max(2, wl.thickness)}" stroke-linecap="round"/>`,
      )
    }
    for (const o of traced.openings) {
      const color = o.exterior ? 'rgba(37,99,235,0.95)' : 'rgba(249,115,22,0.95)'
      parts.push(`<circle cx="${o.x}" cy="${o.y}" r="6" fill="${color}"/>`)
    }
    const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`

    const outPath = join(OUT, `${key}.png`)
    const outBuf = await sharp(input)
      .resize(w, h, { fit: 'fill' })
      .ensureAlpha()
      .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
      .png()
      .toBuffer()
    writeFileSync(outPath, outBuf)

    console.log(
      `${key.padEnd(30)} ${String(w).padStart(4)}x${String(h)}  walls=${traced.walls.length} rooms=${traced.rooms.length} openings=${traced.openings.length}  -> ${esc(file)}`,
    )
  }
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
