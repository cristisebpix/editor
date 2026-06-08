/**
 * Dev-only visual harness: plan + furnish several homes, render rich top-down
 * PNGs (rooms, walls, doors, windows, furniture) so we can eyeball quality.
 *
 * Run: bun scripts/ai-layout-preview.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { extractDesignIntent, buildRoomListFromIntent } from '../lib/ai/design-intent'
import { planHomeWithQuality } from '../lib/ai/design-quality'
import { furnishPreferencesFromText } from '../lib/ai/furnish-style'
import { furnishRoom, isOutdoorType, type Obstacle, type Placement } from '../lib/ai/furnish'
import { itemFootprint, polygonBounds, type Vec2 } from '../lib/ai/geometry'
import type { HomePlan, PlacedRoom } from '../lib/ai/home-layout'
import type { DesignIntent } from '../lib/ai/design-intent'

interface Scenario {
  name: string
  base: string
  followup: string
}

const SCENARIOS: Scenario[] = [
  {
    name: 'simple-studio',
    base: 'create a simple minimal studio apartment with one bedroom, one bathroom, kitchen and living area',
    followup: 'make it compact but add a small dining corner and modern furniture',
  },
  {
    name: 'cottage-garden-office',
    base: 'design a cozy rustic 2 bedroom cottage with one bathroom',
    followup: 'add an office, a backyard garden, and make the living room comfortable for reading',
  },
  {
    name: 'family-garage-laundry',
    base: 'build a 3 bedroom family house with 2 bathrooms',
    followup: 'add a garage, laundry room, foyer, and keep the bedrooms connected from a clear hallway',
  },
  {
    name: 'luxury-pool-ensuite',
    base: 'create a luxury 4 bedroom house with dining room and kitchen',
    followup: 'add a master ensuite, swimming pool, backyard garden, and high-end varied furniture',
  },
  {
    name: 'large-multigenerational',
    base: 'build a complex 5 bedroom rustic family home with 3 bathrooms',
    followup: 'add a foyer, office, laundry, garage, and a backyard for a large family',
  },
]

const ROLE_COLORS: Record<string, string> = {
  living: '#bfdbfe',
  kitchen: '#fde68a',
  dining: '#fed7aa',
  bedroom: '#ddd6fe',
  bathroom: '#fbcfe8',
  office: '#c7d2fe',
  laundry: '#e7e5e4',
  garage: '#d6d3d1',
  storage: '#e5e7eb',
  entry: '#f3f4f6',
  hallway: '#cbd5e1',
  garden: '#86efac',
  pool: '#7dd3fc',
}

function centroid(poly: Vec2[]): Vec2 {
  let x = 0
  let z = 0
  for (const p of poly) {
    x += p[0]
    z += p[1]
  }
  return [x / poly.length, z / poly.length]
}

function pointOnSegment(p: Vec2, a: Vec2, b: Vec2, tol = 0.15): boolean {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const len = Math.hypot(dx, dz)
  if (len < 1e-6) return false
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (len * len)
  if (t < -0.05 || t > 1.05) return false
  const projX = a[0] + dx * t
  const projZ = a[1] + dz * t
  return Math.hypot(p[0] - projX, p[1] - projZ) <= tol
}

/**
 * Build door/window keep-out obstacles for a room from the plan's openings.
 * Mirrors the production `roomOpenings()` math in design-home-build.ts so the
 * preview reflects real placement constraints.
 */
function obstaclesForRoom(room: PlacedRoom, plan: HomePlan): Obstacle[] {
  const out: Obstacle[] = []
  const c = centroid(room.polygon)
  for (let i = 0; i < room.polygon.length; i++) {
    const a = room.polygon[i]!
    const b = room.polygon[(i + 1) % room.polygon.length]!
    let dirX = b[0] - a[0]
    let dirZ = b[1] - a[1]
    const dirLen = Math.hypot(dirX, dirZ) || 1
    dirX /= dirLen
    dirZ /= dirLen
    const midX = (a[0] + b[0]) / 2
    const midZ = (a[1] + b[1]) / 2
    let inX = c[0] - midX
    let inZ = c[1] - midZ
    const inLen = Math.hypot(inX, inZ) || 1
    inX /= inLen
    inZ /= inLen
    for (const o of plan.openings) {
      if (!pointOnSegment(o.point, a, b)) continue
      const isDoor = o.kind === 'door'
      const clearance = isDoor ? 1.1 : 0.55
      const cx = o.point[0] + inX * (clearance / 2)
      const cz = o.point[1] + inZ * (clearance / 2)
      const halfAlong = (o.width + (isDoor ? 0.5 : 0.2)) / 2
      const halfIn = clearance / 2
      const halfX = Math.abs(dirX) * halfAlong + Math.abs(inX) * halfIn
      const halfZ = Math.abs(dirZ) * halfAlong + Math.abs(inZ) * halfIn
      out.push({
        minX: cx - halfX,
        maxX: cx + halfX,
        minZ: cz - halfZ,
        maxZ: cz + halfZ,
        kind: isDoor ? 'door' : 'window',
      })
    }
  }
  return out
}

