/**
 * Deterministic design quality checks and repairs for whole-home generation.
 */
import type { DesignIntent } from './design-intent'
import { buildRoomListFromIntent } from './design-intent'
import { polygonBounds } from './geometry'
import {
  type HomePlan,
  planHome,
  type PlacedRoom,
  roleFor,
  type RoomRequest,
} from './home-layout'

export type IssueSeverity = 'error' | 'warn'

export interface QualityIssue {
  code: string
  severity: IssueSeverity
  message: string
}

export interface QualityReport {
  ok: boolean
  issues: QualityIssue[]
  facts: {
    bedroomCount: number
    bathroomCount: number
    hasGarage: boolean
    hasGarden: boolean
    hasPool: boolean
    gardenAttached: boolean
    overlapCount: number
    roomsWithoutDoor: number
  }
}

export interface PlanOptions {
  garden?: boolean
  backyard?: boolean
  pool?: boolean
  shape?: 'rect' | 'l' | 'auto'
  /** Vision-suggested left-to-right order for public/service rooms in the front row. */
  publicRoomOrder?: string[]
  /** Hash from user prompt for footprint / row-order variety. */
  layoutSeed?: number
}

function roomBounds(r: PlacedRoom) {
  return {
    minX: r.cx - r.w / 2,
    maxX: r.cx + r.w / 2,
    minZ: r.cz - r.d / 2,
    maxZ: r.cz + r.d / 2,
  }
}

function rectOverlapArea(
  a: { minX: number; maxX: number; minZ: number; maxZ: number },
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
  gap = 0.05,
): number {
  const ox = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) - gap)
  const oz = Math.max(0, Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) - gap)
  return ox * oz
}

function houseFootprint(rooms: PlacedRoom[]) {
  const indoor = rooms.filter((r) => r.role !== 'garden' && r.role !== 'hallway')
  if (indoor.length === 0) return null
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const r of indoor) {
    const b = roomBounds(r)
    minX = Math.min(minX, b.minX)
    maxX = Math.max(maxX, b.maxX)
    minZ = Math.min(minZ, b.minZ)
    maxZ = Math.max(maxZ, b.maxZ)
  }
  return { minX, maxX, minZ, maxZ }
}

function openingNearRoom(openings: HomePlan['openings'], room: PlacedRoom): boolean {
  const b = roomBounds(room)
  return openings.some((o) => {
    if (o.kind !== 'door') return false
    const [x, z] = o.point
    const onEdge =
      Math.abs(x - b.minX) < 0.35 ||
      Math.abs(x - b.maxX) < 0.35 ||
      Math.abs(z - b.minZ) < 0.35 ||
      Math.abs(z - b.maxZ) < 0.35
    if (!onEdge) return false
    return x >= b.minX - 0.2 && x <= b.maxX + 0.2 && z >= b.minZ - 0.2 && z <= b.maxZ + 0.2
  })
}

function hasExteriorEntryDoor(plan: HomePlan): boolean {
  const indoor = plan.rooms.filter((r) => r.role !== 'garden')
  if (indoor.length === 0) return false
  const publicRooms = indoor.filter((r) => ['living', 'entry', 'hallway', 'dining', 'kitchen'].includes(r.role ?? ''))
  const roomsToCheck = publicRooms.length > 0 ? publicRooms : indoor
  const roomContains = (room: PlacedRoom, x: number, z: number): boolean => {
    const b = roomBounds(room)
    return x > b.minX + 0.02 && x < b.maxX - 0.02 && z > b.minZ + 0.02 && z < b.maxZ - 0.02
  }
  return plan.openings.some((o) => {
    if (o.kind !== 'door') return false
    const [x, z] = o.point
    for (const room of roomsToCheck) {
      const b = roomBounds(room)
      const onWest = Math.abs(x - b.minX) < 0.25 && z >= b.minZ - 0.2 && z <= b.maxZ + 0.2
      const onEast = Math.abs(x - b.maxX) < 0.25 && z >= b.minZ - 0.2 && z <= b.maxZ + 0.2
      const onNorth = Math.abs(z - b.minZ) < 0.25 && x >= b.minX - 0.2 && x <= b.maxX + 0.2
      const onSouth = Math.abs(z - b.maxZ) < 0.25 && x >= b.minX - 0.2 && x <= b.maxX + 0.2
      const probe: [number, number] | null = onWest
        ? [b.minX - 0.25, z]
        : onEast
          ? [b.maxX + 0.25, z]
          : onNorth
            ? [x, b.minZ - 0.25]
            : onSouth
              ? [x, b.maxZ + 0.25]
              : null
      if (probe && !indoor.some((r) => roomContains(r, probe[0], probe[1]))) return true
    }
    return false
  })
}

