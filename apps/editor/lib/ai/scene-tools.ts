/**
 * High-level scene tools the AI agent can call. Each tool mutates the live
 * scene through the session bridge and then publishes a live snapshot so the
 * open editor tab updates in real time.
 *
 * Tools intentionally mirror the kinds of requests users make in natural
 * language ("furnish the kitchen", "add a window", "make a bedroom") and lean
 * on the full editor catalog so newly added assets are usable automatically.
 */
import { detectSpacesForLevel } from '@pascal-app/core/space-detection'
import {
  CeilingNode,
  DoorNode,
  FenceNode,
  ItemNode,
  SlabNode,
  WallNode,
  WindowNode,
  ZoneNode,
} from '@pascal-app/core/schema'
import {
  allCatalogItems,
  type CatalogItem,
  findCatalogItemById,
  searchCatalog,
} from './catalog'
import {
  polygonArea,
  polygonBounds,
  rectPolygon,
  type Vec2,
  wallLength,
  wallLocalXFromT,
} from './geometry'
import { buildRoomListFromIntent, extractDesignIntent, mergeDesignHomeArgs, parseRoomRequests } from './design-intent'
import { applyLayoutVariety, deriveLayoutSeed } from './layout-seed'
import { validateHomePlan } from './design-quality'
import { applyPlannedHomeToSession, DEFAULT_ROOM_SLAB_MATERIAL_PRESET } from './design-home-build'
import { planHomeWithVisionReview } from './design-vision-review'
import { isVisionReviewConfigured } from './vision-llm'
import { FURNISH_ROOM_TYPES, furnishRoom, isOutdoorType, type Obstacle } from './furnish'
import type { SceneNode, SceneSession } from './scene-session'

type AnyNodeLike = SceneNode

/**
 * Compute and store each wall's interior/exterior sides for a level.
 *
 * The editor's "Cutaway" wall mode (and auto slab/ceiling detection) relies on
 * `wall.frontSide` / `wall.backSide` being tagged `interior` / `exterior`. The
 * browser normally derives these from space detection, but that pass is paused
 * while the agent mutates the scene, so AI-built walls would stay `unknown` and
 * Cutaway could never hide them. We run the same detection here, on the server,
 * right after walls change, mutating the wall nodes in place so the synced graph
 * carries correct sides. Best-effort: never throws.
 */
function recomputeWallSides(session: SceneSession, levelId: string): void {
  try {
    const walls = session
      .nodesByType('wall')
      .filter((w) => (w as { parentId?: string }).parentId === levelId)
    if (walls.length === 0) return
    const { wallUpdates } = detectSpacesForLevel(levelId, walls as unknown as WallNode[])
    const byId = new Map(walls.map((w) => [w.id, w]))
    for (const update of wallUpdates) {
      const node = byId.get(update.wallId)
      if (!node) continue
      ;(node as { frontSide?: string }).frontSide = update.frontSide
      ;(node as { backSide?: string }).backSide = update.backSide
    }
  } catch {
    // Side detection is a visual nicety; never block a mutation on it.
  }
}

export interface ToolResult {
  ok: boolean
  data?: Record<string, unknown>
  error?: string
  /** Did this tool change the scene graph? Drives the live publish. */
  mutated?: boolean
  /**
   * When true, the agent delays live publish until the turn ends so whole-home
   * validation/repair/review is not shown mid-flight.
   */
  deferPublish?: boolean
}

export interface ToolExecuteContext {
  messages?: Array<{ role: string; content: string }>
  signal?: AbortSignal
}

export interface ToolSpec {
  name: string
  description: string
  parameters: string
  execute: (
    args: Record<string, unknown>,
    session: SceneSession,
    ctx?: ToolExecuteContext,
  ) => Promise<ToolResult>
}

// ── helpers ──────────────────────────────────────────────────────────────────

function nodes(session: SceneSession): AnyNodeLike[] {
  return session.allNodes()
}

function firstOccupiedLevelId(session: SceneSession): string | null {
  const levels = nodes(session).filter((n) => n.type === 'level')
  for (const level of levels) {
    const meta = level.metadata as { role?: string } | undefined
    if (meta?.role === 'roof') continue
    return level.id
  }
  return levels[0]?.id ?? null
}

function resolveLevelId(session: SceneSession, requested: unknown): string | null {
  const requestedId = typeof requested === 'string' ? requested : undefined
  if (requestedId) {
    const requestedNode = session.getNode(requestedId)
    if (requestedNode?.type === 'level') return requestedId
  }
  return firstOccupiedLevelId(session)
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

function asNumber(value: unknown, fallback: number): number {
  const n = typeof value === 'string' ? Number(value) : (value as number)
  return Number.isFinite(n) ? n : fallback
}

function asVec2Array(value: unknown): Vec2[] | null {
  if (!Array.isArray(value)) return null
  const out: Vec2[] = []
  for (const p of value) {
    if (Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]))) {
      out.push([Number(p[0]), Number(p[1])])
    } else if (p && typeof p === 'object' && 'x' in p && 'z' in p) {
      out.push([Number((p as { x: number }).x), Number((p as { z: number }).z)])
    } else {
      return null
    }
  }
  return out.length >= 3 ? out : null
}

// ── spatial awareness (no overlapping rooms, door/window clearance) ───────────

interface Rect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

function rectsOverlap(a: Rect, b: Rect, gap = 0.05): boolean {
  return a.maxX + gap > b.minX && a.minX - gap < b.maxX && a.maxZ + gap > b.minZ && a.minZ - gap < b.maxZ
}

/** Bounding rects of everything already occupying floor space (rooms + areas). */
function occupiedRects(session: SceneSession): Rect[] {
  const rects: Rect[] = []
  for (const node of session.allNodes()) {
    if (node.type !== 'zone') continue
    const poly = node.polygon as Vec2[] | undefined
    if (!poly || poly.length < 3) continue
    const b = polygonBounds(poly)
    rects.push({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ })
  }
  return rects
}

function rectFor(width: number, depth: number, cx: number, cz: number): Rect {
  return { minX: cx - width / 2, maxX: cx + width / 2, minZ: cz - depth / 2, maxZ: cz + depth / 2 }
}

/**
 * Find a center for a width×depth rectangle that does not overlap any existing
 * room. Scans outward in expanding rings from the current layout centre so new
 * rooms land adjacent to (not on top of) what already exists.
 */
