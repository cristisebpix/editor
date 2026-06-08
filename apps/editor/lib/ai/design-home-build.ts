/**
 * Apply a validated HomePlan to the scene session (walls, zones, furnishings).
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
import type { CatalogItem } from './catalog'
import { furnishRoom, isOutdoorType, type Obstacle } from './furnish'
import type { Vec2 } from './geometry'
import type { HomePlan } from './home-layout'
import type { SceneNode, SceneSession } from './scene-session'

export const DEFAULT_ROOM_SLAB_MATERIAL_PRESET = 'library:wood-woodparquet14'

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
    // best-effort
  }
}

function canonEdgeKey(a: Vec2, b: Vec2): string {
  const r = (n: number) => Math.round(n * 100) / 100
  const p1 = `${r(a[0])},${r(a[1])}`
  const p2 = `${r(b[0])},${r(b[1])}`
  return p1 < p2 ? `${p1}|${p2}` : `${p2}|${p1}`
}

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
      const cx = wx + inX * (clearance / 2)
      const cz = wz + inZ * (clearance / 2)
      const halfAlong = (width + (isDoor ? 0.5 : 0.2)) / 2
      const halfIn = clearance / 2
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

export interface HomeBuildStats {
  rooms: number
  doors: number
  windows: number
  garden: { zoneId: string; fences: number } | null
  pool: { zoneId: string } | null
  furnishedRooms: number
  itemsPlaced: number
}

export function applyPlannedHomeToSession(
  session: SceneSession,
  levelId: string,
  plan: HomePlan,
  furnish = true,
): HomeBuildStats {
  const structure: Array<{ node: SceneNode; parentId: string }> = []
  const wallByKey = new Map<string, { id: string; start: Vec2; end: Vec2 }>()
  const roomZones: Array<{ name: string; role: string; polygon: Vec2[] }> = []

  for (const room of plan.rooms) {
    const zone = ZoneNode.parse({
      name: room.name,
      polygon: room.polygon,
      color: room.role === 'hallway' ? '#cbd5e1' : '#93c5fd',
      metadata: { aiTool: 'design_home', roomType: room.role ?? room.type },
    })
    const slab = SlabNode.parse({
      polygon: room.polygon,
      materialPreset: DEFAULT_ROOM_SLAB_MATERIAL_PRESET,
      metadata: { aiTool: 'design_home' },
    })
    const ceiling = CeilingNode.parse({ polygon: room.polygon, metadata: { aiTool: 'design_home' } })
    structure.push(
      { node: zone as unknown as SceneNode, parentId: levelId },
      { node: slab as unknown as SceneNode, parentId: levelId },
      { node: ceiling as unknown as SceneNode, parentId: levelId },
    )
    roomZones.push({ name: room.name, role: room.role ?? 'living', polygon: room.polygon })
  }

  for (let i = 0; i < plan.walls.length; i++) {
    const { start, end } = plan.walls[i]!
    const key = canonEdgeKey(start, end)
    if (wallByKey.has(key)) continue
    const wall = WallNode.parse({
      name: `Wall ${i + 1}`,
      start,
      end,
      metadata: { aiTool: 'design_home', edgeIndex: i },
    })
    wallByKey.set(key, { id: wall.id, start, end })
    structure.push({ node: wall as unknown as SceneNode, parentId: levelId })
  }

  const wallRecs = [...wallByKey.values()]
  let doorCount = 0
  let windowCount = 0
  for (const opening of plan.openings) {
    const isDoor = opening.kind === 'door'
    const height = isDoor ? 2.05 : 1.3
    let best: { wall: (typeof wallRecs)[number]; localX: number; wlen: number } | null = null
    for (const wall of wallRecs) {
      const localX = localXOnSegment(opening.point, wall.start, wall.end)
      if (localX === null) continue
      const wlen = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1])
      if (wlen < opening.width + 0.1) continue
      if (!best || wlen < best.wlen) best = { wall, localX, wlen }
    }
    if (!best) continue
    const clampedX = Math.max(opening.width / 2, Math.min(best.wlen - opening.width / 2, best.localX))
    if (isDoor) {
      const isExteriorEntry = doorCount === 0
      const door = DoorNode.parse({
        name: isExteriorEntry ? 'Front Door' : `Door ${doorCount + 1}`,
        wallId: best.wall.id,
        parentId: best.wall.id,
        position: [clampedX, height / 2, 0],
        rotation: [0, 0, 0],
        side: 'front',
        width: opening.width,
        height,
        doorCategory: 'interior',
        doorType: 'hinged',
        openingKind: 'door',
        openingShape: 'rectangle',
        swingDirection: isExteriorEntry ? 'outward' : 'inward',
        // Generated homes are easier to read when doors are visibly ajar; a
        // fully closed flush door can disappear into the wall in low/cutaway views.
        swingAngle: isExteriorEntry ? Math.PI / 3 : Math.PI / 5,
        metadata: { aiTool: 'design_home', exteriorEntry: isExteriorEntry },
      })
      structure.push({ node: door as unknown as SceneNode, parentId: best.wall.id })
      doorCount++
    } else {
      const win = WindowNode.parse({
        wallId: best.wall.id,
        parentId: best.wall.id,
        position: [clampedX, 0.9 + height / 2, 0],
        rotation: [0, 0, 0],
        side: 'front',
        width: opening.width,
        height,
        metadata: { aiTool: 'design_home' },
      })
      structure.push({ node: win as unknown as SceneNode, parentId: best.wall.id })
      windowCount++
    }
  }

  let gardenInfo: HomeBuildStats['garden'] = null
  let poolInfo: HomeBuildStats['pool'] = null
  if (plan.garden) {
    const gardenZone = ZoneNode.parse({
      name: 'Garden',
      polygon: plan.garden.polygon,
      color: '#4ade80',
      metadata: { aiTool: 'design_home', roomType: 'garden' },
    })
    const gardenSlab = SlabNode.parse({
      polygon: plan.garden.polygon,
      metadata: { aiTool: 'design_home' },
    })
    structure.push(
      { node: gardenZone as unknown as SceneNode, parentId: levelId },
      { node: gardenSlab as unknown as SceneNode, parentId: levelId },
    )
    let fences = 0
    for (let i = 0; i < plan.garden.polygon.length; i++) {
      const fence = FenceNode.parse({
        start: plan.garden.polygon[i],
        end: plan.garden.polygon[(i + 1) % plan.garden.polygon.length],
        height: 1.2,
        style: 'slat',
        metadata: { aiTool: 'design_home', areaName: 'Garden' },
      })
      structure.push({ node: fence as unknown as SceneNode, parentId: levelId })
      fences++
    }
    gardenInfo = { zoneId: gardenZone.id, fences }
    roomZones.push({ name: 'Garden', role: 'garden', polygon: plan.garden.polygon })
  }

  if (plan.pool) {
    const poolZone = ZoneNode.parse({
      name: 'Swimming Pool',
      polygon: plan.pool.polygon,
      color: '#38bdf8',
      metadata: { aiTool: 'design_home', roomType: 'pool', outdoor: true },
    })
    const poolSlab = SlabNode.parse({
      polygon: plan.pool.polygon,
      metadata: { aiTool: 'design_home' },
    })
    structure.push(
      { node: poolZone as unknown as SceneNode, parentId: levelId },
      { node: poolSlab as unknown as SceneNode, parentId: levelId },
    )
    poolInfo = { zoneId: poolZone.id }
    roomZones.push({ name: 'Swimming Pool', role: 'pool', polygon: plan.pool.polygon })
  }

  session.addNodes(structure)
  recomputeWallSides(session, levelId)

  let furnishedRooms = 0
  let itemTotal = 0
  if (furnish) {
    const ITEM_BUDGET = 48
    const furniture: Array<{ node: SceneNode; parentId: string }> = []
    let roomVariant = 0
    for (const room of roomZones) {
      if (itemTotal >= ITEM_BUDGET) break
      const recipeKey = room.role
      if (!recipeKey) continue
      const isOutdoor = isOutdoorType(recipeKey)
      const obstacles = isOutdoor ? [] : roomOpenings(session, room.polygon)
      const arranged = furnishRoom(recipeKey, room.polygon, obstacles, roomVariant++)
      const placements = arranged.slice(0, Math.max(0, ITEM_BUDGET - itemTotal))
      for (const p of placements) {
        const item = p.item
        furniture.push({
          node: ItemNode.parse({
            name: item.name,
            position: [p.x, 0, p.z],
            rotation: [0, (p.rotationDeg * Math.PI) / 180, 0],
            asset: makeItemAsset(item),
            metadata: { aiTool: 'design_home', roomType: recipeKey },
          }) as unknown as SceneNode,
          parentId: levelId,
        })
      }
      if (placements.length > 0) furnishedRooms++
      itemTotal += placements.length
    }
    if (furniture.length > 0) session.addNodes(furniture)
  }

  return {
    rooms: roomZones.length,
    doors: doorCount,
    windows: windowCount,
    garden: gardenInfo,
    pool: poolInfo,
    furnishedRooms,
    itemsPlaced: itemTotal,
  }
}
