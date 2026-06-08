import { NextResponse } from 'next/server'
import { createChatSession, SceneSession } from '@/lib/ai/scene-session'
import {
  WallNode,
  ZoneNode,
  SlabNode,
  CeilingNode,
  DoorNode,
  WindowNode,
  ItemNode,
} from '@pascal-app/core/schema'
import { furnishRoom, isOutdoorType, Obstacle } from '@/lib/ai/furnish'
import { CatalogItem } from '@/lib/ai/catalog'
import { roleFor } from '@/lib/ai/home-layout'
import { DEFAULT_ROOM_SLAB_MATERIAL_PRESET } from '@/lib/ai/design-home-build'
import {
  parseFloorplanImage,
  parseScaleHintMeters,
  type ParsedFloorplan,
  type Point,
} from '@/lib/ai/floorplan-vision'
import type { TracedFloorplan } from '@/lib/floorplan/trace-walls'

export const runtime = 'nodejs'
export const maxDuration = 120

function distance(p1: Point, p2: Point): number {
  return Math.hypot(p1[0] - p2[0], p1[1] - p2[1])
}

function projectPointOnSegment(
  p: Point,
  a: Point,
  b: Point,
): { t: number; distance: number } {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const lenSq = dx * dx + dz * dz
  if (lenSq < 1e-6) return { t: 0, distance: Math.hypot(p[0] - a[0], p[1] - a[1]) }
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / lenSq
  t = Math.max(0, Math.min(1, t))
  const projX = a[0] + t * dx
  const projZ = a[1] + t * dz
  return { t: t * Math.sqrt(lenSq), distance: Math.hypot(p[0] - projX, p[1] - projZ) }
}

function makeItemAsset(asset: CatalogItem) {
  return {
    id: asset.id,
    name: asset.name,
    category: asset.category,
    thumbnail: asset.thumbnail ?? '',
    src: asset.src,
    dimensions: asset.dimensions ?? [1, 1, 1],
    offset: asset.offset ?? [0, 0, 0],
    rotation: asset.rotation ?? [0, 0, 0],
    scale: asset.scale ?? [1, 1, 1],
    ...(asset.attachTo ? { attachTo: asset.attachTo } : {}),
    ...(asset.tags ? { tags: asset.tags } : {}),
    ...(asset.surface ? { surface: asset.surface } : {}),
  }
}

function firstOccupiedLevelId(session: SceneSession): string | null {
  const levels = session.allNodes().filter((n) => n.type === 'level')
  for (const level of levels) {
    const meta = level.metadata as { role?: string } | undefined
    if (meta?.role === 'roof') continue
    return level.id
  }
  return levels[0]?.id ?? null
}

function clearLevelForRebuild(session: SceneSession, levelId: string): number {
  let removed = 0
  const children = session
    .allNodes()
    .filter((n) => (n as { parentId?: string }).parentId === levelId)
  for (const node of children) removed += session.removeNode(node.id, true).length
  return removed
}