/**
 * Minimum sensible interior sizes (metres / sqm) — a room below these cannot fit
 * its essential furniture plus a usable walkway, so it reads as a broken cell.
 * Grounded in standard clearances (0.9m walkways, bed/sofa/table footprints).
 */
const ROLE_MIN_SIZE: Record<string, { minSide: number; minArea: number }> = {
  bedroom: { minSide: 2.6, minArea: 8.0 },
  living: { minSide: 3.2, minArea: 12.0 },
  kitchen: { minSide: 2.4, minArea: 7.0 },
  dining: { minSide: 2.6, minArea: 8.0 },
  bathroom: { minSide: 1.4, minArea: 2.8 },
  office: { minSide: 2.2, minArea: 5.5 },
  garage: { minSide: 2.8, minArea: 16.0 },
}

function tooSmallReason(room: PlacedRoom): string | null {
  const role = room.role ?? roleFor(room.type)
  const min = ROLE_MIN_SIZE[role]
  if (!min) return null
  const w = Math.max(room.w, 0.01)
  const d = Math.max(room.d, 0.01)
  if (Math.min(w, d) < min.minSide || w * d < min.minArea) {
    return `${room.name} is too small for a ${role} (${w.toFixed(1)}x${d.toFixed(1)}m).`
  }
  return null
}

/** Do two rooms share a wall span long enough to read as adjacent (>=0.6m)? */
function roomsAdjacent(a: PlacedRoom, b: PlacedRoom): boolean {
  const ab = roomBounds(a)
  const bb = roomBounds(b)
  const touchX =
    (Math.abs(ab.maxX - bb.minX) < 0.2 || Math.abs(bb.maxX - ab.minX) < 0.2) &&
    Math.min(ab.maxZ, bb.maxZ) - Math.max(ab.minZ, bb.minZ) > 0.6
  const touchZ =
    (Math.abs(ab.maxZ - bb.minZ) < 0.2 || Math.abs(bb.maxZ - ab.minZ) < 0.2) &&
    Math.min(ab.maxX, bb.maxX) - Math.max(ab.minX, bb.minX) > 0.6
  return touchX || touchZ
}

const ROLE_SIZE_LIMITS: Record<string, { maxW: number; maxD: number; maxArea: number; maxAspect: number }> = {
  bedroom: { maxW: 5.4, maxD: 5.0, maxArea: 26, maxAspect: 1.65 },
  bathroom: { maxW: 3.6, maxD: 4.0, maxArea: 13, maxAspect: 2.2 },
  kitchen: { maxW: 6.8, maxD: 6.0, maxArea: 34, maxAspect: 2.2 },
  dining: { maxW: 6.8, maxD: 6.0, maxArea: 34, maxAspect: 2 },
  living: { maxW: 8.0, maxD: 6.8, maxArea: 48, maxAspect: 2.1 },
  office: { maxW: 4.8, maxD: 4.5, maxArea: 20, maxAspect: 1.8 },
  laundry: { maxW: 3.6, maxD: 3.4, maxArea: 12, maxAspect: 2.4 },
  storage: { maxW: 3.8, maxD: 3.8, maxArea: 14, maxAspect: 2.5 },
  hallway: { maxW: 24, maxD: 2.4, maxArea: 40, maxAspect: 15 },
}

function implausibleRoomReason(room: PlacedRoom): string | null {
  const role = room.role ?? roleFor(room.type)
  const limit = ROLE_SIZE_LIMITS[role]
  if (!limit) return null
  const w = Math.max(room.w, 0.01)
  const d = Math.max(room.d, 0.01)
  const area = w * d
  const aspect = Math.max(w / d, d / w)
  if (w > limit.maxW || d > limit.maxD || area > limit.maxArea) {
    return `${room.name} is too large for a ${role} (${w.toFixed(1)}x${d.toFixed(1)}m, ${area.toFixed(1)}sqm).`
  }
  if (aspect > limit.maxAspect) {
    return `${room.name} has an unrealistic aspect ratio for a ${role} (${w.toFixed(1)}x${d.toFixed(1)}m).`
  }
  return null
}

