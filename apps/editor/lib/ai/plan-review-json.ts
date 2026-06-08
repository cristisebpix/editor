/**
 * Compact JSON snapshot of a home plan for vision + text review.
 */
import type { DesignIntent } from './design-intent'
import type { QualityReport } from './design-quality'
import type { HomePlan } from './home-layout'

export interface PlanReviewJson {
  footprint: { widthM: number; depthM: number; shape: string }
  userIntent: {
    bedrooms: number
    bathrooms: number
    garage: boolean
    garden: boolean
    pool: boolean
  }
  rooms: Array<{
    name: string
    type: string
    role: string | null
    center: [number, number]
    size: [number, number]
    polygon: Array<[number, number]>
  }>
  outdoor: { garden: boolean; pool: boolean }
  doors: number
  windows: number
  validator: { ok: boolean; issues: string[] }
}

export function exportPlanReviewJson(
  plan: HomePlan,
  intent: DesignIntent,
  report: QualityReport,
): PlanReviewJson {
  return {
    footprint: { widthM: plan.houseWidth, depthM: plan.houseDepth, shape: plan.shape },
    userIntent: {
      bedrooms: intent.minBedrooms,
      bathrooms: intent.bathrooms,
      garage: intent.garage,
      garden: intent.garden || intent.backyard,
      pool: intent.pool,
    },
    rooms: plan.rooms.map((r) => ({
      name: r.name,
      type: r.type,
      role: r.role,
      center: [r.cx, r.cz],
      size: [r.w, r.d],
      polygon: r.polygon.map(([x, z]) => [x, z] as [number, number]),
    })),
    outdoor: { garden: Boolean(plan.garden), pool: Boolean(plan.pool) },
    doors: plan.openings.filter((o) => o.kind === 'door').length,
    windows: plan.openings.filter((o) => o.kind === 'window').length,
    validator: {
      ok: report.ok,
      issues: report.issues.map((i) => `${i.code}: ${i.message}`),
    },
  }
}