interface FurnishedRoom {
  room: PlacedRoom
  placements: Placement[]
}

function furnishPlan(plan: HomePlan, intent: DesignIntent, prompt: string): FurnishedRoom[] {
  const prefs = furnishPreferencesFromText(prompt, 0)
  const result: FurnishedRoom[] = []
  let roomIndex = 0
  for (const room of plan.rooms) {
    const role = room.role
    if (!role || role === 'hallway') {
      result.push({ room, placements: [] })
      continue
    }
    const obstacles = isOutdoorType(role) ? [] : obstaclesForRoom(room, plan)
    const placements = furnishRoom(role, room.polygon, obstacles, {
      style: prefs.style,
      variantSeed: prefs.variantSeed,
      roomIndex: roomIndex++,
    })
    result.push({ room, placements })
  }
  return result
}

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function renderSvg(plan: HomePlan, furnished: FurnishedRoom[], title: string): string {
  const polys: Vec2[][] = [
    ...plan.rooms.map((r) => r.polygon),
    ...(plan.garden ? [plan.garden.polygon] : []),
    ...(plan.pool ? [plan.pool.polygon] : []),
  ]
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const poly of polys) {
    const b = polygonBounds(poly)
    minX = Math.min(minX, b.minX)
    maxX = Math.max(maxX, b.maxX)
    minZ = Math.min(minZ, b.minZ)
    maxZ = Math.max(maxZ, b.maxZ)
  }
  const pad = 1.5
  minX -= pad
  maxX += pad
  minZ -= pad
  maxZ += pad
  const widthM = maxX - minX
  const depthM = maxZ - minZ
  const pxPerM = 48
  const padPx = 56
  const svgW = Math.round(widthM * pxPerM + padPx * 2)
  const svgH = Math.round(depthM * pxPerM + padPx * 2 + 40)
  const mapX = (x: number) => padPx + (x - minX) * pxPerM
  const mapZ = (z: number) => padPx + (z - minZ) * pxPerM
  const pts = (poly: Vec2[]) => poly.map(([x, z]) => `${mapX(x).toFixed(1)},${mapZ(z).toFixed(1)}`).join(' ')

  const parts: string[] = []
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">`)
  parts.push('<rect width="100%" height="100%" fill="#f8f7f4"/>')
  parts.push(`<text x="${padPx}" y="28" font-size="16" font-weight="700" fill="#0f172a">${esc(title)}</text>`)

  if (plan.garden) {
    parts.push(`<polygon points="${pts(plan.garden.polygon)}" fill="${ROLE_COLORS.garden}" stroke="#16a34a" stroke-width="2"/>`)
  }
  if (plan.pool) {
    parts.push(`<polygon points="${pts(plan.pool.polygon)}" fill="${ROLE_COLORS.pool}" stroke="#0284c7" stroke-width="2"/>`)
  }

  for (const room of plan.rooms) {
    const role = room.role ?? 'living'
    const fill = ROLE_COLORS[role] ?? '#e5e7eb'
    parts.push(`<polygon points="${pts(room.polygon)}" fill="${fill}" stroke="#475569" stroke-width="1.5"/>`)
  }

  // Furniture footprints.
  for (const { placements } of furnished) {
    for (const p of placements) {
      const fp = itemFootprint(p.item.dimensions as [number, number, number], p.x, p.z, p.rotationDeg)
      const x = mapX(fp.minX)
      const y = mapZ(fp.minZ)
      const w = (fp.maxX - fp.minX) * pxPerM
      const h = (fp.maxZ - fp.minZ) * pxPerM
      parts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="#0f766e" fill-opacity="0.42" stroke="#0f766e" stroke-width="1"/>`)
    }
  }

  // Walls.
  for (const wall of plan.walls) {
    parts.push(`<line x1="${mapX(wall.start[0])}" y1="${mapZ(wall.start[1])}" x2="${mapX(wall.end[0])}" y2="${mapZ(wall.end[1])}" stroke="#334155" stroke-width="3"/>`)
  }

  // Openings: doors red, windows blue.
  for (const o of plan.openings) {
    if (o.kind === 'door') {
      parts.push(`<circle cx="${mapX(o.point[0])}" cy="${mapZ(o.point[1])}" r="4.5" fill="#dc2626" stroke="#fff" stroke-width="1"/>`)
    } else {
      parts.push(`<circle cx="${mapX(o.point[0])}" cy="${mapZ(o.point[1])}" r="3.5" fill="#2563eb" stroke="#fff" stroke-width="1"/>`)
    }
  }

  // Room labels last so they sit on top.
  for (const room of plan.rooms) {
    const cx = mapX(room.cx)
    const cz = mapZ(room.cz)
    const role = room.role ?? room.type
    parts.push(`<text x="${cx}" y="${cz - 3}" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a">${esc(room.name)}</text>`)
    parts.push(`<text x="${cx}" y="${cz + 11}" text-anchor="middle" font-size="9" fill="#334155">${esc(role)} ${room.w.toFixed(1)}×${room.d.toFixed(1)}m</text>`)
  }

  parts.push(`<text x="${padPx}" y="${svgH - 14}" font-size="11" fill="#475569">N ↑ front/street · red=door blue=window teal=furniture · ${plan.houseWidth}×${plan.houseDepth}m ${plan.shape}</text>`)
  parts.push('</svg>')
  return parts.join('\n')
}

