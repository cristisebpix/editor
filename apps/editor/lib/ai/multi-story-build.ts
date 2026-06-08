/**
 * Multi-storey support for design_home: extra levels, room split, stair placement.
 */
import { LevelNode, StairNode, StairSegmentNode } from '@pascal-app/core/schema'
import type { DesignIntent } from './design-intent'
import type { HomePlan, RoomRequest } from './home-layout'
import { roleFor } from './home-layout'
import type { PlanOptions, QualityReport } from './design-quality'
import { applyPlannedHomeToSession } from './design-home-build'
import { planHomeWithVisionReview } from './design-vision-review'
import type { FurnishOptions } from './furnish'
import type { SceneSession } from './scene-session'

const DEFAULT_STOREY_HEIGHT = 2.7
const GROUND_ROLES = new Set([
  'living',
  'kitchen',
  'dining',
  'garage',
  'laundry',
  'entry',
  'office',
  'storage',
  'hallway',
])

export interface LevelRef {
  id: string
  index: number
  name: string
}

export function splitRoomsByStorey(rooms: RoomRequest[], stories: number): {
  ground: RoomRequest[]
  upper: RoomRequest[]
} {
  if (stories <= 1) return { ground: rooms, upper: [] }

  const ground: RoomRequest[] = []
  const upper: RoomRequest[] = []
  let groundBaths = 0
  const bathTotal = rooms.filter((r) => roleFor(r.type) === 'bathroom').length
  const groundBathAllowance = bathTotal > 1 ? 1 : 0

  for (const room of rooms) {
    const role = roleFor(room.type)
    if (role === 'bedroom') {
      upper.push(room)
      continue
    }
    if (role === 'bathroom') {
      if (groundBaths < groundBathAllowance) {
        ground.push(room)
        groundBaths++
      } else {
        upper.push(room)
      }
      continue
    }
    if (GROUND_ROLES.has(role)) {
      ground.push(room)
      continue
    }
    ground.push(room)
  }

  if (ground.length === 0) {
    return { ground: rooms.filter((r) => !['bedroom', 'bathroom'].includes(roleFor(r.type))), upper: rooms.filter((r) => ['bedroom', 'bathroom'].includes(roleFor(r.type))) }
  }

  return { ground, upper }
}

function findBuildingId(session: SceneSession): string | null {
  const buildings = session.nodesByType('building')
  return buildings[0]?.id ?? null
}

export function ensureStoreyLevels(
  session: SceneSession,
  stories: number,
): { levels: LevelRef[]; created: number } {
  const buildingId = findBuildingId(session)
  if (!buildingId || stories <= 1) {
    const levels = session
      .nodesByType('level')
      .map((l) => ({
        id: l.id,
        index: (l.level as number) ?? 0,
        name: String(l.name ?? 'Level'),
      }))
      .sort((a, b) => a.index - b.index)
    return { levels, created: 0 }
  }

  const existing = session
    .nodesByType('level')
    .filter((l) => (l.parentId as string) === buildingId)
    .map((l) => ({
      id: l.id,
      index: (l.level as number) ?? 0,
      name: String(l.name ?? 'Level'),
    }))
    .sort((a, b) => a.index - b.index)

  const occupied = existing.filter((l) => {
    const node = session.getNode(l.id)
    const meta = node?.metadata as { role?: string } | undefined
    return meta?.role !== 'roof'
  })

  let created = 0
  const levels = [...occupied]
  while (levels.filter((l) => l.index < stories).length < stories) {
    const index = levels.length
    const level = LevelNode.parse({
      name: index === 0 ? 'Ground Floor' : index === 1 ? 'Upper Floor' : `Level ${index + 1}`,
      level: index,
      parentId: buildingId,
      metadata: { aiTool: 'design_home' },
    })
    session.addNode(level as unknown as import('./scene-session').SceneNode, buildingId)
    levels.push({ id: level.id, index, name: level.name ?? `Level ${index + 1}` })
    created++
  }

  return { levels: levels.slice(0, stories), created }
}

function hallwayCenter(plan: HomePlan): [number, number] | null {
  const hall = plan.rooms.find((r) => r.role === 'hallway')
  if (hall) return [hall.cx, hall.cz]
  const living = plan.rooms.find((r) => r.role === 'living') ?? plan.rooms[0]
  return living ? [living.cx, living.cz] : null
}

function roomContains(room: HomePlan['rooms'][number], x: number, z: number): boolean {
  return (
    x >= room.cx - room.w / 2 &&
    x <= room.cx + room.w / 2 &&
    z >= room.cz - room.d / 2 &&
    z <= room.cz + room.d / 2
  )
}

/**
 * Pick a stair landing point that sits in circulation on BOTH levels: prefer the
 * ground hallway center, but if it falls outside the upper hallway, slide toward
 * the upper hallway center so the stair lands in a hall (not inside a bedroom).
 */
function sharedCirculationCenter(ground: HomePlan, upper?: HomePlan): [number, number] | null {
  const g = hallwayCenter(ground)
  if (!g) return null
  if (!upper) return g
  const upperHall = upper.rooms.find((r) => r.role === 'hallway')
  if (!upperHall) return g
  if (roomContains(upperHall, g[0], g[1])) return g
  // Midpoint biases toward both halls; fall back to the upper hall center.
  const mid: [number, number] = [(g[0] + upperHall.cx) / 2, (g[1] + upperHall.cz) / 2]
  if (roomContains(upperHall, mid[0], mid[1])) return mid
  return [upperHall.cx, upperHall.cz]
}

