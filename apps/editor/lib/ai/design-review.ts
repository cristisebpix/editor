/**
 * Optional second-opinion review for whole-home designs via FAL any-llm.
 * Returns strict JSON suggestions; deterministic validator remains authoritative.
 */
import { callLlm, type LlmMessage } from './llm'
import type { DesignIntent } from './design-intent'
import { buildRoomListFromIntent } from './design-intent'
import type { QualityReport } from './design-quality'
import type { PlanOptions } from './design-quality'
import type { RoomRequest } from './home-layout'

export interface ReviewSuggestion {
  addRooms?: Array<{ type: string; name?: string }>
  enableGarden?: boolean
  enablePool?: boolean
  enableGarage?: boolean
  notes?: string
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim()
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenceMatch ? fenceMatch[1]! : trimmed
  const start = candidate.indexOf('{')
  if (start === -1) return null
  try {
    return JSON.parse(candidate.slice(start)) as Record<string, unknown>
  } catch {
    return null
  }
}

function reviewModel(): string | null {
  const model = process.env.PASCAL_AI_REVIEW_MODEL?.trim()
  return model && model.length > 0 ? model : null
}

export function isDesignReviewEnabled(): boolean {
  return Boolean(reviewModel()) && Boolean(process.env.FAL_KEY?.trim() || process.env.FAL_API_KEY?.trim())
}

/**
 * Ask the review model for correction hints. Never throws; returns null on failure.
 */
export async function reviewDesignPlan(
  summary: string,
  report: QualityReport,
  intent: DesignIntent,
  options?: { signal?: AbortSignal },
): Promise<ReviewSuggestion | null> {
  const model = reviewModel()
  if (!model) return null

  const messages: LlmMessage[] = [
    {
      role: 'system',
      content: [
        'You review residential floor-plan summaries for a 3D home editor.',
        'Respond with ONE JSON object only (no markdown):',
        '{ "addRooms"?: [{"type":string,"name"?:string}], "enableGarden"?: boolean, "enablePool"?: boolean, "enableGarage"?: boolean, "notes"?: string }',
        'Only suggest fixes supported by the validator: missing bedrooms/bathrooms/garage/garden/pool, detached garden, poor public adjacency.',
        'Do not invent coordinates or wall edits.',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `User intent: bedrooms=${intent.minBedrooms}, bathrooms=${intent.bathrooms}, garage=${intent.garage}, garden=${intent.garden}, pool=${intent.pool}`,
        summary,
        report.ok ? 'Validator: passed.' : `Validator issues:\n${report.issues.map((i) => `- ${i.code}: ${i.message}`).join('\n')}`,
      ].join('\n\n'),
    },
  ]

  try {
    const result = await callLlm(messages, { signal: options?.signal, model })
    const parsed = extractJsonObject(result.text)
    if (!parsed) return null
    return {
      addRooms: Array.isArray(parsed.addRooms)
        ? (parsed.addRooms as Array<{ type?: string; name?: string }>)
            .filter((r) => r && typeof r.type === 'string')
            .map((r) => ({ type: r.type!, name: r.name }))
        : undefined,
      enableGarden: typeof parsed.enableGarden === 'boolean' ? parsed.enableGarden : undefined,
      enablePool: typeof parsed.enablePool === 'boolean' ? parsed.enablePool : undefined,
      enableGarage: typeof parsed.enableGarage === 'boolean' ? parsed.enableGarage : undefined,
      notes: typeof parsed.notes === 'string' ? parsed.notes : undefined,
    }
  } catch {
    return null
  }
}

export function applyReviewSuggestion(
  requests: RoomRequest[],
  options: PlanOptions,
  intent: DesignIntent,
  suggestion: ReviewSuggestion,
): { requests: RoomRequest[]; options: PlanOptions; applied: string[] } {
  const applied: string[] = []
  let nextRequests = [...requests]
  let nextOptions = { ...options }
  const mergedIntent = { ...intent }

  if (suggestion.enableGarage) mergedIntent.garage = true
  if (suggestion.enableGarden) {
    mergedIntent.garden = true
    mergedIntent.backyard = true
    nextOptions.garden = true
    nextOptions.backyard = true
    applied.push('review_garden')
  }
  if (suggestion.enablePool) {
    mergedIntent.pool = true
    nextOptions.pool = true
    nextOptions.garden = true
    applied.push('review_pool')
  }
  if (suggestion.addRooms?.length) {
    for (const r of suggestion.addRooms) nextRequests.push({ type: r.type, name: r.name })
    applied.push('review_rooms')
  }
  nextRequests = buildRoomListFromIntent(nextRequests, mergedIntent)

  return { requests: nextRequests, options: nextOptions, applied }
}
