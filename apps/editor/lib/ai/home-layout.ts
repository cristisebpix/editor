/**
 * Deterministic whole-home floor-plan planner (v2).
 *
 * Design goals (driven by real home-design rules, not a scatter of boxes):
 *  - A CIRCULATION SPINE: when there are private rooms, a hallway connects the
 *    public front of the house to the private back. Every room gets exactly one
 *    door onto the hallway, so every room is reachable and you never have to
 *    walk through a bedroom to reach another bedroom.
 *  - DESIGN-BASED WINDOWS: windows go on exterior walls only, sized per room
 *    type, capped per room, and never on a wall that already has a door. Service
 *    rooms (garage/storage/laundry) and the hallway get none.
 *  - SHAPE VARIETY: supports an L-shaped footprint (shorter private wing) in
 *    addition to a plain rectangle.
 *
 * Pure geometry — no scene/session dependency, so it is easy to unit test.
 */
import { rectPolygon, type Vec2 } from './geometry'

export interface RoomRequest {
  type: string
  name?: string
}

export interface PlacedRoom {
  type: string
  name: string
  polygon: Vec2[]
  cx: number
  cz: number
  w: number
  d: number
  /** Furnishing category key (bedroom/living/...) or 'hallway'/null. */
  role: string | null
}

export interface Opening {
  point: Vec2
  width: number
  kind: 'door' | 'window'
}

export interface WallSeg {
  start: Vec2
  end: Vec2
}

export interface HomePlan {
  rooms: PlacedRoom[]
  /** Exact wall segments to build (deduped, no coincident overlaps). */
  walls: WallSeg[]
  openings: Opening[]
  /** Backyard / garden zone flush with the house rear facade. */
  garden: { polygon: Vec2[] } | null
  /** Swimming pool zone (inside or adjacent to the garden). */
  pool: { polygon: Vec2[] } | null
  houseWidth: number
  houseDepth: number
  shape: 'rect' | 'l'
}

export interface PlanHomeOptions {
  garden?: boolean
  backyard?: boolean
  pool?: boolean
  shape?: 'rect' | 'l' | 'auto'
  publicRoomOrder?: string[]
  layoutSeed?: number
}

const ROOM_SIZE: Record<string, [number, number]> = {
  living: [5.5, 4.5],
  kitchen: [4, 3.6],
  dining: [4, 3.6],
  family: [5, 4.2],
  lounge: [5, 4.2],
  bedroom: [4, 3.6],
  master: [4.6, 4.2],
  bathroom: [2.6, 2.4],
  toilet: [1.6, 1.5],
  garage: [6, 5.6],
  office: [3.6, 3.2],
  laundry: [2.6, 2.2],
  entry: [2.4, 2.4],
  storage: [2.4, 2.2],
}
const DEFAULT_SIZE: [number, number] = [4, 3.6]

const HALL_DEPTH = 1.6