export function addStairBetweenLevels(
  session: SceneSession,
  fromLevelId: string,
  toLevelId: string,
  groundPlan: HomePlan,
  upperPlan?: HomePlan,
  rise = DEFAULT_STOREY_HEIGHT,
): string | null {
  const center = sharedCirculationCenter(groundPlan, upperPlan)
  if (!center) return null

  const runLength = 2.8
  const stepCount = Math.max(12, Math.round(rise / 0.18))
  const segment = StairSegmentNode.parse({
    segmentType: 'stair',
    width: 1.0,
    length: runLength,
    height: rise,
    stepCount,
  })
  const stair = StairNode.parse({
    name: 'Main Stair',
    position: [center[0], 0, center[1] + 0.4],
    rotation: 0,
    stairType: 'straight',
    fromLevelId,
    toLevelId,
    slabOpeningMode: 'destination',
    width: 1.0,
    totalRise: rise,
    stepCount,
    railingMode: 'both',
    children: [segment.id],
    metadata: { aiTool: 'design_home' },
  })

  session.addNodes([
    { node: stair as unknown as import('./scene-session').SceneNode, parentId: fromLevelId },
    { node: segment as unknown as import('./scene-session').SceneNode, parentId: stair.id },
  ])
  return stair.id
}

export interface StoreyQuality {
  qualityOk: boolean
  qualityIssues: string[]
  visionPassed: boolean | null
  visionReviewAttempted: boolean
  layoutSource: 'llm' | 'deterministic'
  note?: string
}

export interface MultiStoryBuildResult {
  stories: number
  levelIds: string[]
  groundStats: ReturnType<typeof applyPlannedHomeToSession>
  upperStats: ReturnType<typeof applyPlannedHomeToSession> | null
  stairId: string | null
  levelsCreated: number
  groundQuality: StoreyQuality
  upperQuality: StoreyQuality | null
  qualityOk: boolean
  visionReviewAttempted: boolean
}

function intentForStorey(intent: DesignIntent, rooms: RoomRequest[], isGround: boolean): DesignIntent {
  const bedrooms = rooms.filter((r) => roleFor(r.type) === 'bedroom').length
  const bathrooms = rooms.filter((r) => roleFor(r.type) === 'bathroom').length
  return {
    ...intent,
    bedrooms,
    minBedrooms: bedrooms,
    bathrooms,
    // Outdoor only belongs to the ground floor; upper floors never validate a garden.
    garden: isGround ? intent.garden : false,
    backyard: isGround ? intent.backyard : false,
    pool: isGround ? intent.pool : false,
    allowGarden: isGround ? intent.allowGarden : false,
    stories: 1,
  }
}

function toStoreyQuality(r: {
  report: QualityReport
  visionPassed: boolean | null
  visionReviewAttempted: boolean
  layoutSource: 'llm' | 'deterministic'
  validatorPassed: boolean
  qualityNote?: string
}): StoreyQuality {
  return {
    qualityOk: r.validatorPassed,
    qualityIssues: r.report.issues.map((i) => i.code),
    visionPassed: r.visionPassed,
    visionReviewAttempted: r.visionReviewAttempted,
    layoutSource: r.layoutSource,
    note: r.qualityNote,
  }
}

/**
 * Build a multi-storey home: ground public core + upper bedroom wing, aligned
 * footprint. Each storey is routed through the same validator + vision gate as a
 * single-storey home, and the stair is placed to land in circulation on both.
 */
export async function buildMultiStoryHome(
  session: SceneSession,
  requests: RoomRequest[],
  intent: DesignIntent,
  planOptions: PlanOptions,
  furnish: boolean,
  layoutSeed: number,
  furnishOptions: FurnishOptions = {},
  ctx?: { signal?: AbortSignal },
): Promise<MultiStoryBuildResult> {
  const stories = Math.max(1, intent.stories)
  const { levels, created } = ensureStoreyLevels(session, stories)
  const groundLevel = levels[0]!
  const upperLevel = levels[1]

  const { ground, upper } = splitRoomsByStorey(requests, stories)
  const groundIntent = intentForStorey(intent, ground, true)
  const groundResult = await planHomeWithVisionReview(
    ground,
    groundIntent,
    { ...planOptions, layoutSeed },
    { signal: ctx?.signal },
  )
  const groundPlan = groundResult.plan
  const groundStats = applyPlannedHomeToSession(session, groundLevel.id, groundPlan, furnish, furnishOptions)

  let upperStats: ReturnType<typeof applyPlannedHomeToSession> | null = null
  let stairId: string | null = null
  let upperQuality: StoreyQuality | null = null

  if (upperLevel && upper.length > 0) {
    const upperIntent = intentForStorey(intent, upper, false)
    const upperResult = await planHomeWithVisionReview(
      upper,
      upperIntent,
      {
        ...planOptions,
        garden: false,
        pool: false,
        backyard: false,
        shape: groundPlan.shape,
        layoutSeed: layoutSeed + 17,
        publicRoomOrder: undefined,
      },
      { signal: ctx?.signal },
    )
    const upperPlan = upperResult.plan
    upperStats = applyPlannedHomeToSession(session, upperLevel.id, upperPlan, furnish, furnishOptions)
    stairId = addStairBetweenLevels(session, groundLevel.id, upperLevel.id, groundPlan, upperPlan)
    upperQuality = toStoreyQuality(upperResult)
  }

  const groundQuality = toStoreyQuality(groundResult)

  return {
    stories,
    levelIds: levels.map((l) => l.id),
    groundStats,
    upperStats,
    stairId,
    levelsCreated: created,
    groundQuality,
    upperQuality,
    qualityOk: groundQuality.qualityOk && (upperQuality?.qualityOk ?? true),
    visionReviewAttempted: groundQuality.visionReviewAttempted || Boolean(upperQuality?.visionReviewAttempted),
  }
}