interface MetricWall {
  start: Point
  end: Point
  thickness: number
}
interface MetricRoom {
  name: string
  role: string
  polygon: Point[]
}
interface MetricOpening {
  kind: 'door' | 'window'
  position: Point
  width: number
}
interface MetricGeometry {
  walls: MetricWall[]
  rooms: MetricRoom[]
  openings: MetricOpening[]
  footprint: { widthM: number; depthM: number }
  confidence: number
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/**
 * Build metric geometry from the pixel-accurate CV trace. The optional parsed
 * LLM result only contributes *semantics* (room types/names, door-vs-window),
 * matched by image-relative position; all geometry comes from the trace.
 */
function geometryFromTrace(
  traced: TracedFloorplan,
  parsed: ParsedFloorplan | null,
  widthHintM: number | undefined,
): MetricGeometry {
  const imgW = traced.width || 1000
  const imgH = traced.height || 1000

  // Footprint bbox from traced walls.
  let fxMin = Infinity
  let fxMax = -Infinity
  let fyMin = Infinity
  let fyMax = -Infinity
  for (const w of traced.walls) {
    fxMin = Math.min(fxMin, w.x1, w.x2)
    fxMax = Math.max(fxMax, w.x1, w.x2)
    fyMin = Math.min(fyMin, w.y1, w.y2)
    fyMax = Math.max(fyMax, w.y1, w.y2)
  }
  const bboxWpx = Math.max(1, fxMax - fxMin)
  const bboxHpx = Math.max(1, fyMax - fyMin)
  const widthM = widthHintM ?? parsed?.buildingWidthM ?? 12
  const mpp = (Number.isFinite(widthM) && widthM > 0 ? widthM : 12) / bboxWpx
  const cx = (fxMin + fxMax) / 2
  const cy = (fyMin + fyMax) / 2
  const toM = (x: number, y: number): Point => [(x - cx) * mpp, (y - cy) * mpp]

  const walls: MetricWall[] = traced.walls.map((w) => ({
    start: toM(w.x1, w.y1),
    end: toM(w.x2, w.y2),
    thickness: clamp(w.thickness * mpp, 0.08, 0.4),
  }))

  // Semantics: match a CV feature to the nearest LLM feature by image fraction.
  const roomTypeAt = (cxPx: number, cyPx: number): { role: string; name: string } => {
    if (!parsed || parsed.rooms.length === 0) return { role: 'living', name: 'Room' }
    const fx = cxPx / imgW
    const fy = cyPx / imgH
    let best = parsed.rooms[0]!
    let bestD = Infinity
    for (const r of parsed.rooms) {
      const rfx = (r.rect[0] + r.rect[2] / 2) / 1000
      const rfy = (r.rect[1] + r.rect[3] / 2) / 1000
      const d = Math.hypot(rfx - fx, rfy - fy)
      if (d < bestD) {
        bestD = d
        best = r
      }
    }
    return { role: roleFor(best.type || best.name), name: best.name }
  }

  const rooms: MetricRoom[] = traced.rooms.map((r) => {
    const { role, name } = roomTypeAt(r.centroid[0], r.centroid[1])
    return { role, name, polygon: r.polygon.map(([x, y]) => toM(x, y)) }
  })

  const openingKindAt = (
    xPx: number,
    yPx: number,
    exterior: boolean,
  ): 'door' | 'window' => {
    if (parsed && parsed.openings.length > 0) {
      const fx = xPx / imgW
      const fy = yPx / imgH
      let best: ParsedFloorplan['openings'][number] | null = null
      let bestD = Infinity
      for (const o of parsed.openings) {
        const d = Math.hypot(o.position[0] / 1000 - fx, o.position[1] / 1000 - fy)
        if (d < bestD) {
          bestD = d
          best = o
        }
      }
      if (best && bestD < 0.08) return best.kind
    }
    // Fallback: openings on the outer boundary are usually windows.
    return exterior ? 'window' : 'door'
  }

  const openings: MetricOpening[] = traced.openings.map((o) => ({
    kind: openingKindAt(o.x, o.y, o.exterior),
    position: toM(o.x, o.y),
    width: clamp(o.width * mpp, 0.6, 2.6),
  }))

  return {
    walls,
    rooms,
    openings,
    footprint: { widthM: bboxWpx * mpp, depthM: bboxHpx * mpp },
    confidence: parsed?.confidence ?? 0.9,
  }
}

interface PlacedWall {
  id: string
  start: Point
  end: Point
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { sceneId, image, scaleHint, traced } = body as {
      sceneId?: string
      image?: string
      scaleHint?: string
      traced?: TracedFloorplan
    }

    if (!sceneId) return NextResponse.json({ error: 'Missing sceneId' }, { status: 400 })
    if (!traced || !Array.isArray(traced.walls) || traced.walls.length === 0) {
      return NextResponse.json(
        { error: 'No traced floor-plan geometry was provided.' },
        { status: 400 },
      )
    }

    // Best-effort semantics from the vision model. Never blocks the geometry:
    // if it fails or is slow, we fall back to positional heuristics.
    let parsed: ParsedFloorplan | null = null
    if (image) {
      try {
        const res = await parseFloorplanImage(image, { scaleHint, signal: req.signal })
        parsed = res.parsed
      } catch {
        parsed = null
      }
    }

    const geometry = geometryFromTrace(traced, parsed, parseScaleHintMeters(scaleHint))

    const session = await createChatSession(sceneId)
    const levelId = firstOccupiedLevelId(session)
    if (!levelId) {
      return NextResponse.json(
        { error: 'No active level found in this scene to import into.' },
        { status: 400 },
      )
    }
    clearLevelForRebuild(session, levelId)