function round(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** Normalize a free-form label to a layout/furnishing role key. */
export function roleFor(type: string): string {
  const t = type.toLowerCase()
  if (t.includes('living') || t.includes('lounge') || t.includes('family')) return 'living'
  // Check bathroom BEFORE bedroom: "master bathroom"/"master ensuite" must not be
  // captured by the 'master' → bedroom rule below (which would furnish it as a bedroom).
  if (t.includes('bath') || t.includes('toilet') || t.includes('wc') || t.includes('powder'))
    return 'bathroom'
  if (t.includes('master') || t.includes('bed')) return 'bedroom'
  if (t.includes('kitchen')) return 'kitchen'
  if (t.includes('dining')) return 'dining'
  if (t.includes('office') || t.includes('study')) return 'office'
  if (t.includes('laundry') || t.includes('utility')) return 'laundry'
  if (t.includes('garage')) return 'garage'
  if (t.includes('entry') || t.includes('foyer') || t.includes('porch') || t.includes('mudroom'))
    return 'entry'
  if (t.includes('hall') || t.includes('corridor')) return 'hallway'
  if (t.includes('storage') || t.includes('closet') || t.includes('pantry')) return 'storage'
  return 'living'
}

const FRONT_ROLES = new Set(['living', 'kitchen', 'dining', 'garage', 'laundry', 'entry'])
const PUBLIC_ZONE_ORDER = ['living', 'dining', 'kitchen', 'family', 'lounge']
const SERVICE_ZONE_ORDER = ['entry', 'laundry', 'garage', 'storage']

function zoneSortKey(role: string): number {
  const pub = PUBLIC_ZONE_ORDER.indexOf(role)
  if (pub >= 0) return pub
  const svc = SERVICE_ZONE_ORDER.indexOf(role)
  if (svc >= 0) return 20 + svc
  return 50
}

function sortByZone(rooms: Sized[], publicRoomOrder?: string[]): Sized[] {
  const orderIndex = publicRoomOrder
    ? new Map(publicRoomOrder.map((t, i) => [roleFor(t), i]))
    : null
  return [...rooms].sort((a, b) => {
    if (orderIndex) {
      const ia = orderIndex.get(a.role)
      const ib = orderIndex.get(b.role)
      if (ia !== undefined && ib !== undefined) return ia - ib
      if (ia !== undefined) return -1
      if (ib !== undefined) return 1
    }
    return zoneSortKey(a.role) - zoneSortKey(b.role) || a.w - b.w
  })
}

function sizeFor(role: string, type: string): [number, number] {
  if (ROOM_SIZE[type.toLowerCase()]) return ROOM_SIZE[type.toLowerCase()]!
  if (type.toLowerCase().includes('master')) return ROOM_SIZE.master!
  return ROOM_SIZE[role] ?? DEFAULT_SIZE
}

interface Sized {
  type: string
  name: string
  role: string
  w: number
  d: number
}

function sizeAll(requests: RoomRequest[]): Sized[] {
  return requests.map((r) => {
    const role = roleFor(r.type)
    const [w, d] = sizeFor(role, r.type)
    return { type: r.type, name: r.name ?? titleCase(r.type), role, w, d }
  })
}

export function planHome(requests: RoomRequest[], options: PlanHomeOptions = {}): HomePlan {
  // The planner generates its own circulation (a hallway spine), so drop any
  // hallway/corridor room the caller passed in — otherwise it gets placed as a
  // stray square room labeled "Hallway" alongside the real spine.
  const buildable = requests.filter((r) => roleFor(r.type) !== 'hallway')
  const sized = sortByZone(sizeAll(buildable), options.publicRoomOrder)
  const outdoor = Boolean(options.garden || options.backyard)
  const wantPool = Boolean(options.pool)
  if (sized.length === 0) {
    return {
      rooms: [],
      walls: [],
      openings: [],
      garden: null,
      pool: null,
      houseWidth: 0,
      houseDepth: 0,
      shape: 'rect',
    }
  }

  const front = sortByZone(
    sized.filter((r) => FRONT_ROLES.has(r.role)),
    options.publicRoomOrder,
  )
  const back = sortByZone(sized.filter((r) => !FRONT_ROLES.has(r.role)))

  // No private rooms → simple open-plan single row (kitchen/living/dining).
  if (back.length === 0) return layoutSingleRow(sized, { ...options, garden: outdoor, pool: wantPool })

  return layoutWithHallway(front, back, { ...options, garden: outdoor, pool: wantPool })
}

// ── single open-plan row (no private rooms) ───────────────────────────────────

function layoutSingleRow(rooms: Sized[], options: PlanHomeOptions): HomePlan {
  const interiorWidth = Math.max(rooms.reduce((s, r) => s + r.w, 0), 4)
  const depth = Math.max(...rooms.map((r) => r.d))
  const placed: PlacedRoom[] = []
  const scale = interiorWidth / rooms.reduce((s, r) => s + r.w, 0)
  let x = 0
  const boundaries: number[] = []
  for (const r of rooms) {
    const w = r.w * scale
    placed.push(mkRoom(r, w, depth, x + w / 2, depth / 2))
    x += w
    boundaries.push(x)
  }
  const shift: Vec2 = [-interiorWidth / 2, -depth / 2]
  recenter(placed, shift)

  const openings: Opening[] = []
  const entry = placed.find((r) => r.role === 'living') ?? placed[0]!
  openings.push({ point: [entry.cx, round(-depth / 2)], width: 1.0, kind: 'door' })
  for (let i = 0; i < placed.length - 1; i++) {
    const a = placed[i]!
    openings.push({ point: [round(a.cx + a.w / 2), a.cz], width: 0.9, kind: 'door' })
  }
  addWindows(placed, openings)

  const shiftZ = shift[1]
  const garden = makeGarden(options.garden, interiorWidth, depth, shiftZ)
  const pool = makePool(options.pool, garden, interiorWidth)

  return {
    rooms: placed,
    walls: dedupSegs(placed.flatMap(edgesOf)),
    openings,
    garden,
    pool,
    houseWidth: round(interiorWidth),
    houseDepth: round(depth),
    shape: 'rect',
  }
}

// ── hallway-spine layout (public front, hallway, private back) ────────────────

function layoutWithHallway(front: Sized[], back: Sized[], options: PlanHomeOptions): HomePlan {
  const frontW = front.reduce((s, r) => s + r.w, 0)
  const backW = back.reduce((s, r) => s + r.w, 0)
  const interiorWidth = Math.max(frontW, backW, 6)
  const bedroomCount = back.filter((r) => r.role === 'bedroom').length

  if (bedroomCount >= 4) {
    return layoutLargeWithDoubleHallway(front, back, options)
  }

  // Choose footprint shape. An L-shape keeps each wing at its natural width and
  // left-aligns both rows, so the shorter wing leaves a notch (a real L / step).
  // We pick it whenever the public and private wings differ enough to read as a
  // deliberate shape — giving variety instead of always-rectangular boxes.
  const wantL =
    options.shape === 'l' ||
    (options.shape !== 'rect' &&
      bedroomCount < 4 &&
      front.length >= 1 &&
      back.length >= 1 &&
      Math.abs(frontW - backW) > 1.5)
  const shape: 'rect' | 'l' = wantL ? 'l' : 'rect'
  const frontTarget = shape === 'l' ? frontW : interiorWidth
  const backTarget = shape === 'l' ? backW : interiorWidth

  const frontDepth = front.length > 0 ? Math.max(...front.map((r) => r.d)) : 0
  const backDepth = Math.max(...back.map((r) => r.d))
  const houseDepth = frontDepth + HALL_DEPTH + backDepth

  const placed: PlacedRoom[] = []

  // Front row (public), left-aligned.
  if (front.length > 0) {
    const scale = frontTarget / frontW
    let x = 0
    for (const r of front) {
      const w = r.w * scale
      placed.push(mkRoom(r, w, frontDepth, x + w / 2, frontDepth / 2))
      x += w
    }
  }

  // Hallway band (full interior width), connecting front and back.
  const hallCz = frontDepth + HALL_DEPTH / 2
  placed.push({
    type: 'hallway',
    name: 'Hallway',
    role: 'hallway',
    w: round(interiorWidth),
    d: HALL_DEPTH,
    cx: round(interiorWidth / 2),
    cz: round(hallCz),
    polygon: rectPolygon(interiorWidth, HALL_DEPTH, interiorWidth / 2, hallCz),
  })

  // Back row (private), left-aligned; stretched to backTarget.
  {
    const scale = backTarget / backW
    let x = 0
    const z0 = frontDepth + HALL_DEPTH
    for (const r of back) {
      const w = r.w * scale
      placed.push(mkRoom(r, w, backDepth, x + w / 2, z0 + backDepth / 2))
      x += w
    }
  }

  const shift: Vec2 = [-interiorWidth / 2, -houseDepth / 2]
  recenter(placed, shift)

  // ── circulation: one door per room onto the hallway, plus a front door ──
  const openings: Opening[] = []
  const hallway = placed.find((r) => r.role === 'hallway')!
  const hallFrontZ = round(-houseDepth / 2 + frontDepth) // hallway's north edge
  const hallBackZ = round(-houseDepth / 2 + frontDepth + HALL_DEPTH) // hallway's south edge

  const frontRooms = placed.filter((r) => r.role !== null && FRONT_ROLES.has(r.role))
  const backRooms = placed.filter((r) => r.role !== 'hallway' && !(r.role !== null && FRONT_ROLES.has(r.role)))

  // Front entry door on the street facade.
  const entry =
    frontRooms.find((r) => r.role === 'entry') ??
    frontRooms.find((r) => r.role === 'living') ??
    frontRooms[0] ??
    hallway
  openings.push({ point: [entry.cx, round(-houseDepth / 2)], width: 1.0, kind: 'door' })

  // Each front room → hallway (shared wall at hallFrontZ).
  for (const r of frontRooms) {
    openings.push({ point: [r.cx, hallFrontZ], width: 0.9, kind: 'door' })
  }
  // Each back room → hallway (shared wall at hallBackZ).
  for (const r of backRooms) {
    openings.push({ point: [r.cx, hallBackZ], width: 0.9, kind: 'door' })
  }

  addWindows(placed, openings)

  // ── walls: room edges + hallway END walls + only the UNCOVERED parts of the
  // hallway's long edges. The hallway's long sides are otherwise formed by the
  // abutting rooms' walls, so we must not duplicate them (that produced the
  // "two doors on the same wall" artifact). ──
  const segs: WallSeg[] = []
  for (const r of placed) if (r.role !== 'hallway') segs.push(...edgesOf(r))

  const hallNorthZ = round(hallway.cz - HALL_DEPTH / 2)
  const hallSouthZ = round(hallway.cz + HALL_DEPTH / 2)
  const hallW = hallway.cx - interiorWidth / 2
  const hallE = hallway.cx + interiorWidth / 2
  // Hallway east/west end walls (exterior).
  segs.push({ start: [round(hallW), hallNorthZ], end: [round(hallW), hallSouthZ] })
  segs.push({ start: [round(hallE), hallNorthZ], end: [round(hallE), hallSouthZ] })
  // Uncovered spans of the hallway's north edge (front side) and south edge.
  const frontSpans = frontRooms.map((r) => [r.cx - r.w / 2, r.cx + r.w / 2] as [number, number])
  const backSpans = backRooms.map((r) => [r.cx - r.w / 2, r.cx + r.w / 2] as [number, number])
  for (const [x0, x1] of subtractCovered(hallW, hallE, frontSpans))
    segs.push({ start: [round(x0), hallNorthZ], end: [round(x1), hallNorthZ] })
  for (const [x0, x1] of subtractCovered(hallW, hallE, backSpans))
    segs.push({ start: [round(x0), hallSouthZ], end: [round(x1), hallSouthZ] })

  const shiftZ = shift[1]
  const garden = makeGarden(options.garden, interiorWidth, houseDepth, shiftZ)
  const pool = makePool(options.pool, garden, interiorWidth)

  return {
    rooms: placed,
    walls: dedupSegs(segs),
    openings,
    garden,
    pool,
    houseWidth: round(interiorWidth),
    houseDepth: round(houseDepth),
    shape,
  }
}

function layoutLargeWithDoubleHallway(front: Sized[], back: Sized[], options: PlanHomeOptions): HomePlan {
  const bedrooms = back.filter((r) => r.role === 'bedroom')
  const privateSupport = back.filter((r) => r.role !== 'bedroom')
  const frontW = front.reduce((s, r) => s + r.w, 0)
  const supportW = privateSupport.reduce((s, r) => s + r.w, 0)
  const bedroomW = bedrooms.reduce((s, r) => s + r.w, 0)
  const interiorWidth = Math.max(frontW, supportW + 1.6, bedroomW, 8)

  const frontDepth = front.length > 0 ? Math.max(...front.map((r) => r.d)) : 0
  const supportDepth = privateSupport.length > 0 ? Math.max(...privateSupport.map((r) => r.d)) : 0
  const bedroomDepth = Math.max(...bedrooms.map((r) => r.d))
  const privateHallDepth = 1.5
  const houseDepth = frontDepth + HALL_DEPTH + supportDepth + privateHallDepth + bedroomDepth
  const placed: PlacedRoom[] = []

  if (front.length > 0) {
    const scale = interiorWidth / frontW
    let x = 0
    for (const r of front) {
      const w = r.w * scale
      placed.push(mkRoom(r, w, frontDepth, x + w / 2, frontDepth / 2))
      x += w
    }
  }

  const mainHallCz = frontDepth + HALL_DEPTH / 2
  placed.push({
    type: 'hallway',
    name: 'Hallway',
    role: 'hallway',
    w: round(interiorWidth),
    d: HALL_DEPTH,
    cx: round(interiorWidth / 2),
    cz: round(mainHallCz),
    polygon: rectPolygon(interiorWidth, HALL_DEPTH, interiorWidth / 2, mainHallCz),
  })

  const supportZ0 = frontDepth + HALL_DEPTH
  const connectorW = 1.6
  const connectorX0 = interiorWidth / 2 - connectorW / 2
  const connectorX1 = interiorWidth / 2 + connectorW / 2
  if (privateSupport.length > 0) {
    let x = 0
    for (const r of privateSupport) {
      const w = r.w
      if (x < connectorX1 && x + w > connectorX0) x = connectorX1
      placed.push(mkRoom(r, w, supportDepth, x + w / 2, supportZ0 + supportDepth / 2))
      x += w
    }
  }
  if (supportDepth > 0) {
    placed.push({
      type: 'hallway',
      name: 'Private Hall Connector',
      role: 'hallway',
      w: round(connectorW),
      d: round(supportDepth),
      cx: round(interiorWidth / 2),
      cz: round(supportZ0 + supportDepth / 2),
      polygon: rectPolygon(connectorW, supportDepth, interiorWidth / 2, supportZ0 + supportDepth / 2),
    })
  }

  const privateHallCz = supportZ0 + supportDepth + privateHallDepth / 2
  placed.push({
    type: 'hallway',
    name: 'Bedroom Hallway',
    role: 'hallway',
    w: round(interiorWidth),
    d: privateHallDepth,
    cx: round(interiorWidth / 2),
    cz: round(privateHallCz),
    polygon: rectPolygon(interiorWidth, privateHallDepth, interiorWidth / 2, privateHallCz),
  })

  const bedroomZ0 = supportZ0 + supportDepth + privateHallDepth
  {
    const scale = interiorWidth / bedroomW
    let x = 0
    for (const r of bedrooms) {
      const w = r.w * scale
      placed.push(mkRoom(r, w, bedroomDepth, x + w / 2, bedroomZ0 + bedroomDepth / 2))
      x += w
    }
  }

  const shift: Vec2 = [-interiorWidth / 2, -houseDepth / 2]
  recenter(placed, shift)

  const openings: Opening[] = []
  const frontRooms = placed.filter((r) => r.role !== null && FRONT_ROLES.has(r.role))
  const supportRooms = placed.filter((r) => r.role !== 'hallway' && r.role !== 'bedroom' && !(r.role !== null && FRONT_ROLES.has(r.role)))
  const bedroomRooms = placed.filter((r) => r.role === 'bedroom')
  const mainHall = placed.find((r) => r.name === 'Hallway')!
  const privateHall = placed.find((r) => r.name === 'Bedroom Hallway')!
  const connector = placed.find((r) => r.name === 'Private Hall Connector')
  const entry = frontRooms.find((r) => r.role === 'entry') ?? frontRooms.find((r) => r.role === 'living') ?? frontRooms[0] ?? mainHall
  openings.push({ point: [entry.cx, round(-houseDepth / 2)], width: 1.0, kind: 'door' })

  const mainHallFrontZ = round(mainHall.cz - mainHall.d / 2)
  const mainHallBackZ = round(mainHall.cz + mainHall.d / 2)
  const privateHallFrontZ = round(privateHall.cz - privateHall.d / 2)
  const privateHallBackZ = round(privateHall.cz + privateHall.d / 2)
  for (const r of frontRooms) openings.push({ point: [r.cx, mainHallFrontZ], width: 0.9, kind: 'door' })
  for (const r of supportRooms) openings.push({ point: [r.cx, privateHallFrontZ], width: 0.9, kind: 'door' })
  if (connector) {
    openings.push({ point: [connector.cx, mainHallBackZ], width: 0.9, kind: 'door' })
    openings.push({ point: [connector.cx, privateHallFrontZ], width: 0.9, kind: 'door' })
  }
  for (const r of bedroomRooms) openings.push({ point: [r.cx, privateHallBackZ], width: 0.9, kind: 'door' })

  addWindows(placed, openings)

  const segs: WallSeg[] = placed.flatMap(edgesOf)
  const shiftZ = shift[1]
  const garden = makeGarden(options.garden, interiorWidth, houseDepth, shiftZ)
  const pool = makePool(options.pool, garden, interiorWidth)

  return {
    rooms: placed,
    walls: dedupSegs(segs),
    openings,
    garden,
    pool,
    houseWidth: round(interiorWidth),
    houseDepth: round(houseDepth),
    shape: 'rect',
  }
}

// ── windows (design-based) ────────────────────────────────────────────────────

const WINDOW_RULES: Record<string, { max: number; width: number } | null> = {
  living: { max: 2, width: 1.6 },
  kitchen: { max: 1, width: 1.2 },
  dining: { max: 1, width: 1.4 },
  bedroom: { max: 1, width: 1.4 },
  office: { max: 1, width: 1.2 },
  bathroom: { max: 1, width: 0.6 },
  // No windows for these.
  garage: null,
  storage: null,
  laundry: null,
  hallway: null,
}

export function addWindows(rooms: PlacedRoom[], openings: Opening[]): void {
  const doorPoints = openings.filter((o) => o.kind === 'door').map((o) => o.point)
  const near = (p: Vec2) => doorPoints.some((d) => Math.hypot(d[0] - p[0], d[1] - p[1]) < 1.3)

  for (const room of rooms) {
    const rule = WINDOW_RULES[room.role ?? '']
    if (!rule) continue
    const left = room.cx - room.w / 2
    const right = room.cx + room.w / 2
    const top = room.cz - room.d / 2
    const bottom = room.cz + room.d / 2
    // Edge midpoints + outward normals.
    const edges: Array<{ mid: Vec2; normal: Vec2; len: number }> = [
      { mid: [room.cx, top], normal: [0, -1], len: room.w },
      { mid: [room.cx, bottom], normal: [0, 1], len: room.w },
      { mid: [left, room.cz], normal: [-1, 0], len: room.d },
      { mid: [right, room.cz], normal: [1, 0], len: room.d },
    ]
    let placedForRoom = 0
    for (const edge of edges) {
      if (placedForRoom >= rule.max) break
      if (edge.len < 2.4) continue
      if (!isExterior(edge.mid, edge.normal, rooms)) continue
      if (near(edge.mid)) continue
      openings.push({
        point: [round(edge.mid[0]), round(edge.mid[1])],
        width: Math.min(rule.width, edge.len - 0.8),
        kind: 'window',
      })
      placedForRoom++
    }
  }
}

/** An edge is exterior if a point just outside it is not inside any room. */
function isExterior(mid: Vec2, normal: Vec2, rooms: PlacedRoom[]): boolean {
  const probe: Vec2 = [mid[0] + normal[0] * 0.25, mid[1] + normal[1] * 0.25]
  return !rooms.some((r) => pointInRoom(probe, r))
}

function pointInRoom(p: Vec2, r: PlacedRoom): boolean {
  return (
    p[0] > r.cx - r.w / 2 + 0.02 &&
    p[0] < r.cx + r.w / 2 - 0.02 &&
    p[1] > r.cz - r.d / 2 + 0.02 &&
    p[1] < r.cz + r.d / 2 - 0.02
  )
}

// ── helpers ───────────────────────────────────────────────────────────────────

function edgesOf(room: PlacedRoom): WallSeg[] {
  const p = room.polygon
  return p.map((start, i) => ({ start, end: p[(i + 1) % p.length]! }))
}

function segKey(s: WallSeg): string {
  const a = `${s.start[0].toFixed(2)},${s.start[1].toFixed(2)}`
  const b = `${s.end[0].toFixed(2)},${s.end[1].toFixed(2)}`
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

function dedupSegs(segs: WallSeg[]): WallSeg[] {
  const map = new Map<string, WallSeg>()
  for (const s of segs) {
    if (Math.hypot(s.end[0] - s.start[0], s.end[1] - s.start[1]) < 0.05) continue
    const k = segKey(s)
    if (!map.has(k)) map.set(k, s)
  }
  return [...map.values()]
}

/** Return the sub-intervals of [min,max] not covered by any `covered` range. */
function subtractCovered(
  min: number,
  max: number,
  covered: Array<[number, number]>,
): Array<[number, number]> {
  const sorted = [...covered].sort((a, b) => a[0] - b[0])
  const gaps: Array<[number, number]> = []
  let cursor = min
  for (const [a, b] of sorted) {
    if (a > cursor + 0.05) gaps.push([cursor, Math.min(a, max)])
    cursor = Math.max(cursor, b)
  }
  if (cursor < max - 0.05) gaps.push([cursor, max])
  return gaps
}

export function mkRoom(r: Sized, w: number, d: number, cx: number, cz: number): PlacedRoom {
  return {
    type: r.type,
    name: r.name,
    role: r.role,
    w: round(w),
    d: round(d),
    cx: round(cx),
    cz: round(cz),
    polygon: rectPolygon(w, d, cx, cz),
  }
}

function recenter(rooms: PlacedRoom[], shift: Vec2): void {
  for (const room of rooms) {
    room.cx = round(room.cx + shift[0])
    room.cz = round(room.cz + shift[1])
    room.polygon = room.polygon.map(([x, z]) => [round(x + shift[0]), round(z + shift[1])])
  }
}

/** Backyard/garden flush with the house south (rear) facade — no floating gap. */
function makeGarden(
  enabled: boolean | undefined,
  width: number,
  houseDepth: number,
  shiftZ: number,
): { polygon: Vec2[] } | null {
  if (!enabled) return null
  const gardenDepth = Math.max(5, Math.min(houseDepth * 0.85, 9))
  // Pre-recenter the house spans z∈[0, houseDepth]; shiftZ recenters so south facade is at houseDepth + shiftZ.
  const houseRearZ = houseDepth + shiftZ
  const gardenMinZ = houseRearZ
  const cz = gardenMinZ + gardenDepth / 2
  return { polygon: rectPolygon(width, gardenDepth, 0, round(cz)) }
}

/** Pool slab centered in the rear portion of the garden/backyard. */
function makePool(
  enabled: boolean | undefined,
  garden: { polygon: Vec2[] } | null,
  houseWidth: number,
): { polygon: Vec2[] } | null {
  if (!enabled) return null
  const poolW = Math.min(5.5, Math.max(3.5, houseWidth * 0.45))
  const poolD = Math.min(4.5, Math.max(2.8, poolW * 0.65))
  if (garden) {
    const b = garden.polygon.reduce(
      (acc, [x, z]) => ({
        minX: Math.min(acc.minX, x),
        maxX: Math.max(acc.maxX, x),
        minZ: Math.min(acc.minZ, z),
        maxZ: Math.max(acc.maxZ, z),
      }),
      { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity },
    )
    const cx = (b.minX + b.maxX) / 2
    const cz = b.minZ + poolD / 2 + 0.6
    return { polygon: rectPolygon(poolW, poolD, round(cx), round(cz)) }
  }
  const houseRearZ = 0
  const cz = houseRearZ + poolD / 2 + 0.5
  return { polygon: rectPolygon(poolW, poolD, 0, round(cz)) }
}

function titleCase(type: string): string {
  return type
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}