function findFreeCenter(session: SceneSession, width: number, depth: number): [number, number] {
  const occupied = occupiedRects(session)
  if (occupied.length === 0) return [0, 0]

  const overall = occupied.reduce(
    (acc, r) => ({
      minX: Math.min(acc.minX, r.minX),
      maxX: Math.max(acc.maxX, r.maxX),
      minZ: Math.min(acc.minZ, r.minZ),
      maxZ: Math.max(acc.maxZ, r.maxZ),
    }),
    { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity },
  )
  const gap = 0.4
  // Place the new room flush to the EAST of everything, top-aligned with the
  // existing layout. This keeps additions tidy and adjacent (like extending a
  // floor plan) instead of scattering them in a ring around the centre.
  const cx = overall.maxX + gap + width / 2
  const cz = overall.minZ + depth / 2
  const fits = !occupied.some((r) => rectsOverlap(rectFor(width, depth, cx, cz), r, gap))
  if (fits) return [Math.round(cx * 100) / 100, Math.round(cz * 100) / 100]
  // Fallback: drop it to the SOUTH of everything.
  return [
    Math.round((overall.minX + width / 2) * 100) / 100,
    Math.round((overall.maxZ + gap + depth / 2) * 100) / 100,
  ]
}

function occupiedBoundsSummary(session: SceneSession): Rect | null {
  const rects = occupiedRects(session)
  if (rects.length === 0) return null
  return rects.reduce((acc, r) => ({
    minX: Math.min(acc.minX, r.minX),
    maxX: Math.max(acc.maxX, r.maxX),
    minZ: Math.min(acc.minZ, r.minZ),
    maxZ: Math.max(acc.maxZ, r.maxZ),
  }))
}

function polygonCentroid(poly: Vec2[]): Vec2 {
  let x = 0
  let z = 0
  for (const p of poly) {
    x += p[0]
    z += p[1]
  }
  return [x / poly.length, z / poly.length]
}

function pointOnSegment(p: Vec2, a: Vec2, b: Vec2, tol = 0.12): number | null {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const len = Math.hypot(dx, dz)
  if (len < 1e-6) return null
  const ux = dx / len
  const uz = dz / len
  const t = (p[0] - a[0]) * ux + (p[1] - a[1]) * uz
  if (t < -tol || t > len + tol) return null
  const perp = Math.hypot(p[0] - (a[0] + ux * t), p[1] - (a[1] + uz * t))
  return perp <= tol ? Math.max(0, Math.min(len, t)) : null
}

/**
 * Keep-out footprints in front of doors and windows for the room described by
 * `polygon`, so furniture never blocks an opening. Matches polygon edges to
 * opening world positions onto room polygon edges.
 */
