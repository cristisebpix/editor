/**
 * Top-down floor-plan SVG for vision model review (no browser required).
 */
import type { DesignIntent } from './design-intent'
import { polygonBounds, type Vec2 } from './geometry'
import type { HomePlan, PlacedRoom } from './home-layout'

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

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function collectBounds(plan: HomePlan): { minX: number; maxX: number; minZ: number; maxZ: number } {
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
  if (!Number.isFinite(minX)) return { minX: -5, maxX: 5, minZ: -5, maxZ: 5 }
  const pad = 1.5
  return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad }
}

function polygonToSvgPoints(polygon: Vec2[], mapX: (x: number) => number, mapZ: (z: number) => number): string {
  return polygon.map(([x, z]) => `${mapX(x).toFixed(1)},${mapZ(z).toFixed(1)}`).join(' ')
}

function roomLabel(room: PlacedRoom): string {
  const role = room.role ?? room.type
  return `${room.name} (${role})`
}

/**
 * Render a labeled top-down SVG floor plan. North = top (negative Z).
 */
export function renderPlanTopDownSvg(plan: HomePlan, intent?: DesignIntent): string {
  const bounds = collectBounds(plan)
  const widthM = bounds.maxX - bounds.minX
  const depthM = bounds.maxZ - bounds.minZ
  const pxPerM = Math.min(42, Math.floor(900 / Math.max(widthM, depthM, 8)))
  const padPx = 48
  const svgW = Math.round(widthM * pxPerM + padPx * 2)
  const svgH = Math.round(depthM * pxPerM + padPx * 2 + 36)

  const mapX = (x: number) => padPx + (x - bounds.minX) * pxPerM
  const mapZ = (z: number) => padPx + (z - bounds.minZ) * pxPerM

  const parts: string[] = []
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">`,
  )
  parts.push('<rect width="100%" height="100%" fill="#f8f7f4"/>')

  if (plan.garden) {
    const fill = ROLE_COLORS.garden!
    parts.push(
      `<polygon points="${polygonToSvgPoints(plan.garden.polygon, mapX, mapZ)}" fill="${fill}" stroke="#16a34a" stroke-width="2"/>`,
    )
    parts.push(
      `<text x="${mapX((bounds.minX + bounds.maxX) / 2)}" y="${mapZ(bounds.maxZ) - 8}" text-anchor="middle" font-size="11" fill="#166534">Garden / Backyard</text>`,
    )
  }
  if (plan.pool) {
    parts.push(
      `<polygon points="${polygonToSvgPoints(plan.pool.polygon, mapX, mapZ)}" fill="${ROLE_COLORS.pool}" stroke="#0284c7" stroke-width="2"/>`,
    )
    parts.push(
      `<text x="${mapX(polygonBounds(plan.pool.polygon).centerX)}" y="${mapZ(polygonBounds(plan.pool.polygon).centerZ)}" text-anchor="middle" dominant-baseline="middle" font-size="10" fill="#0c4a6e">Pool</text>`,
    )
  }

  for (const room of plan.rooms) {
    const role = room.role ?? 'living'
    const fill = ROLE_COLORS[role] ?? '#e5e7eb'
    parts.push(
      `<polygon points="${polygonToSvgPoints(room.polygon, mapX, mapZ)}" fill="${fill}" stroke="#475569" stroke-width="1.5"/>`,
    )
    const cx = mapX(room.cx)
    const cz = mapZ(room.cz)
    parts.push(
      `<text x="${cx}" y="${cz - 4}" text-anchor="middle" font-size="10" font-weight="600" fill="#1e293b">${escapeXml(roomLabel(room))}</text>`,
    )
    parts.push(
      `<text x="${cx}" y="${cz + 10}" text-anchor="middle" font-size="9" fill="#64748b">${room.w.toFixed(1)}×${room.d.toFixed(1)}m</text>`,
    )
  }

  for (const wall of plan.walls) {
    parts.push(
      `<line x1="${mapX(wall.start[0])}" y1="${mapZ(wall.start[1])}" x2="${mapX(wall.end[0])}" y2="${mapZ(wall.end[1])}" stroke="#334155" stroke-width="3"/>`,
    )
  }

  for (const o of plan.openings) {
    if (o.kind !== 'door') continue
    const r = 4
    parts.push(
      `<circle cx="${mapX(o.point[0])}" cy="${mapZ(o.point[1])}" r="${r}" fill="#dc2626" stroke="#fff" stroke-width="1"/>`,
    )
  }

  parts.push(
    `<text x="${padPx}" y="${svgH - 12}" font-size="10" fill="#64748b">N ↑ (front/street) · scale ${pxPerM}px/m · ${plan.houseWidth}×${plan.houseDepth}m ${plan.shape}</text>`,
  )
  if (intent) {
    parts.push(
      `<text x="${svgW - padPx}" y="${svgH - 12}" text-anchor="end" font-size="9" fill="#64748b">intent: ${intent.minBedrooms} bed, garage=${intent.garage}, pool=${intent.pool}, garden=${intent.garden}</text>`,
    )
  }
  parts.push('</svg>')
  return parts.join('\n')
}

/** SVG data URI (browser-friendly; NOT accepted by FAL vision providers). */
export function planTopDownSvgDataUri(plan: HomePlan, intent?: DesignIntent): string {
  const svg = renderPlanTopDownSvg(plan, intent)
  const base64 = Buffer.from(svg, 'utf8').toString('base64')
  return `data:image/svg+xml;base64,${base64}`
}

/**
 * PNG data URI suitable for FAL `image_urls`. Vision providers (Gemini, etc.)
 * reject SVG, so the plan SVG is rasterized to PNG server-side via resvg.
 */
export async function planTopDownDataUri(
  plan: HomePlan,
  intent?: DesignIntent,
): Promise<string> {
  const svg = renderPlanTopDownSvg(plan, intent)
  // Dynamic import keeps the native module off the client bundle.
  const { Resvg } = await import('@resvg/resvg-js')
  const resvg = new Resvg(svg, {
    background: '#f8f7f4',
    fitTo: { mode: 'width', value: 1100 },
  })
  const png = resvg.render().asPng()
  return `data:image/png;base64,${Buffer.from(png).toString('base64')}`
}
