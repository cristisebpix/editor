/**
 * Provider-agnostic LLM client for the AI Chat agent.
 *
 * We call FAL.ai's `any-llm` endpoint, which proxies many providers (Gemini,
 * Claude, GPT, …) behind a single text-in / text-out API. Because `any-llm`
 * does not expose native function-calling, the agent drives tools through a
 * strict JSON protocol embedded in the prompt (see `agent.ts`).
 */

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface LlmResult {
  text: string
  reasoning?: string
  raw: unknown
}

const DEFAULT_ENDPOINT = 'https://fal.run/fal-ai/any-llm'
const DEFAULT_MODEL = 'google/gemini-2.5-flash'

function resolveApiKey(): string | undefined {
  const key = process.env.FAL_KEY?.trim() || process.env.FAL_API_KEY?.trim()
  return key && key.length > 0 ? key : undefined
}

export function isLlmConfigured(): boolean {
  return Boolean(resolveApiKey())
}

function resolveEndpoint(): string {
  return process.env.FAL_LLM_ENDPOINT?.trim() || DEFAULT_ENDPOINT
}

function resolveModel(): string {
  return process.env.PASCAL_AI_LLM_MODEL?.trim() || DEFAULT_MODEL
}

/**
 * Flatten a chat transcript into a single prompt + system_prompt pair, which is
 * the shape `fal-ai/any-llm` accepts. Conversation roles are made explicit so
 * the model can still follow multi-turn context.
 */
function buildPromptPayload(messages: LlmMessage[]): {
  system_prompt: string
  prompt: string
} {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n')

  const turns = messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      const label = m.role === 'user' ? 'User' : 'Assistant'
      return `${label}: ${m.content}`
    })
    .join('\n\n')

  return {
    system_prompt: system,
    prompt: `${turns}\n\nAssistant:`,
  }
}

function extractText(payload: unknown): string {
  if (typeof payload === 'string') return payload
  if (!payload || typeof payload !== 'object') return ''
  const obj = payload as Record<string, unknown>
  // fal any-llm returns { output: string, reasoning?: string }
  if (typeof obj.output === 'string') return obj.output
  if (typeof obj.text === 'string') return obj.text
  if (typeof obj.response === 'string') return obj.response
  // OpenAI-compatible fallback
  const choices = obj.choices as Array<{ message?: { content?: string } }> | undefined
  if (Array.isArray(choices) && choices[0]?.message?.content) {
    return choices[0].message.content
  }
  return ''
}

function extractReasoning(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined
  const obj = payload as Record<string, unknown>
  if (typeof obj.reasoning === 'string' && obj.reasoning.trim()) return obj.reasoning
  return undefined
}

export async function callLlm(
  messages: LlmMessage[],
  options: { signal?: AbortSignal; model?: string } = {},
): Promise<LlmResult> {
  const key = resolveApiKey()
  if (!key) {
    throw new Error('FAL_KEY is not set. Add it to apps/editor .env.local to enable AI chat.')
  }

  const { system_prompt, prompt } = buildPromptPayload(messages)

  const response = await fetch(resolveEndpoint(), {
    method: 'POST',
    headers: {
      Authorization: `Key ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: options.model?.trim() || resolveModel(),
      prompt,
      system_prompt,
    }),
    signal: options.signal,
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`LLM request failed (${response.status}): ${detail.slice(0, 500)}`)
  }

  const raw = (await response.json()) as unknown
  const text = extractText(raw)
  if (!text) {
    throw new Error(`LLM returned an empty response: ${JSON.stringify(raw).slice(0, 500)}`)
  }

  return { text, reasoning: extractReasoning(raw), raw }
}
