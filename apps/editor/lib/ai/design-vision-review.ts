/**
 * Vision-based floor-plan review before whole-home designs are revealed.
 * Sends top-down SVG + JSON to a VLM; applies safe replan corrections (not raw scene surgery).
 */
import type { DesignIntent } from './design-intent'
import { buildRoomListFromIntent } from './design-intent'
import type { PlanOptions, QualityReport } from './design-quality'
import { planHomeWithQuality, summarizePlanForReview, validateHomePlan } from './design-quality'
import { exportPlanReviewJson } from './plan-review-json'
import { planTopDownDataUri } from './plan-topdown-svg'
import type { HomePlan, RoomRequest } from './home-layout'
import { roleFor } from './home-layout'
import { applyReviewSuggestion, isDesignReviewEnabled, reviewDesignPlan } from './design-review'
import { callVisionLlm, isVisionReviewConfigured } from './vision-llm'
import { generateLayoutWithLlm, isLlmLayoutEnabled, type LayoutMode } from './llm-layout'

export interface VisionCorrections {
  addRooms?: Array<{ type: string; name?: string }>
  enableGarden?: boolean
  enablePool?: boolean
  enableGarage?: boolean
  shape?: 'rect' | 'l' | 'auto'
  /** Left-to-right order for public/service row, e.g. ["living","dining","kitchen","garage"] */
  publicRoomOrder?: string[]
  /** Force replan even if passed */
  replan?: boolean
  notes?: string
}

export interface VisionDesignReview {
  passed: boolean
  score?: number
  issues: string[]
  corrections?: VisionCorrections
}

const INTERIOR_RULES = `Residential interior-design rules to enforce (mark issues + lower the score when broken):
- ZONING: public (entry/living/dining) at the front, private (bedrooms/baths) in a quiet wing buffered from public rooms, service (kitchen/laundry/garage/storage) grouped with the kitchen as the hinge.
- ADJACENCY: living-dining adjacent; dining-kitchen adjacent (sharing a wall); garage/laundry/storage near kitchen/entry, NOT between living and bedrooms.
- PRIVACY/FLOW: each bedroom reachable from circulation without walking through another bedroom or the living room; at least one bathroom adjacent to or one step from the bedroom cluster.
- CIRCULATION: short halls or open plan (>=1.0m wide); no single full-width hallway band, no dead-end corridors, minimal wasted circulation.
- SIZES/PROPORTION: rooms big enough for their furniture plus 0.9m walkways; no giant or skinny rooms; habitable-room aspect ratio between 1:1 and 1.6:1.
- ENTRY: exactly one exterior entrance door into a public room (entry/living), ideally on the front (top) facade.
- OUTDOOR: backyard/garden flush with the house rear (bottom of the image); pool inside or touching the garden when requested.
- COMPLETENESS: every habitable room has a door to circulation (no floating boxes); match requested bedroom/bathroom counts, garage, pool, and garden.`

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim()
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenceMatch ? fenceMatch[1]! : trimmed
  const start = candidate.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i]!
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
      continue
    }
    if (ch === '"') inString = !inString
    if (inString) continue
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        try {
          return JSON.parse(candidate.slice(start, i + 1)) as Record<string, unknown>
        } catch {
          return null
        }
      }
    }
  }
  return null
}

function parseVisionReview(text: string): VisionDesignReview | null {
  const parsed = extractJsonObject(text)
  if (!parsed) return null
  const issues = Array.isArray(parsed.issues)
    ? (parsed.issues as unknown[]).filter((x) => typeof x === 'string')
    : []
  const rawCorr = parsed.corrections as Record<string, unknown> | undefined
  let corrections: VisionCorrections | undefined
  if (rawCorr && typeof rawCorr === 'object') {
    corrections = {
      addRooms: Array.isArray(rawCorr.addRooms)
        ? (rawCorr.addRooms as Array<{ type?: string; name?: string }>)
            .filter((r) => r && typeof r.type === 'string')
            .map((r) => ({ type: r.type!, name: r.name }))
        : undefined,
      enableGarden: typeof rawCorr.enableGarden === 'boolean' ? rawCorr.enableGarden : undefined,
      enablePool: typeof rawCorr.enablePool === 'boolean' ? rawCorr.enablePool : undefined,
      enableGarage: typeof rawCorr.enableGarage === 'boolean' ? rawCorr.enableGarage : undefined,
      shape:
        rawCorr.shape === 'rect' || rawCorr.shape === 'l' || rawCorr.shape === 'auto'
          ? rawCorr.shape
          : undefined,
      publicRoomOrder: Array.isArray(rawCorr.publicRoomOrder)
        ? (rawCorr.publicRoomOrder as unknown[]).filter((x) => typeof x === 'string')
        : undefined,
      replan: typeof rawCorr.replan === 'boolean' ? rawCorr.replan : undefined,
      notes: typeof rawCorr.notes === 'string' ? rawCorr.notes : undefined,
    }
  }
  return {
    passed: Boolean(parsed.passed),
    score: typeof parsed.score === 'number' ? parsed.score : undefined,
    issues,
    corrections,
  }
}

