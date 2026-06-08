/**
 * Renders the live scene graph into a clean, top-down architectural floor-plan
 * PNG (data URI) plus a structured room manifest.
 *
 * The PNG is sent to Nano Banana as a reference image so the styled render keeps
 * the exact room layout, wall positions and proportions. The manifest feeds the
 * text side of the prompt (room types, sizes and the furniture actually present).
 *
 * Runs in the browser only (uses a 2D canvas).
 */

import type {
  AnyNode,
  DoorNode,
  ItemNode,
  WallNode,
  WindowNode,
  ZoneNode,
} from '@pascal-app/core'

export interface RoomInfo {
  id: string
  name: string
  roomType: string
  widthM: number
  depthM: number
  areaM2: number
  /** Distinct furniture/asset names found inside the room polygon. */
  furniture: string[]
}

export interface PlanRender {
  /** PNG data URI of the top-down plan. */
  dataUrl: string
  rooms: RoomInfo[]
  /** Overall footprint in metres, useful for prompt context. */
  footprint: { widthM: number; depthM: number }
}

type Pt = [number, number]

function isType<T extends AnyNode>(n: AnyNode, t: string): n is T {
  return (n as { type?: string }).type === t
}

function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i] as Pt
    const pj = poly[j] as Pt
    const xi = pi[0]
    const yi = pi[1]
    const xj = pj[0]
    const yj = pj[1]
    const intersect =
      yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function polyBounds(poly: Pt[]) {
  let minX = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxZ = -Infinity
  for (const [x, z] of poly) {
    if (x < minX) minX = x
    if (z < minZ) minZ = z
    if (x > maxX) maxX = x
    if (z > maxZ) maxZ = z
  }
  return { minX, minZ, maxX, maxZ }
}

function roomTypeColor(roomType: string): string {
  const t = roomType.toLowerCase()
  if (t.includes('bed')) return '#eef2ff'
  if (t.includes('bath')) return '#e0f2fe'
  if (t.includes('kitchen')) return '#fef3c7'
  if (t.includes('living')) return '#ecfccb'
  if (t.includes('dining')) return '#fce7f3'
  if (t.includes('office') || t.includes('study')) return '#f3e8ff'
  if (t.includes('garage')) return '#e5e7eb'
  if (t.includes('hall') || t.includes('corridor')) return '#f1f5f9'
  if (t.includes('garden') || t.includes('yard') || t.includes('patio')) return '#dcfce7'
  if (t.includes('pool')) return '#bae6fd'
  return '#f8fafc'
}

function shortLabel(name: string): string {
  const cleaned = name.replace(/[_-]+/g, ' ').trim()
  return cleaned.length > 14 ? `${cleaned.slice(0, 13)}…` : cleaned
}

/**
 * Build a top-down floor-plan PNG + room manifest from the scene nodes.
 * Pass `levelId` to restrict to a single level; otherwise everything is drawn.
 */