export function validateHomePlan(plan: HomePlan, intent: DesignIntent, options: PlanOptions): QualityReport {
  const issues: QualityIssue[] = []
  const indoor = plan.rooms.filter((r) => r.role !== 'garden')
  const bedroomCount = indoor.filter((r) => r.role === 'bedroom').length
  const bathroomCount = indoor.filter((r) => r.role === 'bathroom').length

  const singletonDupes: string[] = []
  const roleCounts = new Map<string, number>()
  for (const room of indoor) {
    if (!room.role || room.role === 'hallway') continue
    roleCounts.set(room.role, (roleCounts.get(room.role) ?? 0) + 1)
  }
  for (const [role, count] of roleCounts) {
    if (role !== 'bedroom' && role !== 'bathroom' && count > 1) {
      singletonDupes.push(role)
    }
  }
  if (singletonDupes.length > 0) {
    issues.push({
      code: 'duplicate_rooms',
      severity: 'error',
      message: `Duplicate room types: ${singletonDupes.join(', ')} (only one living/kitchen/dining allowed).`,
    })
  }
  const hasGarage = indoor.some((r) => r.role === 'garage')
  const hasGarden = Boolean(plan.garden)
  const hasPool = Boolean(plan.pool)

  if (intent.minBedrooms > 0 && bedroomCount < intent.minBedrooms) {
    issues.push({
      code: 'bedroom_count',
      severity: 'error',
      message: `Expected at least ${intent.minBedrooms} bedrooms, got ${bedroomCount}.`,
    })
  }
  if (intent.bathrooms > 0 && bathroomCount < intent.bathrooms) {
    issues.push({
      code: 'bathroom_count',
      severity: 'error',
      message: `Expected at least ${intent.bathrooms} bathrooms, got ${bathroomCount}.`,
    })
  }
  if (intent.garage && !hasGarage) {
    issues.push({ code: 'missing_garage', severity: 'error', message: 'Garage was requested but not planned.' })
  }
  if ((intent.garden || intent.backyard || options.garden || options.backyard) && !hasGarden) {
    issues.push({
      code: 'missing_garden',
      severity: 'error',
      message: 'Backyard/garden was requested but not planned.',
    })
  }
  if ((intent.pool || options.pool) && !hasPool) {
    issues.push({ code: 'missing_pool', severity: 'error', message: 'Pool was requested but not planned.' })
  }
  if (!hasExteriorEntryDoor(plan)) {
    issues.push({ code: 'missing_entry_door', severity: 'error', message: 'No exterior entry door was planned.' })
  }

  const bedroomsForCirculation = indoor.filter((r) => r.role === 'bedroom')
  const hallwaysForCirculation = indoor.filter((r) => r.role === 'hallway')
  const hasEntryRoom = indoor.some((r) => r.role === 'entry')
  if (bedroomCount >= 4 && plan.shape === 'l') {
    issues.push({
      code: 'large_home_notched_footprint',
      severity: 'error',
      message: 'Large 4+ bedroom homes must use one connected rectangular core, not a detached-looking L wing.',
    })
  }
  if (bedroomCount >= 4 && !hasEntryRoom) {
    issues.push({
      code: 'missing_foyer',
      severity: 'error',
      message: 'Large 4+ bedroom homes need a foyer/entry room before the public core.',
    })
  }
  if (bedroomCount >= 3) {
    if (hallwaysForCirculation.length === 0) {
      issues.push({
        code: 'missing_private_hallway',
        severity: 'error',
        message: 'Homes with 3+ bedrooms need a clear hallway/circulation spine.',
      })
    } else {
      const bedroomsOffHall = bedroomsForCirculation.filter((bed) =>
        hallwaysForCirculation.some((hall) => roomsAdjacent(bed, hall)),
      ).length
      if (bedroomsOffHall < bedroomsForCirculation.length) {
        issues.push({
          code: 'bedrooms_not_on_hallway',
          severity: 'error',
          message: `${bedroomsForCirculation.length - bedroomsOffHall} bedroom(s) are not directly connected to the private hallway.`,
        })
      }
    }
  }
  const roomSizeIssues = indoor
    .map((room) => ({ room, reason: implausibleRoomReason(room) }))
    .filter((x): x is { room: PlacedRoom; reason: string } => Boolean(x.reason))
  const hardRoomSizeIssues = roomSizeIssues.filter((x) => ['bedroom', 'bathroom'].includes(x.room.role ?? roleFor(x.room.type)))
  const softRoomSizeIssues = roomSizeIssues.filter((x) => !['bedroom', 'bathroom'].includes(x.room.role ?? roleFor(x.room.type)))
  if (hardRoomSizeIssues.length > 0) {
    issues.push({
      code: 'implausible_room_size',
      severity: 'error',
      message: hardRoomSizeIssues.map((x) => x.reason).slice(0, 3).join(' '),
    })
  }
  if (softRoomSizeIssues.length > 0) {
    issues.push({
      code: 'room_size_warning',
      severity: 'warn',
      message: softRoomSizeIssues.map((x) => x.reason).slice(0, 3).join(' '),
    })
  }

  let overlapCount = 0
  let overlapArea = 0
  let indoorArea = 0
  for (const room of indoor) {
    const b = roomBounds(room)
    indoorArea += Math.max(0, b.maxX - b.minX) * Math.max(0, b.maxZ - b.minZ)
  }
  for (let i = 0; i < indoor.length; i++) {
    for (let j = i + 1; j < indoor.length; j++) {
      const area = rectOverlapArea(roomBounds(indoor[i]!), roomBounds(indoor[j]!))
      if (area > 0) {
        overlapCount++
        overlapArea += area
      }
    }
  }
  const overlapRatio = indoorArea > 0 ? overlapArea / indoorArea : 0
  if (overlapRatio > 0.03) {
    issues.push({
      code: 'room_overlap',
      severity: 'error',
      message: `${overlapCount} overlapping room pair(s).`,
    })
  } else if (overlapCount > 0) {
    issues.push({
      code: 'minor_room_overlap',
      severity: 'warn',
      message: `${overlapCount} minor overlapping room pair(s).`,
    })
  }

  let gardenAttached = true
  if (plan.garden) {
    const house = houseFootprint(plan.rooms)
    const gb = polygonBounds(plan.garden.polygon)
    if (house) {
      const gap = gb.minZ - house.maxZ
      gardenAttached = gap >= -0.08 && gap < 0.35
      if (!gardenAttached) {
        issues.push({
          code: 'garden_detached',
          severity: 'error',
          message: `Garden is not flush with the house rear (gap ${gap.toFixed(2)}m).`,
        })
      }
    }
  }

  let roomsWithoutDoor = 0
  for (const room of indoor) {
    if (room.role === 'hallway') continue
    if (!openingNearRoom(plan.openings, room)) roomsWithoutDoor++
  }
  if (roomsWithoutDoor > 0) {
    issues.push({
      code: 'missing_doors',
      severity: 'warn',
      message: `${roomsWithoutDoor} room(s) may lack a visible door opening.`,
    })
  }

  // Rooms too small to fit their essential furniture + a usable walkway.
  const tooSmall = indoor
    .map((room) => tooSmallReason(room))
    .filter((x): x is string => Boolean(x))
  if (tooSmall.length > 0) {
    issues.push({
      code: 'room_too_small',
      severity: 'warn',
      message: tooSmall.slice(0, 3).join(' '),
    })
  }

  // Adjacency: dining should connect living and kitchen for natural social flow
  // and short food-service routes. Only meaningful once those rooms exist.
  const living = indoor.find((r) => r.role === 'living')
  const kitchen = indoor.find((r) => r.role === 'kitchen')
  const dining = indoor.find((r) => r.role === 'dining')
  if (living && kitchen && dining) {
    const livingDining = roomsAdjacent(living, dining)
    const diningKitchen = roomsAdjacent(dining, kitchen)
    const livingKitchen = roomsAdjacent(living, kitchen)
    if (!diningKitchen && !livingKitchen) {
      issues.push({
        code: 'kitchen_dining_adjacency',
        severity: 'warn',
        message: 'Kitchen is not adjacent to the dining/living area (food service is awkward).',
      })
    }
    if (!livingDining && !livingKitchen) {
      issues.push({
        code: 'public_adjacency',
        severity: 'warn',
        message: 'Living area is not adjacent to the dining/kitchen core.',
      })
    }
  }

  // Privacy: at least one bathroom should sit next to the bedroom cluster.
  const bedrooms = indoor.filter((r) => r.role === 'bedroom')
  const bathrooms = indoor.filter((r) => r.role === 'bathroom')
  if (bedrooms.length > 0 && bathrooms.length > 0) {
    const bathNearBed = bathrooms.some((bath) =>
      bedrooms.some((bed) => roomsAdjacent(bath, bed)),
    )
    const hallways = plan.rooms.filter((r) => r.role === 'hallway')
    const bathOffHall = bathrooms.some((bath) => hallways.some((h) => roomsAdjacent(bath, h)))
    if (!bathNearBed && !bathOffHall) {
      issues.push({
        code: 'bathroom_near_bedroom',
        severity: 'warn',
        message: 'No bathroom is adjacent to the bedrooms or shared circulation.',
      })
    }
  }

  const errors = issues.filter((i) => i.severity === 'error')
  return {
    ok: errors.length === 0,
    issues,
    facts: {
      bedroomCount,
      bathroomCount,
      hasGarage,
      hasGarden,
      hasPool,
      gardenAttached,
      overlapCount,
      roomsWithoutDoor,
    },
  }
}

