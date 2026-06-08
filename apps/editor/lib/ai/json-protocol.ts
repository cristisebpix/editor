/**
 * Shared JSON extraction for agent + layout LLM steps, with optional retry hints.
 */

export function extractJsonObject(text: string): Record<string, unknown> | null {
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
        const slice = candidate.slice(start, i + 1)
        try {
          return JSON.parse(slice) as Record<string, unknown>
        } catch {
          return null
        }
      }
    }
  }
  return null
}

export const AGENT_JSON_RETRY_HINT =
  'Your last reply was not valid JSON. Respond with ONLY one JSON object — no markdown fences, no prose. Use {"thought":"...","action":{"tool":"...","args":{...}}} or {"thought":"...","final":"..."}.'

export interface ParsedAgentStep {
  thought: string
  final: string | null
  action: { tool: string; args: Record<string, unknown> } | null
}

export function parseAgentStep(text: string): ParsedAgentStep | null {
  const parsed = extractJsonObject(text)
  if (!parsed) return null

  const thought = typeof parsed.thought === 'string' ? parsed.thought.trim() : ''
  const final = typeof parsed.final === 'string' ? parsed.final.trim() : null

  const raw = parsed.action as { tool?: string; args?: Record<string, unknown> } | undefined
  const action =
    raw && typeof raw.tool === 'string'
      ? { tool: raw.tool, args: (raw.args ?? {}) as Record<string, unknown> }
      : null

  if (final) return { thought, final, action: null }
  if (action) return { thought, final: null, action }
  return null
}