export function renderPlan(
  nodesRecord: Record<string, AnyNode>,
  levelId?: string | null,
): PlanRender | null {
  if (typeof document === 'undefined') return null
  const nodes = Object.values(nodesRecord)

  const zones = nodes.filter((n): n is ZoneNode => isType<ZoneNode>(n, 'zone'))
  const walls = nodes.filter((n): n is WallNode => isType<WallNode>(n, 'wall'))
  const items = nodes.filter((n): n is ItemNode => isType<ItemNode>(n, 'item'))
  const doors = nodes.filter((n): n is DoorNode => isType<DoorNode>(n, 'door'))
  const windows = nodes.filter((n): n is WindowNode => isType<WindowNode>(n, 'window'))

  const levelZones =
    levelId != null ? zones.filter((z) => z.parentId === levelId) : zones
  const usableZones = levelZones.length > 0 ? levelZones : zones

  if (usableZones.length === 0 && walls.length === 0) return null

  // ── World bounds ──────────────────────────────────────────────────────────
  let minX = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxZ = -Infinity
  const grow = (x: number, z: number) => {
    if (x < minX) minX = x
    if (z < minZ) minZ = z
    if (x > maxX) maxX = x
    if (z > maxZ) maxZ = z
  }
  for (const z of usableZones) for (const [px, pz] of z.polygon) grow(px, pz)
  for (const w of walls) {
    grow(w.start[0], w.start[1])
    grow(w.end[0], w.end[1])
  }
  if (!Number.isFinite(minX)) return null

  const worldW = Math.max(maxX - minX, 1)
  const worldD = Math.max(maxZ - minZ, 1)

  const PAD = 56
  const MAX_PX = 1500
  const scale = Math.min((MAX_PX - PAD * 2) / worldW, (MAX_PX - PAD * 2) / worldD)
  const W = Math.round(worldW * scale + PAD * 2)
  const H = Math.round(worldD * scale + PAD * 2)

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const sx = (x: number) => (x - minX) * scale + PAD
  const sz = (z: number) => (z - minZ) * scale + PAD

  // Background
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)

  // ── Room fills + labels ─────────────────────────────────────────────────
  const rooms: RoomInfo[] = []
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (const z of usableZones) {
    const poly = z.polygon as Pt[]
    if (poly.length < 3) continue
    const roomType =
      ((z.metadata as Record<string, unknown> | undefined)?.roomType as string | undefined) ??
      z.name ??
      'room'

    const p0 = poly[0] as Pt
    ctx.beginPath()
    ctx.moveTo(sx(p0[0]), sz(p0[1]))
    for (let i = 1; i < poly.length; i++) {
      const pi = poly[i] as Pt
      ctx.lineTo(sx(pi[0]), sz(pi[1]))
    }
    ctx.closePath()
    ctx.fillStyle = roomTypeColor(roomType)
    ctx.fill()
    ctx.lineWidth = 1
    ctx.strokeStyle = '#cbd5e1'
    ctx.stroke()

    const b = polyBounds(poly)
    const widthM = +(b.maxX - b.minX).toFixed(1)
    const depthM = +(b.maxZ - b.minZ).toFixed(1)
    const cx = sx((b.minX + b.maxX) / 2)
    const cz = sz((b.minZ + b.maxZ) / 2)

    // furniture inside this room
    const furniture: string[] = []
    for (const it of items) {
      const p: Pt = [it.position[0], it.position[2]]
      if (pointInPolygon(p, poly)) {
        const nm = shortLabel(it.asset?.name ?? 'item')
        if (nm && !furniture.includes(nm)) furniture.push(nm)
      }
    }

    rooms.push({
      id: z.id,
      name: z.name,
      roomType,
      widthM,
      depthM,
      areaM2: +(widthM * depthM).toFixed(1),
      furniture,
    })

    // label
    ctx.fillStyle = '#0f172a'
    ctx.font = '600 15px system-ui, sans-serif'
    ctx.fillText(z.name, cx, cz - 8)
    ctx.fillStyle = '#64748b'
    ctx.font = '12px system-ui, sans-serif'
    ctx.fillText(`${widthM} × ${depthM} m`, cx, cz + 10)
  }

  // ── Furniture footprints ──────────────────────────────────────────────────
  for (const it of items) {
    const dims = it.asset?.dimensions ?? [1, 1, 1]
    const w = dims[0] * (it.scale?.[0] ?? 1)
    const d = dims[2] * (it.scale?.[2] ?? 1)
    const cx = sx(it.position[0])
    const cz = sz(it.position[2])
    const rot = it.rotation?.[1] ?? 0
    ctx.save()
    ctx.translate(cx, cz)
    ctx.rotate(rot)
    const pw = w * scale
    const pd = d * scale
    ctx.fillStyle = 'rgba(148,163,184,0.28)'
    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.rect(-pw / 2, -pd / 2, pw, pd)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  // ── Walls ─────────────────────────────────────────────────────────────────
  ctx.lineCap = 'round'
  for (const w of walls) {
    const thick = Math.max((w.thickness ?? 0.12) * scale, 4)
    ctx.lineWidth = thick
    ctx.strokeStyle = '#1e293b'
    ctx.beginPath()
    ctx.moveTo(sx(w.start[0]), sz(w.start[1]))
    ctx.lineTo(sx(w.end[0]), sz(w.end[1]))
    ctx.stroke()
  }

  // ── Doors & windows (drawn on top of walls) ────────────────────────────────
  const wallById = new Map<string, WallNode>(walls.map((w) => [w.id, w] as const))
  const openingPoint = (wallId: string | undefined, localX: number) => {
    if (!wallId) return null
    const wall = wallById.get(wallId)
    if (!wall) return null
    const dx = wall.end[0] - wall.start[0]
    const dz = wall.end[1] - wall.start[1]
    const len = Math.hypot(dx, dz) || 1
    const ux = dx / len
    const uz = dz / len
    const midX = (wall.start[0] + wall.end[0]) / 2
    const midZ = (wall.start[1] + wall.end[1]) / 2
    return { x: midX + ux * localX, z: midZ + uz * localX, ux, uz, len, thick: wall.thickness ?? 0.12 }
  }

  for (const dr of doors) {
    const op = openingPoint(dr.wallId, dr.position?.[0] ?? 0)
    if (!op) continue
    const half = (dr.width ?? 0.9) / 2
    const ax = sx(op.x - op.ux * half)
    const az = sz(op.z - op.uz * half)
    const bx = sx(op.x + op.ux * half)
    const bz = sz(op.z + op.uz * half)
    // erase wall to show opening
    ctx.lineCap = 'butt'
    ctx.lineWidth = Math.max(op.thick * scale, 5) + 2
    ctx.strokeStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(ax, az)
    ctx.lineTo(bx, bz)
    ctx.stroke()
    // door swing arc
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#0ea5e9'
    ctx.beginPath()
    ctx.arc(ax, az, (dr.width ?? 0.9) * scale, 0, Math.PI / 2)
    ctx.stroke()
  }

  for (const wn of windows) {
    const op = openingPoint(wn.wallId, wn.position?.[0] ?? 0)
    if (!op) continue
    const half = (wn.width ?? 1.2) / 2
    const ax = sx(op.x - op.ux * half)
    const az = sz(op.z - op.uz * half)
    const bx = sx(op.x + op.ux * half)
    const bz = sz(op.z + op.uz * half)
    ctx.lineCap = 'butt'
    ctx.lineWidth = Math.max(op.thick * scale, 5)
    ctx.strokeStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(ax, az)
    ctx.lineTo(bx, bz)
    ctx.stroke()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#38bdf8'
    ctx.beginPath()
    ctx.moveTo(ax, az)
    ctx.lineTo(bx, bz)
    ctx.stroke()
  }

  ctx.lineCap = 'round'

  return {
    dataUrl: canvas.toDataURL('image/png'),
    rooms,
    footprint: { widthM: +worldW.toFixed(1), depthM: +worldD.toFixed(1) },
  }
}