export interface RepairResult {
  requests: RoomRequest[]
  options: PlanOptions
  repairs: string[]
}

/**
 * Apply deterministic fixes to room list and planner options before re-planning.
 */
export function repairPlanInputs(
  requests: RoomRequest[],
  options: PlanOptions,
  intent: DesignIntent,
  issues: QualityIssue[],
): RepairResult {
  const repairs: string[] = []
  let nextRequests = [...requests]
  let nextOptions = { ...options }

  const codes = new Set(issues.map((i) => i.code))

  if (codes.has('missing_garage') || (intent.garage && !nextRequests.some((r) => roleFor(r.type) === 'garage'))) {
    nextRequests = buildRoomListFromIntent(nextRequests, { ...intent, garage: true })
    repairs.push('added_garage')
  }
  if (
    codes.has('missing_garden') ||
    ((intent.garden || intent.backyard) && !nextOptions.garden && !nextOptions.backyard)
  ) {
    nextOptions.garden = true
    nextOptions.backyard = true
    repairs.push('enabled_garden')
  }
  if (codes.has('missing_pool') || (intent.pool && !nextOptions.pool)) {
    nextOptions.pool = true
    nextOptions.garden = true
    nextOptions.backyard = true
    repairs.push('enabled_pool')
  }
  if (codes.has('bedroom_count') && intent.minBedrooms > 0) {
    nextRequests = buildRoomListFromIntent(nextRequests, intent)
    repairs.push('synced_bedrooms')
  }
  if (codes.has('bathroom_count') && intent.bathrooms > 0) {
    nextRequests = buildRoomListFromIntent(nextRequests, intent)
    repairs.push('synced_bathrooms')
  }
  if (codes.has('duplicate_rooms')) {
    nextRequests = buildRoomListFromIntent(nextRequests, intent)
    repairs.push('deduped_singleton_rooms')
  }

  return { requests: nextRequests, options: nextOptions, repairs }
}

