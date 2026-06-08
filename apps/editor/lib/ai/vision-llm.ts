/**
 * Vision LLM client (FAL any-llm/vision and OpenRouter vision fallbacks).
 */
import { callLlm } from './llm'

// openrouter/router/vision handles Gemini + PNG data URIs most reliably; the
// any-llm/vision route is kept as a secondary fallback.
const VISION_ENDPOINTS = [
  'https://fal.run/openrouter/router/vision',
  'https://fal.run/fal-ai/any-llm/vision',
] as const

const DEFAULT_VISION_MODEL = 'google/gemini-2.5-flash'

function resolveApiKey(): string | undefined {
  const key = process.env.FAL_KEY?.trim() || process.env.FAL_API_KEY?.trim()
  return key && key.length > 0 ? key : undefined
}

function resolveVisionEndpoint(): string {
  return process.env.FAL_VISION_ENDPOINT?.trim() || VISION_ENDPOINTS[0]
}

export function resolveVisionModel(): string {
  return (
    process.env.PASCAL_AI_VISION_MODEL?.trim() ||
    process.env.PASCAL_AI_REVIEW_MODEL?.trim() ||
    DEFAULT_VISION_MODEL
  )
}

export function isVisionReviewConfigured(): boolean {
  if (process.env.PASCAL_AI_VISION_REVIEW === 'false') return false
  return Boolean(resolveApiKey())
}

function extractText(payload: unknown): string {
  if (typeof payload === 'string') return payload
  if (!payload || typeof payload !== 'object') return ''
  const obj = payload as Record<string, unknown>
  if (typeof obj.output === 'string') return obj.output
  if (typeof obj.text === 'string') return obj.text
  if (typeof obj.response === 'string') return obj.response
  const choices = obj.choices as Array<{ message?: { content?: string } }> | undefined
  if (Array.isArray(choices) && choices[0]?.message?.content) {
    return choices[0].message.content
  }
  return ''
}

export interface VisionLlmResult {
  text: string
  raw: unknown
  endpoint: string
}

async function callVisionEndpoint(
  endpoint: string,
  prompt: string,
  imageUrls: string[],
  options: { systemPrompt?: string; signal?: AbortSignal; model?: string },
): Promise<VisionLlmResult> {
  const key = resolveApiKey()
  if (!key) throw new Error('FAL_KEY is not set.')

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Key ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: options.model?.trim() || resolveVisionModel(),
      prompt,
      system_prompt: options.systemPrompt ?? '',
      image_urls: imageUrls,
      temperature: 0.2,
    }),
    signal: options.signal,
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`${endpoint} failed (${response.status}): ${detail.slice(0, 400)}`)
  }

  const raw = (await response.json()) as unknown
  const text = extractText(raw)
  if (!text) {
    throw new Error(`${endpoint} returned empty output`)
  }
  return { text, raw, endpoint }
}

/**
 * Analyze floor-plan image(s). Tries FAL vision endpoints in order, then JSON-only LLM fallback.
 */
export async function callVisionLlm(
  prompt: string,
  imageUrls: string[],
  options: { systemPrompt?: string; signal?: AbortSignal; model?: string } = {},
): Promise<VisionLlmResult> {
  if (imageUrls.length === 0) {
    throw new Error('Vision review requires at least one image.')
  }

  const endpoints = [
    resolveVisionEndpoint(),
    ...VISION_ENDPOINTS.filter((e) => e !== resolveVisionEndpoint()),
  ]
  const errors: string[] = []

  for (const endpoint of endpoints) {
    try {
      return await callVisionEndpoint(endpoint, prompt, imageUrls, options)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      errors.push(msg)
      console.error('[design-home] vision endpoint failed:', endpoint, msg)
    }
  }

  // Last resort: text-only review (no image) — still enforces JSON review, adds latency.
  try {
    const text = await callLlm(
      [
        {
          role: 'system',
          content:
            (options.systemPrompt ?? '') +
            '\nYou cannot see the image; use PLAN_JSON in the user message only. Output strict JSON.',
        },
        { role: 'user', content: prompt },
      ],
      { signal: options.signal, model: options.model },
    )
    return { text: text.text, raw: text.raw, endpoint: 'text-fallback:any-llm' }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    errors.push(`text-fallback: ${msg}`)
  }

  throw new Error(`All vision review attempts failed:\n${errors.join('\n')}`)
}