function roomOpenings(session: SceneSession, polygon: Vec2[]): Obstacle[] {
  const obstacles: Obstacle[] = []
  const centroid = polygonCentroid(polygon)
  const walls = session.nodesByType('wall')
  const openings = [...session.nodesByType('door'), ...session.nodesByType('window')]
  const openingWorld = openings
    .map((opening) => {
      const wall = walls.find((w) => opening.wallId === w.id || opening.parentId === w.id)
      if (!wall) return null
      const ws = wall.start as Vec2
      const we = wall.end as Vec2
      const len = Math.hypot(we[0] - ws[0], we[1] - ws[1]) || 1
      const localX = (opening.position as [number, number, number] | undefined)?.[0] ?? len / 2
      return {
        opening,
        point: [ws[0] + ((we[0] - ws[0]) / len) * localX, ws[1] + ((we[1] - ws[1]) / len) * localX] as Vec2,
      }
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!
    const b = polygon[(i + 1) % polygon.length]!
    const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const dirX = (b[0] - a[0]) / edgeLen
    const dirZ = (b[1] - a[1]) / edgeLen
    const edgeMidX = (a[0] + b[0]) / 2
    const edgeMidZ = (a[1] + b[1]) / 2
    let inX = centroid[0] - edgeMidX
    let inZ = centroid[1] - edgeMidZ
    const inLen = Math.hypot(inX, inZ) || 1
    inX /= inLen
    inZ /= inLen

    for (const { opening, point } of openingWorld) {
      if (pointOnSegment(point, a, b) === null) continue
      const width = (opening.width as number) ?? 1
      const [wx, wz] = point
      const isDoor = opening.type === 'door'
      const clearance = isDoor ? 1.1 : 0.55
      // Centre of the keep-out a little into the room.
      const cx = wx + inX * (clearance / 2)
      const cz = wz + inZ * (clearance / 2)
      const halfAlong = (width + (isDoor ? 0.5 : 0.2)) / 2
      const halfIn = clearance / 2
      // Axis-aligned bbox covering the along-edge span and the inward depth.
      const halfX = Math.abs(dirX) * halfAlong + Math.abs(inX) * halfIn
      const halfZ = Math.abs(dirZ) * halfAlong + Math.abs(inZ) * halfIn
      obstacles.push({
        minX: cx - halfX,
        maxX: cx + halfX,
        minZ: cz - halfZ,
        maxZ: cz + halfZ,
        kind: isDoor ? 'door' : 'window',
      })
    }
  }
  return obstacles
}

// ── whole-home construction helpers ──────────────────────────────────────────

function canonEdgeKey(a: Vec2, b: Vec2): string {
  const r = (n: number) => Math.round(n * 100) / 100
  const p1 = `${r(a[0])},${r(a[1])}`
  const p2 = `${r(b[0])},${r(b[1])}`
  return p1 < p2 ? `${p1}|${p2}` : `${p2}|${p1}`
}

/** If `p` lies on segment a→b, return its distance from `a` (localX); else null. */
function localXOnSegment(p: Vec2, a: Vec2, b: Vec2): number | null {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const len = Math.hypot(dx, dz)
  if (len < 1e-6) return null
  const ux = dx / len
  const uz = dz / len
  const t = (p[0] - a[0]) * ux + (p[1] - a[1]) * uz
  if (t < -0.02 || t > len + 0.02) return null
  const perp = Math.hypot(p[0] - (a[0] + ux * t), p[1] - (a[1] + uz * t))
  if (perp > 0.08) return null
  return Math.max(0, Math.min(len, t))
}

/** Guess an outdoor role from an area's name so it is tagged + detected as outdoor. */
function inferOutdoorRole(name: string): string {
  const n = name.toLowerCase()
  if (/pool|water|pond/.test(n)) return 'pool'
  if (/patio|deck|terrace/.test(n)) return 'patio'
  if (/lawn/.test(n)) return 'yard'
  if (/yard|backyard/.test(n)) return 'yard'
  if (/garden|flower|veg/.test(n)) return 'garden'
  return 'yard'
}

/** Existing walls keyed by their canonical edge, so new rooms can reuse a shared wall. */
function wallMapByKey(session: SceneSession): Map<string, SceneNode> {
  const map = new Map<string, SceneNode>()
  for (const w of session.nodesByType('wall')) {
    map.set(canonEdgeKey(w.start as Vec2, w.end as Vec2), w)
  }
  return map
}

/** Bounding rect of the right-most existing room (for snapping a new room beside it). */
function rightmostZoneRect(session: SceneSession): Rect | null {
  let best: Rect | null = null
  for (const node of session.allNodes()) {
    if (node.type !== 'zone') continue
    const poly = node.polygon as Vec2[] | undefined
    if (!poly || poly.length < 3) continue
    const b = polygonBounds(poly)
    if (!best || b.maxX > best.maxX) best = { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ }
  }
  return best
}

/** Remove auto-placed furniture whose center sits inside a polygon (idempotent furnishing). */
function clearFurnitureInside(session: SceneSession, polygon: Vec2[]): number {
  const b = polygonBounds(polygon)
  let cleared = 0
  for (const it of session.nodesByType('item')) {
    const tool = (it.metadata as { aiTool?: string } | undefined)?.aiTool
    if (tool !== 'furnish_room' && tool !== 'design_home') continue
    const p = it.position as [number, number, number] | undefined
    if (!Array.isArray(p)) continue
    if (p[0] > b.minX && p[0] < b.maxX && p[2] > b.minZ && p[2] < b.maxZ) {
      cleared += session.removeNode(it.id, true).length
    }
  }
  return cleared
}

/**
 * Remove every structural + furniture node on a level so `design_home` can
 * rebuild a clean home instead of stacking a second layout on top of the first.
 *
 * design_home always lays its plan out from the origin, so re-running it without
 * clearing produces overlapping houses (two sets of rooms/walls/furniture in the
 * same place). Treating design_home as a REPLACE operation — wipe the level, then
 * build — guarantees the result is always a single coherent home, even when the
 * user says "add a garage and another bedroom" and the model re-runs the planner
 * with the full updated room list.
 *
 * Cascade removal of walls also drops their door/window children. Returns the
 * number of nodes removed.
 */
function clearLevelForRebuild(session: SceneSession, levelId: string): number {
  let removed = 0
  const children = session
    .allNodes()
    .filter((n) => (n as { parentId?: string }).parentId === levelId)
  for (const node of children) {
    removed += session.removeNode(node.id, true).length
  }
  return removed
}

/** Delete a room and everything that belongs to it (slab, ceiling, own walls, openings, furniture). */
function deleteRoomCascade(session: SceneSession, zone: SceneNode): number {
  const poly = zone.polygon as Vec2[] | undefined
  if (!poly || poly.length < 3) return session.removeNode(zone.id, true).length
  const b = polygonBounds(poly)
  const myKeys = new Set(poly.map((p, i) => canonEdgeKey(p, poly[(i + 1) % poly.length]!)))
  // Edge keys belonging to OTHER zones — these walls are shared and must stay.
  const sharedKeys = new Set<string>()
  for (const z of session.nodesByType('zone')) {
    if (z.id === zone.id) continue
    const zp = z.polygon as Vec2[] | undefined
    if (!zp) continue
    for (let i = 0; i < zp.length; i++) sharedKeys.add(canonEdgeKey(zp[i]!, zp[(i + 1) % zp.length]!))
  }
  const toDelete = new Set<string>([zone.id])
  for (const w of session.nodesByType('wall')) {
    const key = canonEdgeKey(w.start as Vec2, w.end as Vec2)
    if (myKeys.has(key) && !sharedKeys.has(key)) toDelete.add(w.id)
  }
  for (const type of ['slab', 'ceiling']) {
    for (const n of session.nodesByType(type)) {
      const np = n.polygon as Vec2[] | undefined
      if (!np) continue
      const nb = polygonBounds(np)
      if (
        Math.abs(nb.minX - b.minX) < 0.1 &&
        Math.abs(nb.maxX - b.maxX) < 0.1 &&
        Math.abs(nb.minZ - b.minZ) < 0.1 &&
        Math.abs(nb.maxZ - b.maxZ) < 0.1
      )
        toDelete.add(n.id)
    }
  }
  for (const it of session.nodesByType('item')) {
    const p = it.position as [number, number, number] | undefined
    if (!Array.isArray(p)) continue
    if (p[0] > b.minX && p[0] < b.maxX && p[2] > b.minZ && p[2] < b.maxZ) toDelete.add(it.id)
  }
  let removed = 0
  for (const id of toDelete) removed += session.removeNode(id, true).length
  return removed
}

// Furniture arrangement now lives in `./furnish.ts` (relationship-aware engine:
// nightstands beside the bed, TV facing the sofa, chairs around the table,
// kitchen appliances in a run, outdoor scatter). Tools call `furnishRoom()`.

// ── tools ──────────────────────────────────────────────────────────────────

const getSceneTool: ToolSpec = {
  name: 'get_scene',
  description:
    'Inspect the current scene: levels, rooms (zones with polygon + area), walls, and placed items. Call this first to understand context before editing.',
  parameters: '{} (no arguments)',
  async execute(_args, session) {
    const all = nodes(session)
    const levels = all.filter((n) => n.type === 'level')
    const zones = all.filter((n) => n.type === 'zone')
    const walls = all.filter((n) => n.type === 'wall')
    const items = all.filter((n) => n.type === 'item')
    return {
      ok: true,
      data: {
        levels: levels.map((l) => ({ id: l.id, name: l.name ?? null })),
        defaultLevelId: firstOccupiedLevelId(session),
        rooms: zones.map((z) => ({
          id: z.id,
          name: z.name ?? null,
          roomType: (z.metadata as { roomType?: string } | undefined)?.roomType ?? null,
          polygon: z.polygon,
          areaSqM: Math.round(polygonArea((z.polygon as Vec2[]) ?? []) * 100) / 100,
          levelId: z.parentId ?? null,
        })),
        walls: walls.map((w) => {
          const meta = w.metadata as { roomName?: string } | undefined
          return {
            id: w.id,
            name: w.name ?? null,
            room: meta?.roomName ?? null,
            start: w.start,
            end: w.end,
            lengthM: Math.round(wallLength(w.start as Vec2, w.end as Vec2) * 100) / 100,
          }
        }),
        occupiedBounds: occupiedBoundsSummary(session),
        placementHint:
          'Do NOT place new rooms/areas overlapping existing ones. Omit coordinates to auto-place in free space, or call find_space.',
        itemCount: items.length,
        items: items.slice(0, 40).map((it) => {
          const asset = it.asset as { id?: string; name?: string } | undefined
          return { id: it.id, asset: asset?.id ?? null, name: asset?.name ?? null }
        }),
      },
    }
  },
}

const findSpaceTool: ToolSpec = {
  name: 'find_space',
  description:
    'Find a free, non-overlapping location for a new room/area of the given size. Returns a center and a ready-to-use rectangular polygon. Use this before create_room/create_area when you want to control size but not overlap existing rooms.',
  parameters: '{ "width": number, "depth": number }',
  async execute(args, session) {
    const width = asNumber(args.width, 4)
    const depth = asNumber(args.depth, 4)
    const [cx, cz] = findFreeCenter(session, width, depth)
    return {
      ok: true,
      data: { centerX: cx, centerZ: cz, polygon: rectPolygon(width, depth, cx, cz) },
    }
  },
}

const searchCatalogTool: ToolSpec = {
  name: 'search_catalog',
  description:
    'Search the furniture/asset catalog by keyword to find valid assetIds for place_item. Returns id, name, category, and dimensions [width,height,depth] in meters.',
  parameters: '{ "query": string, "category"?: string }',
  async execute(args) {
    const query = String(args.query ?? '').trim()
    const category = args.category ? String(args.category) : undefined
    const results = (query ? searchCatalog(query, category) : allCatalogItems().slice(0, 40)).map(
      (item) => ({
        id: item.id,
        name: item.name,
        category: item.category,
        dimensions: item.dimensions,
      }),
    )
    return { ok: true, data: { results: results.slice(0, 30), total: results.length } }
  },
}

const createRoomTool: ToolSpec = {
  name: 'create_room',
  description:
    'Create a room: builds a zone, floor slab, ceiling, and one wall per polygon edge. Provide polygon as [[x,z], ...] in meters (>=3 points), OR width+depth to auto-make a rectangle. If levelId is omitted the first occupied level is used.',
  parameters:
    '{ "name": string, "polygon"?: [[x,z],...], "width"?: number, "depth"?: number, "centerX"?: number, "centerZ"?: number, "levelId"?: string, "color"?: string, "wallHeight"?: number, "wallThickness"?: number }',
  async execute(args, session) {
    const levelId = resolveLevelId(session, args.levelId)
    if (!levelId) return { ok: false, error: 'No level found. The scene has no occupied level.' }
    const level = session.getNode(levelId)
    if (!level || level.type !== 'level') return { ok: false, error: 'No valid level found.' }

    let polygon = asVec2Array(args.polygon)
    if (!polygon) {
      const width = asNumber(args.width, 4)
      const depth = asNumber(args.depth, 4)
      const hasCenter = args.centerX !== undefined && args.centerZ !== undefined
      if (hasCenter) {
        let cx = asNumber(args.centerX, 0)
        let cz = asNumber(args.centerZ, 0)
        const overlaps = occupiedRects(session).some((r) => rectsOverlap(rectFor(width, depth, cx, cz), r))
        if (overlaps) [cx, cz] = findFreeCenter(session, width, depth)
        polygon = rectPolygon(width, depth, cx, cz)
      } else {
        // Snap flush to the east of the right-most room, sharing its wall and
        // matching its depth — so the new room joins the plan with one clean
        // shared wall (and a connecting door) instead of floating apart.
        const ref = rightmostZoneRect(session)
        if (ref) {
          const useDepth = args.depth !== undefined ? depth : ref.maxZ - ref.minZ
          const cz = (ref.minZ + ref.maxZ) / 2
          const cx = ref.maxX + width / 2
          polygon = rectPolygon(width, useDepth, cx, cz)
        } else {
          polygon = rectPolygon(width, depth, 0, 0)
        }
      }
    }

    const name = String(args.name ?? 'Room')
    const zone = ZoneNode.parse({
      name,
      polygon,
      color: (args.color as string) ?? '#60a5fa',
      metadata: { aiTool: 'create_room' },
    })
    const slab = SlabNode.parse({
      polygon,
      materialPreset: DEFAULT_ROOM_SLAB_MATERIAL_PRESET,
      metadata: { aiTool: 'create_room' },
    })
    const ceiling = CeilingNode.parse({ polygon, metadata: { aiTool: 'create_room' } })

    // Build walls, reusing any existing wall on a shared edge (so abutting rooms
    // share a single wall) and remembering it as the connection point.
    const existing = wallMapByKey(session)
    const createdWalls: Array<ReturnType<typeof WallNode.parse>> = []
    let sharedWall: SceneNode | null = null
    for (let index = 0; index < polygon.length; index++) {
      const start = polygon[index]!
      const end = polygon[(index + 1) % polygon.length]!
      const key = canonEdgeKey(start, end)
      const ex = existing.get(key)
      if (ex) {
        sharedWall = sharedWall ?? ex
        continue
      }
      createdWalls.push(
        WallNode.parse({
          name: `${name} wall ${index + 1}`,
          start,
          end,
          ...(args.wallHeight !== undefined ? { height: asNumber(args.wallHeight, 2.5) } : {}),
          ...(args.wallThickness !== undefined ? { thickness: asNumber(args.wallThickness, 0.1) } : {}),
          metadata: { aiTool: 'create_room', roomName: name, edgeIndex: index },
        }),
      )
    }

    const entries: Array<{ node: SceneNode; parentId: string }> = [
      { node: zone as unknown as SceneNode, parentId: levelId },
      { node: slab as unknown as SceneNode, parentId: levelId },
      { node: ceiling as unknown as SceneNode, parentId: levelId },
      ...createdWalls.map((wall) => ({ node: wall as unknown as SceneNode, parentId: levelId })),
    ]

    // Connect the room: prefer a door on the shared wall; otherwise put a door on
    // the wall facing the rest of the layout so the room is never sealed off.
    const layoutBounds = occupiedBoundsSummary(session)
    let connectWall: SceneNode | null = sharedWall as SceneNode | null
    if (!connectWall && createdWalls.length > 0 && layoutBounds) {
      const layoutCx = (layoutBounds.minX + layoutBounds.maxX) / 2
      const layoutCz = (layoutBounds.minZ + layoutBounds.maxZ) / 2
      connectWall = createdWalls
        .map((w) => {
          const mx = ((w.start as Vec2)[0] + (w.end as Vec2)[0]) / 2
          const mz = ((w.start as Vec2)[1] + (w.end as Vec2)[1]) / 2
          return { w, d: Math.hypot(mx - layoutCx, mz - layoutCz) }
        })
        .sort((a, b) => a.d - b.d)[0]!.w as unknown as SceneNode
    }
    let doorId: string | undefined
    if (connectWall) {
      const wlen = wallLength(connectWall.start as Vec2, connectWall.end as Vec2)
      if (wlen >= 1.0) {
        const door = DoorNode.parse({
          wallId: connectWall.id,
          parentId: connectWall.id,
          position: [wlen / 2, 1.025, 0],
          width: 0.9,
          height: 2.05,
        })
        doorId = door.id
        entries.push({ node: door as unknown as SceneNode, parentId: connectWall.id })
      }
    }

    session.addNodes(entries)

    // Tag interior/exterior wall sides so Cutaway mode works after adding a room.
    recomputeWallSides(session, levelId)

    return {
      ok: true,
      mutated: true,
      data: {
        zoneId: zone.id,
        slabId: slab.id,
        ceilingId: ceiling.id,
        wallIds: createdWalls.map((w) => w.id),
        connectedVia: sharedWall ? 'shared-wall' : connectWall ? 'new-door' : 'none',
        doorId,
        areaSqM: Math.round(polygonArea(polygon) * 100) / 100,
      },
    }
  },
}

const createAreaTool: ToolSpec = {
  name: 'create_area',
  description:
    'Create an open ground area (a zone + floor slab, NO walls or ceiling). Use this for outdoor regions like a garden, lawn, patio, or to approximate a pool/water with a blue color. Set fence=true to enclose it with a fence (do this for gardens/yards). Provide polygon as [[x,z],...] OR width+depth (+optional centerX/centerZ). If you omit coordinates it is auto-placed in free space. Returns zoneId + slabId you can pass to furnish_room.',
  parameters:
    '{ "name": string, "polygon"?: [[x,z],...], "width"?: number, "depth"?: number, "centerX"?: number, "centerZ"?: number, "color"?: string, "fence"?: boolean, "fenceHeight"?: number, "fenceStyle"?: "slat"|"rail"|"privacy", "levelId"?: string }',
  async execute(args, session) {
    const levelId = resolveLevelId(session, args.levelId)
    if (!levelId) return { ok: false, error: 'No level found to add the area to.' }
    const level = session.getNode(levelId)
    if (!level || level.type !== 'level') return { ok: false, error: 'No valid level found.' }

    let polygon = asVec2Array(args.polygon)
    if (!polygon) {
      const width = asNumber(args.width, 6)
      const depth = asNumber(args.depth, 6)
      const hasCenter = args.centerX !== undefined && args.centerZ !== undefined
      let [cx, cz] = hasCenter
        ? [asNumber(args.centerX, 0), asNumber(args.centerZ, 0)]
        : findFreeCenter(session, width, depth)
      const overlaps = occupiedRects(session).some((r) => rectsOverlap(rectFor(width, depth, cx, cz), r))
      if (overlaps) [cx, cz] = findFreeCenter(session, width, depth)
      polygon = rectPolygon(width, depth, cx, cz)
    }

    const name = String(args.name ?? 'Area')
    const outdoorRole = inferOutdoorRole(name)
    const zone = ZoneNode.parse({
      name,
      polygon,
      color: (args.color as string) ?? (outdoorRole === 'pool' ? '#38bdf8' : '#4ade80'),
      metadata: { aiTool: 'create_area', roomType: outdoorRole, outdoor: true },
    })
    const slab = SlabNode.parse({ polygon, metadata: { aiTool: 'create_area' } })

    const entries: Array<{ node: SceneNode; parentId: string }> = [
      { node: zone as unknown as SceneNode, parentId: levelId },
      { node: slab as unknown as SceneNode, parentId: levelId },
    ]

    const fenceIds: string[] = []
    if (args.fence) {
      const fenceHeight = asNumber(args.fenceHeight, 1.2)
      const fenceStyle = (['slat', 'rail', 'privacy'] as const).includes(args.fenceStyle as never)
        ? (args.fenceStyle as 'slat' | 'rail' | 'privacy')
        : 'slat'
      for (let i = 0; i < polygon.length; i++) {
        const fence = FenceNode.parse({
          start: polygon[i],
          end: polygon[(i + 1) % polygon.length],
          height: fenceHeight,
          style: fenceStyle,
          metadata: { aiTool: 'create_area', areaName: name },
        })
        fenceIds.push(fence.id)
        entries.push({ node: fence as unknown as SceneNode, parentId: levelId })
      }
    }

    session.addNodes(entries)

    return {
      ok: true,
      mutated: true,
      data: {
        zoneId: zone.id,
        slabId: slab.id,
        fenceIds,
        areaSqM: Math.round(polygonArea(polygon) * 100) / 100,
      },
    }
  },
}

const designHomeTool: ToolSpec = {
  name: 'design_home',
  description:
    'Generate a COMPLETE, functional home in ONE call. REPLACES the current home. Merges user intent (bedrooms, garage, backyard, pool). Plans deterministically, validates/repairs, then sends a top-down plan image + JSON to a vision model (Gemini via FAL) for interior-design review and safe replan before the scene is revealed. HALLWAY spine, entry door, windows, attached garden, optional pool:true, garage near kitchen. Pass garden/backyard/pool flags as needed. Furnishes with varied catalog picks. Use for all whole-home requests. replace:false only for empty levels.',
  parameters:
    '{ "rooms": [{ "type": string, "name"?: string }], "garden"?: boolean, "backyard"?: boolean, "pool"?: boolean, "furnish"?: boolean, "shape"?: "auto"|"rect"|"l", "replace"?: boolean, "levelId"?: string }',
  async execute(args, session, ctx) {
    // The model often guesses a levelId (e.g. "Level1") that does not exist in
    // the scene. If the requested level is missing or isn't actually a level,
    // fall back to the first real level so nodes don't get orphaned/removed.
    const levelId = resolveLevelId(session, args.levelId)
    if (!levelId) return { ok: false, error: 'No level found to build the home on.' }

    const mergedArgs = ctx?.messages?.length
      ? mergeDesignHomeArgs(args, ctx.messages)
      : args
    const intent = extractDesignIntent(ctx?.messages ?? [])

    const requests = buildRoomListFromIntent(parseRoomRequests(mergedArgs.rooms), intent)

    if (requests.length === 0) {
      return { ok: false, error: 'Provide a non-empty "rooms" list, e.g. [{"type":"living"},{"type":"kitchen"}].' }
    }

    const replacedNodes = mergedArgs.replace === false ? 0 : clearLevelForRebuild(session, levelId)

    const shapeArg =
      mergedArgs.shape === 'rect' || mergedArgs.shape === 'l' ? mergedArgs.shape : 'auto'
    const layoutSeed = deriveLayoutSeed(ctx?.messages ?? [], { varyPerCall: true })
    const planOptions = applyLayoutVariety(
      {
        garden: Boolean(mergedArgs.garden),
        backyard: Boolean(mergedArgs.backyard),
        pool: Boolean(mergedArgs.pool),
        shape: shapeArg,
      },
      layoutSeed,
    )

    const {
      plan,
      report,
      repairs,
      visionApplied,
      visionPassed,
      visionReviewAttempted,
      visionReviewMs,
      visionReviewError,
      visionEndpoint,
      layoutSource,
      visionScore,
      visionIterations,
    } = await planHomeWithVisionReview(requests, intent, planOptions, { signal: ctx?.signal })

    const finalReport = validateHomePlan(plan, intent, planOptions)
    const buildStats = applyPlannedHomeToSession(
      session,
      levelId,
      plan,
      mergedArgs.furnish !== false,
    )

    return {
      ok: true,
      mutated: true,
      deferPublish: true,
      data: {
        rooms: buildStats.rooms,
        houseWidth: plan.houseWidth,
        houseDepth: plan.houseDepth,
        doors: buildStats.doors,
        windows: buildStats.windows,
        garden: buildStats.garden,
        pool: buildStats.pool,
        furnishedRooms: buildStats.furnishedRooms,
        itemsPlaced: buildStats.itemsPlaced,
        replacedNodes,
        qualityOk: finalReport.ok,
        qualityIssues: finalReport.issues.map((i) => i.code),
        repairs,
        visionReview: isVisionReviewConfigured(),
        visionReviewAttempted,
        visionReviewMs,
        visionReviewError,
        visionEndpoint,
        visionPassed,
        visionScore,
        visionIterations,
        visionApplied,
        layoutSeed,
        layoutSource,
        publicRoomOrder: planOptions.publicRoomOrder,
        footprintShape: plan.shape,
      },
    }
  },
}

const furnishRoomTool: ToolSpec = {
  name: 'furnish_room',
  description:
    'Fill a room or outdoor area with appropriate items from the catalog. Pass roomType (indoor: bedroom, kitchen, bathroom, living, dining, office, laundry, entry, hallway, storage; outdoor: garden, yard, patio) and either a zoneId (existing room/area) or a polygon. Outdoor types scatter plants/trees naturally. Items are auto-arranged without overlaps.',
  parameters:
    '{ "roomType": string, "zoneId"?: string, "polygon"?: [[x,z],...], "levelId"?: string }',
  async execute(args, session) {
    const roomType = String(args.roomType ?? '').toLowerCase()
    if (!roomType) {
      return {
        ok: false,
        error: `Provide a roomType. Valid: ${FURNISH_ROOM_TYPES.join(', ')}.`,
      }
    }

    let polygon = asVec2Array(args.polygon)
    let levelId = (args.levelId as string) || ''
    if (args.zoneId) {
      const zone = session.getNode(String(args.zoneId))
      if (!zone || zone.type !== 'zone') {
        return { ok: false, error: `zoneId ${String(args.zoneId)} is not a zone.` }
      }
      polygon = polygon ?? (zone.polygon as Vec2[])
      levelId = levelId || (zone.parentId as string) || ''
    }
    levelId = levelId || firstOccupiedLevelId(session) || ''
    if (!levelId) return { ok: false, error: 'No level found to furnish into.' }
    if (!polygon) {
      return { ok: false, error: 'Provide a zoneId or a polygon so the room can be furnished.' }
    }

    // Idempotent: clear furniture we previously auto-placed in this room so
    // re-furnishing replaces it instead of stacking new items on top.
    const cleared = clearFurnitureInside(session, polygon)

    const isOutdoor = isOutdoorType(roomType)
    const obstacles = isOutdoor ? [] : roomOpenings(session, polygon)
    const missing: string[] = []
    const placements = furnishRoom(roomType, polygon, obstacles)
    const itemNodes = placements.map((p) =>
      ItemNode.parse({
        name: p.item.name,
        position: [p.x, 0, p.z],
        rotation: [0, (p.rotationDeg * Math.PI) / 180, 0],
        asset: makeItemAsset(p.item),
        metadata: { aiTool: 'furnish_room', roomType },
      }),
    )

    if (itemNodes.length > 0) {
      session.addNodes(
        itemNodes.map((node) => ({ node: node as unknown as SceneNode, parentId: levelId })),
      )
    }

    return {
      ok: true,
      mutated: itemNodes.length > 0,
      data: {
        placed: itemNodes.length,
        replaced: cleared,
        items: placements.map((p) => p.item.name),
        skippedRoles: missing,
      },
    }
  },
}

const placeItemTool: ToolSpec = {
  name: 'place_item',
  description:
    'Place a single catalog item. Use search_catalog first to get a valid assetId. position is [x,y,z] meters (y is up; use 0 for floor). Floor items are parented to a level; pass levelId or it defaults to the first occupied level.',
  parameters:
    '{ "assetId": string, "position": [x,y,z], "rotationDeg"?: number, "levelId"?: string }',
  async execute(args, session) {
    const assetId = String(args.assetId ?? '')
    const asset = findCatalogItemById(assetId)
    if (!asset) {
      const suggestions = searchCatalog(assetId).slice(0, 5).map((i) => i.id)
      return {
        ok: false,
        error: `Unknown assetId "${assetId}". Did you mean: ${suggestions.join(', ') || 'use search_catalog'}?`,
      }
    }
    const levelId = resolveLevelId(session, args.levelId)
    if (!levelId) return { ok: false, error: 'No level found to place item into.' }

    const pos = Array.isArray(args.position) ? (args.position as number[]) : [0, 0, 0]
    const position: [number, number, number] = [
      asNumber(pos[0], 0),
      asNumber(pos[1], 0),
      asNumber(pos[2], 0),
    ]
    const rotationDeg = asNumber(args.rotationDeg, 0)

    const item = ItemNode.parse({
      name: asset.name,
      position,
      rotation: [0, (rotationDeg * Math.PI) / 180, 0],
      asset: makeItemAsset(asset),
      metadata: { aiTool: 'place_item' },
    })
    const id = session.addNode(item as unknown as SceneNode, levelId)
    return { ok: true, mutated: true, data: { itemId: id, name: asset.name } }
  },
}

const addDoorTool: ToolSpec = {
  name: 'add_door',
  description:
    'Add a door to an existing wall. position is 0..1 along the wall (0=start, 0.5=center, 1=end). Use get_scene to find wallIds.',
  parameters:
    '{ "wallId": string, "position"?: number, "width"?: number, "height"?: number }',
  async execute(args, session) {
    const wall = session.getNode(String(args.wallId))
    if (!wall || wall.type !== 'wall') {
      return { ok: false, error: `wallId ${String(args.wallId)} is not a wall.` }
    }
    const width = asNumber(args.width, 0.9)
    const height = asNumber(args.height, 2.1)
    const length = wallLength(wall.start as Vec2, wall.end as Vec2)
    if (length < width) {
      return { ok: false, error: `Wall is ${length.toFixed(2)}m, too short for a ${width}m door.` }
    }
    const t = asNumber(args.position, 0.5)
    const localX = wallLocalXFromT(wall.start as Vec2, wall.end as Vec2, t, width)
    const door = DoorNode.parse({
      wallId: wall.id,
      parentId: wall.id,
      position: [localX, height / 2, 0],
      width,
      height,
    })
    const id = session.addNode(door as unknown as SceneNode, wall.id)
    return { ok: true, mutated: true, data: { doorId: id } }
  },
}

const addWindowTool: ToolSpec = {
  name: 'add_window',
  description:
    'Add a window to an existing wall. position is 0..1 along the wall; sillHeight is meters from floor to window bottom.',
  parameters:
    '{ "wallId": string, "position"?: number, "width"?: number, "height"?: number, "sillHeight"?: number }',
  async execute(args, session) {
    const wall = session.getNode(String(args.wallId))
    if (!wall || wall.type !== 'wall') {
      return { ok: false, error: `wallId ${String(args.wallId)} is not a wall.` }
    }
    const width = asNumber(args.width, 1.5)
    const height = asNumber(args.height, 1.5)
    const sillHeight = asNumber(args.sillHeight, 0.9)
    const length = wallLength(wall.start as Vec2, wall.end as Vec2)
    if (length < width) {
      return { ok: false, error: `Wall is ${length.toFixed(2)}m, too short for a ${width}m window.` }
    }
    const t = asNumber(args.position, 0.5)
    const localX = wallLocalXFromT(wall.start as Vec2, wall.end as Vec2, t, width)
    const win = WindowNode.parse({
      wallId: wall.id,
      parentId: wall.id,
      position: [localX, sillHeight + height / 2, 0],
      width,
      height,
    })
    const id = session.addNode(win as unknown as SceneNode, wall.id)
    return { ok: true, mutated: true, data: { windowId: id } }
  },
}

// ── paint / materials ────────────────────────────────────────────────────────

/** Material presets the renderer understands (MaterialSchema.preset). */
const MATERIAL_PRESETS = new Set([
  'white',
  'brick',
  'concrete',
  'wood',
  'glass',
  'metal',
  'plaster',
  'tile',
  'marble',
])

/** Common colour names → hex, so the model can say "yellow" not "#facc15". */
const COLOR_NAMES: Record<string, string> = {
  white: '#ffffff',
  black: '#1a1a1a',
  gray: '#9ca3af',
  grey: '#9ca3af',
  silver: '#c0c0c0',
  charcoal: '#36454f',
  red: '#dc2626',
  crimson: '#b91c1c',
  maroon: '#7f1d1d',
  orange: '#f97316',
  amber: '#f59e0b',
  yellow: '#facc15',
  gold: '#d4af37',
  cream: '#fdf6e3',
  beige: '#e8dcc0',
  tan: '#d2b48c',
  brown: '#8b5e3c',
  green: '#16a34a',
  olive: '#6b7f3a',
  lime: '#84cc16',
  mint: '#a7f3d0',
  teal: '#0d9488',
  turquoise: '#40e0d0',
  cyan: '#06b6d4',
  blue: '#2563eb',
  navy: '#1e3a8a',
  sky: '#7dd3fc',
  lavender: '#c4b5fd',
  purple: '#7c3aed',
  violet: '#8b5cf6',
  magenta: '#d946ef',
  pink: '#ec4899',
  peach: '#ffd9b3',
  coral: '#ff7f50',
}

function resolveColorHex(input: string): string | null {
  const v = input.trim().toLowerCase()
  if (/^#?[0-9a-f]{6}$/.test(v)) return v.startsWith('#') ? v : `#${v}`
  if (/^#?[0-9a-f]{3}$/.test(v)) {
    const h = v.replace('#', '')
    return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`
  }
  return COLOR_NAMES[v] ?? null
}

type MaterialSchemaLike = {
  preset?: string
  properties?: { color: string; roughness: number; metalness: number; opacity: number; transparent: boolean; side: string }
}

/** Build a MaterialSchema from a preset name or a colour, or return an error string. */
function buildPaintMaterial(
  materialArg: unknown,
  colorArg: unknown,
): { material: MaterialSchemaLike } | { error: string } {
  const material = typeof materialArg === 'string' ? materialArg.trim().toLowerCase() : ''
  const color = typeof colorArg === 'string' ? colorArg.trim() : ''

  if (material && MATERIAL_PRESETS.has(material)) {
    return { material: { preset: material } }
  }
  // A named material that isn't a preset but is a known colour → treat as colour.
  const hex = color ? resolveColorHex(color) : material ? resolveColorHex(material) : null
  if (hex) {
    return {
      material: {
        preset: 'custom',
        properties: { color: hex, roughness: 0.9, metalness: 0, opacity: 1, transparent: false, side: 'front' },
      },
    }
  }
  return {
    error: `Provide a material (one of: ${[...MATERIAL_PRESETS].join(', ')}) or a color (name like "yellow" or hex like "#ffcc00").`,
  }
}

const paintTool: ToolSpec = {
  name: 'paint',
  description:
    'Apply a material or paint color to surfaces. target: "walls" (default), "floor", "ceiling", or "roof". For walls, side controls which face: "interior" (rooms inside), "exterior" (outside facade), or "both" (default). Pass EITHER material (wood, brick, concrete, white, glass, metal, plaster, tile, marble) OR color (a name like "yellow"/"sky blue" or a hex like "#ffcc00"). Optionally pass zoneId to limit painting to one room. Examples: wood on interior walls → {target:"walls",side:"interior",material:"wood"}; yellow exterior → {target:"walls",side:"exterior",color:"yellow"}.',
  parameters:
    '{ "target"?: "walls"|"floor"|"ceiling"|"roof", "side"?: "interior"|"exterior"|"both", "material"?: string, "color"?: string, "zoneId"?: string }',
  async execute(args, session) {
    const built = buildPaintMaterial(args.material, args.color)
    if ('error' in built) return { ok: false, error: built.error }
    const mat = built.material

    const target = String(args.target ?? 'walls').toLowerCase()
    const side = String(args.side ?? 'both').toLowerCase()

    // Optional room restriction.
    let edgeKeys: Set<string> | null = null
    let zoneBounds: ReturnType<typeof polygonBounds> | null = null
    if (args.zoneId) {
      const zone = session.getNode(String(args.zoneId))
      if (!zone || zone.type !== 'zone') {
        return { ok: false, error: `zoneId ${String(args.zoneId)} is not a room.` }
      }
      const poly = zone.polygon as Vec2[]
      edgeKeys = new Set(poly.map((p, i) => canonEdgeKey(p, poly[(i + 1) % poly.length]!)))
      zoneBounds = polygonBounds(poly)
    }

    const insideZone = (poly: Vec2[] | undefined): boolean => {
      if (!zoneBounds || !poly) return !zoneBounds
      const b = polygonBounds(poly)
      const cx = (b.minX + b.maxX) / 2
      const cz = (b.minZ + b.maxZ) / 2
      return cx >= zoneBounds.minX && cx <= zoneBounds.maxX && cz >= zoneBounds.minZ && cz <= zoneBounds.maxZ
    }

    let painted = 0

    if (target === 'walls') {
      for (const wall of session.nodesByType('wall')) {
        if (edgeKeys && !edgeKeys.has(canonEdgeKey(wall.start as Vec2, wall.end as Vec2))) continue
        const patch: Record<string, unknown> = { material: undefined, materialPreset: undefined }
        if (side === 'interior' || side === 'both') {
          patch.interiorMaterial = mat
          patch.interiorMaterialPreset = undefined
        }
        if (side === 'exterior' || side === 'both') {
          patch.exteriorMaterial = mat
          patch.exteriorMaterialPreset = undefined
        }
        if (session.updateNode(wall.id, patch)) painted++
      }
    } else if (target === 'floor') {
      for (const slab of session.nodesByType('slab')) {
        if (!insideZone(slab.polygon as Vec2[] | undefined)) continue
        if (session.updateNode(slab.id, { material: mat, materialPreset: undefined })) painted++
      }
    } else if (target === 'ceiling') {
      for (const ceiling of session.nodesByType('ceiling')) {
        if (!insideZone(ceiling.polygon as Vec2[] | undefined)) continue
        if (session.updateNode(ceiling.id, { material: mat, materialPreset: undefined })) painted++
      }
    } else if (target === 'roof') {
      for (const roof of session.nodesByType('roof')) {
        if (session.updateNode(roof.id, { topMaterial: mat, topMaterialPreset: undefined })) painted++
      }
      for (const seg of session.nodesByType('roof-segment')) {
        if (session.updateNode(seg.id, { topMaterial: mat, topMaterialPreset: undefined })) painted++
      }
    } else {
      return { ok: false, error: `Unknown target "${target}". Use walls, floor, ceiling, or roof.` }
    }

    if (painted === 0) {
      return { ok: false, error: `No ${target} found to paint${args.zoneId ? ' in that room' : ''}.` }
    }
    return {
      ok: true,
      mutated: true,
      data: { target, side: target === 'walls' ? side : undefined, painted },
    }
  },
}

const deleteNodeTool: ToolSpec = {
  name: 'delete_node',
  description:
    'Delete a node by id. Deleting a ROOM/area zone automatically removes its whole room — slab, ceiling, its own (non-shared) walls + their doors/windows, and the furniture inside it — so you only need the zoneId. For other node types pass cascade=true to also remove children.',
  parameters: '{ "id": string, "cascade"?: boolean }',
  async execute(args, session) {
    const id = String(args.id ?? '')
    const node = session.getNode(id)
    if (!node) {
      return { ok: false, error: `Node ${id} not found.` }
    }
    try {
      if (node.type === 'zone') {
        const levelId = (node as { parentId?: string }).parentId
        const removed = deleteRoomCascade(session, node)
        // Remaining walls may flip interior<->exterior once a room is gone.
        if (levelId) recomputeWallSides(session, levelId)
        return { ok: true, mutated: removed > 0, data: { removed, room: node.name } }
      }
      const removed = session.removeNode(id, Boolean(args.cascade))
      return { ok: true, mutated: true, data: { removed: removed.length } }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  },
}

const undoTool: ToolSpec = {
  name: 'undo',
  description: 'Undo the last change(s).',
  parameters: '{ "steps"?: number }',
  async execute(args, session) {
    const steps = session.undo(asNumber(args.steps, 1))
    return { ok: true, mutated: steps > 0, data: { undone: steps } }
  },
}

const redoTool: ToolSpec = {
  name: 'redo',
  description: 'Redo the last undone change(s).',
  parameters: '{ "steps"?: number }',
  async execute(args, session) {
    const steps = session.redo(asNumber(args.steps, 1))
    return { ok: true, mutated: steps > 0, data: { redone: steps } }
  },
}

export const TOOLS: ToolSpec[] = [
  getSceneTool,
  searchCatalogTool,
  findSpaceTool,
  designHomeTool,
  createRoomTool,
  createAreaTool,
  furnishRoomTool,
  placeItemTool,
  addDoorTool,
  addWindowTool,
  paintTool,
  deleteNodeTool,
  undoTool,
  redoTool,
]

const TOOL_MAP = new Map(TOOLS.map((tool) => [tool.name, tool]))

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  session: SceneSession,
  ctx?: ToolExecuteContext,
): Promise<ToolResult> {
  const tool = TOOL_MAP.get(name)
  if (!tool) return { ok: false, error: `Unknown tool "${name}".` }
  try {
    return await tool.execute(args, session, ctx)
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export function toolCatalogForPrompt(): string {
  return TOOLS.map((tool) => `- ${tool.name} ${tool.parameters}\n  ${tool.description}`).join('\n')
}