const MAX_REPAIR_ROUNDS = 3

/**
 * Plan, validate, and repair until the layout passes or repair budget is exhausted.
 */
export function planHomeWithQuality(
  requests: RoomRequest[],
  intent: DesignIntent,
  options: PlanOptions = {},
): { plan: HomePlan; report: QualityReport; repairs: string[] } {
  let currentRequests = requests
  let currentOptions: PlanOptions = {
    garden: options.garden ?? intent.garden ?? intent.backyard,
    backyard: options.backyard ?? intent.backyard ?? intent.garden,
    pool: options.pool ?? intent.pool,
    shape: options.shape ?? 'auto',
  }
  const allRepairs: string[] = []
  let plan = planHome(currentRequests, currentOptions)
  let report = validateHomePlan(plan, intent, currentOptions)

  for (let round = 0; round < MAX_REPAIR_ROUNDS && !report.ok; round++) {
    const { requests: fixed, options: fixedOpts, repairs } = repairPlanInputs(
      currentRequests,
      currentOptions,
      intent,
      report.issues,
    )
    if (repairs.length === 0) break
    allRepairs.push(...repairs)
    currentRequests = fixed
    currentOptions = fixedOpts
    plan = planHome(currentRequests, currentOptions)
    report = validateHomePlan(plan, intent, currentOptions)
  }

  return { plan, report, repairs: allRepairs }
}

export function summarizePlanForReview(plan: HomePlan, report: QualityReport): string {
  const rooms = plan.rooms.map((r) => `${r.name} (${r.role ?? r.type}, ${r.w}x${r.d}m)`).join('; ')
  const outdoor = [
    plan.garden ? 'garden' : null,
    plan.pool ? 'pool' : null,
  ]
    .filter(Boolean)
    .join(', ')
  const issues = report.issues.map((i) => `[${i.severity}] ${i.code}: ${i.message}`).join('\n')
  return [
    `Rooms: ${rooms}`,
    outdoor ? `Outdoor: ${outdoor}` : 'Outdoor: none',
    `Footprint: ${plan.houseWidth}m x ${plan.houseDepth}m (${plan.shape})`,
    `Facts: ${JSON.stringify(report.facts)}`,
    issues ? `Issues:\n${issues}` : 'Issues: none',
  ].join('\n')
}