async function rasterize(svg: string): Promise<Buffer> {
  const { Resvg } = await import('@resvg/resvg-js')
  const resvg = new Resvg(svg, { background: '#f8f7f4', fitTo: { mode: 'width', value: 1200 } })
  return Buffer.from(resvg.render().asPng())
}

async function main() {
  const outDir = join(process.cwd(), '.tmp', 'layout-previews')
  mkdirSync(outDir, { recursive: true })

  for (let i = 0; i < SCENARIOS.length; i++) {
    const scenario = SCENARIOS[i]!
    const messages = [
      { role: 'user' as const, content: scenario.base },
      { role: 'user' as const, content: scenario.followup },
    ]
    const prompt = `${scenario.base}. Follow-up: ${scenario.followup}`
    const intent = extractDesignIntent(messages)
    const rooms = buildRoomListFromIntent([], intent)
    const seed = (i + 1) * 37
    const { plan, report, repairs } = planHomeWithQuality(rooms, intent, { layoutSeed: seed })
    const furnished = furnishPlan(plan, intent, prompt)

    const title = `#${i + 1} ${scenario.name}: ${prompt}`
    const svg = renderSvg(plan, furnished, title)
    const png = await rasterize(svg)
    const file = join(outDir, `followup-${i + 1}-${scenario.name}.png`)
    writeFileSync(file, png)

    // Console report.
    const errors = report.issues.filter((x) => x.severity === 'error')
    const warns = report.issues.filter((x) => x.severity === 'warn')
    console.log(`\n=== #${i + 1}: ${scenario.name}`)
    console.log(`  base: ${scenario.base}`)
    console.log(`  follow-up: ${scenario.followup}`)
    console.log(`  file: ${file}`)
    console.log(`  intent: ${intent.minBedrooms}bd/${intent.bathrooms}ba style=${intent.style} ensuite=${intent.masterEnsuite} foyer=${intent.entryFoyer} garden=${intent.garden} pool=${intent.pool} garage=${intent.garage}`)
    console.log(`  footprint: ${plan.houseWidth}×${plan.houseDepth}m ${plan.shape} · rooms=${plan.rooms.length} walls=${plan.walls.length} doors=${plan.openings.filter((o) => o.kind === 'door').length} windows=${plan.openings.filter((o) => o.kind === 'window').length}`)
    console.log(`  validator ok=${report.ok} errors=[${errors.map((e) => e.code).join(',')}] warns=[${warns.map((w) => w.code).join(',')}]`)
    if (repairs.length) console.log(`  repairs: ${repairs.join(', ')}`)
    for (const { room, placements } of furnished) {
      if (room.role === 'hallway') continue
      const names = placements.map((p) => p.item.name)
      console.log(`    - ${room.name} (${room.role}): ${placements.length} items${names.length ? ` [${names.join(', ')}]` : ' — EMPTY'}`)
    }
    // Door connectivity: which two rooms each interior door joins.
    const doorPairs: string[] = []
    for (const o of plan.openings) {
      if (o.kind !== 'door') continue
      const touching = plan.rooms.filter((r) => {
        const b = polygonBounds(r.polygon)
        const onEdge =
          (Math.abs(o.point[0] - b.minX) < 0.2 || Math.abs(o.point[0] - b.maxX) < 0.2) &&
            o.point[1] >= b.minZ - 0.2 && o.point[1] <= b.maxZ + 0.2
            ? true
            : (Math.abs(o.point[1] - b.minZ) < 0.2 || Math.abs(o.point[1] - b.maxZ) < 0.2) &&
              o.point[0] >= b.minX - 0.2 && o.point[0] <= b.maxX + 0.2
        return onEdge
      })
      const label = touching.map((r) => r.name).join(' ↔ ') || 'exterior'
      doorPairs.push(label)
    }
    console.log(`  doors: ${doorPairs.join(' | ')}`)
  }
  console.log(`\nPreviews written to ${outDir}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