export { isVisionReviewConfigured }

export interface VisionReviewResult {
  review: VisionDesignReview | null
  attempted: boolean
  durationMs: number
  endpoint?: string
  error?: string
}

interface CandidateReviewResult {
  plan: HomePlan
  report: QualityReport
  repairs: string[]
  source: 'llm' | 'deterministic'
  review: VisionDesignReview | null
  attempted: boolean
  durationMs: number
  endpoint?: string
  error?: string
  candidateTag: string
}

/**
 * Review plan image + JSON with a vision model.
 */
export async function reviewPlanWithVision(
  plan: HomePlan,
  intent: DesignIntent,
  report: QualityReport,
  options?: { signal?: AbortSignal },
): Promise<VisionReviewResult> {
  if (!isVisionReviewConfigured()) {
    return { review: null, attempted: false, durationMs: 0 }
  }

  const started = Date.now()
  const planJson = exportPlanReviewJson(plan, intent, report)
  let imageUri: string
  try {
    imageUri = await planTopDownDataUri(plan, intent)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    console.error('[design-home] plan rasterization failed:', msg)
    return {
      review: null,
      attempted: true,
      durationMs: Date.now() - started,
      error: `plan rasterization failed: ${msg}`,
    }
  }

  const prompt = [
    'You are a senior residential architect reviewing a proposed floor plan.',
    'Image: top-down plan (N/street at top, backyard/garden at bottom). Red dots = doors.',
    '',
    INTERIOR_RULES,
    '',
    'PLAN_JSON:',
    JSON.stringify(planJson, null, 2),
    '',
    'Respond with ONE JSON object only (no markdown):',
    '{',
    '  "passed": boolean,',
    '  "score": number 0..1,',
    '  "issues": string[],',
    '  "corrections": {',
    '    "replan"?: boolean,',
    '    "addRooms"?: [{"type":string,"name"?:string}],',
    '    "enableGarden"?: boolean, "enablePool"?: boolean, "enableGarage"?: boolean,',
    '    "shape"?: "auto"|"rect"|"l",',
    '    "publicRoomOrder"?: string[],',
    '    "notes"?: string',
    '  }',
    '}',
    'Set passed:true only if the plan satisfies user intent AND interior-design rules.',
    'If fixes need a new layout, set corrections.replan:true and publicRoomOrder when public rooms are wrong.',
  ].join('\n')

  try {
    const result = await callVisionLlm(prompt, [imageUri], {
      systemPrompt:
        'You review floor plans for a 3D home editor. Output strict JSON only. Do not output markdown.',
      signal: options?.signal,
    })
    const review = parseVisionReview(result.text)
    return {
      review,
      attempted: true,
      durationMs: Date.now() - started,
      endpoint: result.endpoint,
      error: review ? undefined : 'Vision model returned unparseable JSON.',
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    console.error('[design-home] vision review failed:', msg)
    return {
      review: null,
      attempted: true,
      durationMs: Date.now() - started,
      error: msg,
    }
  }
}

function reorderRequests(requests: RoomRequest[], publicOrder: string[]): RoomRequest[] {
  const orderIndex = new Map(publicOrder.map((t, i) => [roleFor(t), i]))
  const frontRoles = new Set(['living', 'kitchen', 'dining', 'garage', 'laundry', 'entry', 'storage'])
  const front: RoomRequest[] = []
  const back: RoomRequest[] = []
  for (const r of requests) {
    const role = roleFor(r.type)
    if (frontRoles.has(role)) front.push(r)
    else back.push(r)
  }
  front.sort((a, b) => {
    const ia = orderIndex.get(roleFor(a.type)) ?? 99
    const ib = orderIndex.get(roleFor(b.type)) ?? 99
    return ia - ib
  })
  return [...front, ...back]
}

export function applyVisionCorrections(
  requests: RoomRequest[],
  planOptions: PlanOptions,
  intent: DesignIntent,
  review: VisionDesignReview,
): { requests: RoomRequest[]; options: PlanOptions; applied: string[] } {
  const applied: string[] = []
  let nextRequests = [...requests]
  let nextOptions: PlanOptions = { ...planOptions }
  const mergedIntent = { ...intent }
  const c = review.corrections
  if (!c) return { requests: nextRequests, options: nextOptions, applied }

  if (c.enableGarage) mergedIntent.garage = true
  if (c.enableGarden) {
    mergedIntent.garden = true
    mergedIntent.backyard = true
    nextOptions.garden = true
    nextOptions.backyard = true
  }
  if (c.enablePool) {
    mergedIntent.pool = true
    nextOptions.pool = true
    nextOptions.garden = true
    nextOptions.backyard = true
  }
  if (c.shape) {
    nextOptions.shape = c.shape
    applied.push(`shape_${c.shape}`)
  }
  if (c.addRooms?.length) {
    for (const r of c.addRooms) nextRequests.push({ type: r.type, name: r.name })
    applied.push('vision_add_rooms')
  }
  if (c.publicRoomOrder?.length) {
    nextOptions.publicRoomOrder = c.publicRoomOrder
    nextRequests = reorderRequests(nextRequests, c.publicRoomOrder)
    applied.push('vision_public_order')
  }

  nextRequests = buildRoomListFromIntent(nextRequests, mergedIntent)
  return { requests: nextRequests, options: nextOptions, applied }
}

const MAX_VISION_ROUNDS = 2
const MAX_CANDIDATE_ROUNDS = 2

interface PlanResult {
  plan: HomePlan
  report: QualityReport
  repairs: string[]
  source: 'llm' | 'deterministic'
  candidateTag?: string
}

function hasErrors(report: QualityReport): boolean {
  return report.issues.some((i) => i.severity === 'error')
}

/**
 * Produce the best available plan: try the LLM-authored layout first (richer,
 * varied, architect-style), then validate. Fall back to the deterministic
 * planner whenever the LLM output is missing, invalid, or fails hard checks.
 */
async function planBest(
  requests: RoomRequest[],
  intent: DesignIntent,
  options: PlanOptions,
  ctx?: { signal?: AbortSignal; feedback?: string[]; mode?: LayoutMode; seedOffset?: number },
): Promise<PlanResult> {
  if (isLlmLayoutEnabled()) {
    try {
      const llm = await generateLayoutWithLlm(requests, intent, {
        garden: options.garden ?? intent.garden ?? intent.backyard,
        pool: options.pool ?? intent.pool,
        layoutSeed: (options.layoutSeed ?? 0) + (ctx?.seedOffset ?? 0),
        feedback: ctx?.feedback,
        signal: ctx?.signal,
        mode: ctx?.mode,
      })
      if (llm) {
        const report = validateHomePlan(llm.plan, intent, options)
        if (!hasErrors(report)) {
          return { plan: llm.plan, report, repairs: llm.issues, source: 'llm', candidateTag: llm.mode }
        }
        console.error(
          '[design-home] llm layout rejected by validator:',
          report.issues.filter((i) => i.severity === 'error').map((i) => i.code).join(','),
        )
      }
    } catch (error) {
      console.error('[design-home] llm layout error:', error instanceof Error ? error.message : error)
    }
  }
  const det = planHomeWithQuality(requests, intent, options)
  return { ...det, source: 'deterministic', candidateTag: 'deterministic' }
}

async function generateLlmCandidates(
  requests: RoomRequest[],
  intent: DesignIntent,
  options: PlanOptions,
  ctx?: { signal?: AbortSignal; feedback?: string[] },
): Promise<PlanResult[]> {
  if (!isLlmLayoutEnabled()) return []
  const specs: Array<{ mode: LayoutMode; seedOffset: number; tag: string }> = [
    { mode: 'freeform', seedOffset: 0, tag: 'freeform:1' },
    { mode: 'freeform', seedOffset: 101, tag: 'freeform:2' },
    { mode: 'grid', seedOffset: 202, tag: 'grid:1' },
  ]
  const out: PlanResult[] = []
  for (const spec of specs) {
    if (ctx?.signal?.aborted) break
    try {
      const llm = await generateLayoutWithLlm(requests, intent, {
        garden: options.garden ?? intent.garden ?? intent.backyard,
        pool: options.pool ?? intent.pool,
        layoutSeed: (options.layoutSeed ?? 0) + spec.seedOffset,
        feedback: ctx?.feedback,
        signal: ctx?.signal,
        mode: spec.mode,
      })
      if (!llm) continue
      const report = validateHomePlan(llm.plan, intent, options)
      if (hasErrors(report)) {
        console.error(
          `[design-home] candidate ${spec.tag} rejected by validator:`,
          report.issues.filter((i) => i.severity === 'error').map((i) => i.code).join(','),
        )
        continue
      }
      out.push({ plan: llm.plan, report, repairs: llm.issues, source: 'llm', candidateTag: spec.tag })
    } catch (error) {
      console.error(`[design-home] candidate ${spec.tag} failed:`, error instanceof Error ? error.message : error)
    }
  }
  return out
}

function reviewScore(review: VisionDesignReview | null, report: QualityReport, plan: HomePlan): number {
  const base = review?.score ?? (review?.passed ? 0.75 : 0.35)
  const issuePenalty = (review?.issues.length ?? 0) * 0.04 + report.issues.length * 0.03
  const shapeBonus = plan.shape === 'l' ? 0.08 : 0
  return Math.max(0, Math.min(1, base + shapeBonus - issuePenalty))
}

async function pickCandidateWithVision(
  candidates: PlanResult[],
  intent: DesignIntent,
  ctx?: { signal?: AbortSignal },
): Promise<{ best: CandidateReviewResult | null; attempted: boolean; durationMs: number; endpoint?: string; error?: string }> {
  let attempted = false
  let durationMs = 0
  let endpoint: string | undefined
  let error: string | undefined
  const reviewed: CandidateReviewResult[] = []
  for (const candidate of candidates) {
    const result = await reviewPlanWithVision(candidate.plan, intent, candidate.report, { signal: ctx?.signal })
    attempted = attempted || result.attempted
    durationMs += result.durationMs
    if (result.endpoint) endpoint = result.endpoint
    if (result.error) error = result.error
    reviewed.push({
      ...candidate,
      review: result.review,
      attempted: result.attempted,
      durationMs: result.durationMs,
      endpoint: result.endpoint,
      error: result.error,
      candidateTag: candidate.candidateTag ?? candidate.source,
    })
  }
  reviewed.sort((a, b) => {
    const passDelta = Number(Boolean(b.review?.passed)) - Number(Boolean(a.review?.passed))
    if (passDelta !== 0) return passDelta
    return reviewScore(b.review, b.report, b.plan) - reviewScore(a.review, a.report, a.plan)
  })
  return { best: reviewed[0] ?? null, attempted, durationMs, endpoint, error }
}

/**
 * LLM layout (with deterministic fallback) + optional vision review/reshape loop
 * before building the scene.
 */
export async function planHomeWithVisionReview(
  requests: RoomRequest[],
  intent: DesignIntent,
  options: PlanOptions = {},
  ctx?: { signal?: AbortSignal },
): Promise<{
  plan: HomePlan
  report: QualityReport
  repairs: string[]
  visionApplied: string[]
  visionPassed: boolean | null
  visionReviewAttempted: boolean
  visionReviewMs: number
  visionReviewError?: string
  visionEndpoint?: string
  layoutSource: 'llm' | 'deterministic'
  visionScore?: number
  visionIterations: number
}> {
  let { plan, report, repairs, source: layoutSource } = await planBest(requests, intent, options, { signal: ctx?.signal })
  const visionApplied: string[] = []
  let visionPassed: boolean | null = null
  let visionReviewAttempted = false
  let visionReviewMs = 0
  let visionReviewError: string | undefined
  let visionEndpoint: string | undefined
  let visionScore: number | undefined
  let visionIterations = 0

  if (!isVisionReviewConfigured()) {
    if (isDesignReviewEnabled()) {
      const suggestion = await reviewDesignPlan(summarizePlanForReview(plan, report), report, intent, {
        signal: ctx?.signal,
      })
      if (suggestion) {
        const applied = applyReviewSuggestion(requests, options, intent, suggestion)
        if (applied.applied.length > 0) {
          visionApplied.push(...applied.applied)
          const replanned = planHomeWithQuality(applied.requests, intent, applied.options)
          plan = replanned.plan
          report = replanned.report
          repairs = [...repairs, ...replanned.repairs]
        }
      }
    }
    return {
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
    }
  }

  let feedback: string[] = []
  let acceptedByCandidateLoop = false
  for (let round = 0; round < MAX_CANDIDATE_ROUNDS && !acceptedByCandidateLoop; round++) {
    visionIterations++
    const candidates = await generateLlmCandidates(requests, intent, options, { signal: ctx?.signal, feedback })
    const pool = candidates.length > 0 ? candidates : [{ plan, report, repairs, source: layoutSource, candidateTag: layoutSource }]
    const picked = await pickCandidateWithVision(pool, intent, { signal: ctx?.signal })
    visionReviewAttempted = visionReviewAttempted || picked.attempted
    visionReviewMs += picked.durationMs
    if (picked.endpoint) visionEndpoint = picked.endpoint
    if (picked.error) visionReviewError = picked.error

    if (!picked.best?.review) {
      visionPassed = false
      visionApplied.push('vision_failed')
      break
    }

    plan = picked.best.plan
    report = picked.best.report
    repairs = [...repairs, ...picked.best.repairs]
    layoutSource = picked.best.source
    visionPassed = picked.best.review.passed
    visionScore = reviewScore(picked.best.review, picked.best.report, picked.best.plan)
    visionReviewError = undefined
    visionApplied.push(`candidate_${picked.best.candidateTag}`)

    if (picked.best.review.passed && !picked.best.review.corrections?.replan) {
      acceptedByCandidateLoop = true
      break
    }

    const applied = applyVisionCorrections(requests, options, intent, picked.best.review)
    requests = applied.requests
    options = applied.options
    visionApplied.push(...applied.applied)
    feedback = [
      ...picked.best.review.issues,
      ...(picked.best.review.corrections?.notes ? [picked.best.review.corrections.notes] : []),
    ]
  }

  if (acceptedByCandidateLoop) {
    return {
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
    }
  }

  for (let round = 0; round < MAX_VISION_ROUNDS; round++) {
    visionIterations++
    const result = await reviewPlanWithVision(plan, intent, report, { signal: ctx?.signal })
    visionReviewAttempted = visionReviewAttempted || result.attempted
    visionReviewMs += result.durationMs
    if (result.endpoint) visionEndpoint = result.endpoint
    if (result.error) visionReviewError = result.error

    const review = result.review
    if (!review) {
      visionPassed = false
      visionApplied.push('vision_failed')
      break
    }

    visionPassed = review.passed
    visionScore = review.score
    visionReviewError = undefined

    if (review.passed && !review.corrections?.replan) {
      const hasFixes =
        review.corrections &&
        (review.corrections.addRooms?.length ||
          review.corrections.enableGarden ||
          review.corrections.enablePool ||
          review.corrections.enableGarage ||
          review.corrections.shape ||
          review.corrections.publicRoomOrder?.length)
      if (!hasFixes) break
    }

    const applied = applyVisionCorrections(requests, options, intent, review)
    if (applied.applied.length === 0 && review.passed) break

    visionApplied.push(...applied.applied)
    if (review.issues.length > 0) visionApplied.push(`vision_issues:${review.issues.length}`)

    requests = applied.requests
    options = applied.options

    // When the current layout was authored by the LLM, have it REDESIGN the plan
    // using the reviewer's critique (true reshaping). Otherwise nudge the
    // deterministic planner with the coarse corrections.
    if (layoutSource === 'llm' && isLlmLayoutEnabled()) {
      const feedback = [
        ...review.issues,
        ...(review.corrections?.notes ? [review.corrections.notes] : []),
      ]
      const reshaped = await planBest(requests, intent, options, { signal: ctx?.signal, feedback })
      plan = reshaped.plan
      report = reshaped.report
      repairs = [...repairs, ...reshaped.repairs, ...applied.applied]
      layoutSource = reshaped.source
    } else {
      const replanned = planHomeWithQuality(applied.requests, intent, applied.options)
      plan = replanned.plan
      report = replanned.report
      repairs = [...repairs, ...replanned.repairs, ...applied.applied]
    }

    if (review.passed) break
  }

  if (visionReviewAttempted && visionPassed !== true) {
    visionPassed = false
  }

  return {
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
  }
}