    // Walls.
    const placedWalls: PlacedWall[] = []
    for (let i = 0; i < geometry.walls.length; i++) {
      const w = geometry.walls[i]!
      const wallId = `wall_import_${i}_${Math.random().toString(36).slice(2, 6)}`
      const node = WallNode.parse({
        id: wallId,
        name: `Wall ${i + 1}`,
        start: w.start,
        end: w.end,
        thickness: w.thickness,
        height: 2.7,
        metadata: { aiTool: 'import_floorplan' },
      })
      session.addNode(node as never, levelId)
      placedWalls.push({ id: wallId, start: w.start, end: w.end })
    }

    // Rooms.
    for (const room of geometry.rooms) {
      const zone = ZoneNode.parse({
        name: room.name,
        polygon: room.polygon,
        color: room.role === 'hallway' ? '#cbd5e1' : '#93c5fd',
        metadata: { aiTool: 'import_floorplan', roomType: room.role },
      })
      const slab = SlabNode.parse({
        polygon: room.polygon,
        materialPreset: DEFAULT_ROOM_SLAB_MATERIAL_PRESET,
        metadata: { aiTool: 'import_floorplan' },
      })
      const ceiling = CeilingNode.parse({
        polygon: room.polygon,
        metadata: { aiTool: 'import_floorplan' },
      })
      session.addNode(zone as never, levelId)
      session.addNode(slab as never, levelId)
      session.addNode(ceiling as never, levelId)
    }

    // Openings — snap each to the nearest traced wall.
    const obstacles: Obstacle[] = []
    let doorCount = 0
    let windowCount = 0
    for (const op of geometry.openings) {
      let bestWall: PlacedWall | null = null
      let bestProj: ReturnType<typeof projectPointOnSegment> | null = null
      for (const wall of placedWalls) {
        const proj = projectPointOnSegment(op.position, wall.start, wall.end)
        if (!bestProj || proj.distance < bestProj.distance) {
          bestProj = proj
          bestWall = wall
        }
      }
      if (!bestWall || !bestProj || bestProj.distance > 0.6) continue
      const wlen = distance(bestWall.start, bestWall.end)
      if (wlen < op.width) continue
      const clampedX = clamp(bestProj.t, op.width / 2, wlen - op.width / 2)
      const ox = bestWall.start[0] + ((bestWall.end[0] - bestWall.start[0]) / wlen) * clampedX
      const oz = bestWall.start[1] + ((bestWall.end[1] - bestWall.start[1]) / wlen) * clampedX

      if (op.kind === 'door') {
        const door = DoorNode.parse({
          wallId: bestWall.id,
          parentId: bestWall.id,
          position: [clampedX, 1.025, 0],
          width: op.width,
          height: 2.05,
        })
        session.addNode(door as never, bestWall.id)
        doorCount++
        obstacles.push({ minX: ox - 1.1, maxX: ox + 1.1, minZ: oz - 1.1, maxZ: oz + 1.1, kind: 'door' })
      } else {
        const win = WindowNode.parse({
          wallId: bestWall.id,
          parentId: bestWall.id,
          position: [clampedX, 1.55, 0],
          width: op.width,
          height: 1.3,
        })
        session.addNode(win as never, bestWall.id)
        windowCount++
        obstacles.push({ minX: ox - 0.55, maxX: ox + 0.55, minZ: oz - 0.55, maxZ: oz + 0.55, kind: 'window' })
      }
    }

    // Auto-furnish.
    let itemTotal = 0
    const ITEM_BUDGET = 64
    let roomVariant = 0
    for (const room of geometry.rooms) {
      if (itemTotal >= ITEM_BUDGET) break
      const isOutdoor = isOutdoorType(room.role)
      const arranged = furnishRoom(room.role, room.polygon, isOutdoor ? [] : obstacles, roomVariant++)
      const placements = arranged.slice(0, Math.max(0, ITEM_BUDGET - itemTotal))
      for (const p of placements) {
        const item = p.item
        const itemNode = ItemNode.parse({
          name: item.name,
          position: [p.x, 0, p.z],
          rotation: [0, (p.rotationDeg * Math.PI) / 180, 0],
          asset: makeItemAsset(item),
          metadata: { aiTool: 'import_floorplan', roomType: room.role },
        })
        session.addNode(itemNode as never, levelId)
      }
      itemTotal += placements.length
    }

    await session.publishLive('import_floorplan')

    return NextResponse.json({
      success: true,
      confidence: geometry.confidence,
      footprint: geometry.footprint,
      stats: {
        walls: placedWalls.length,
        rooms: geometry.rooms.length,
        doors: doorCount,
        windows: windowCount,
        itemsPlaced: itemTotal,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Floor plan import failed.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
