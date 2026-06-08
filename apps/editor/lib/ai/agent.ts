/**
 * The AI Chat agent loop.
 *
 * Drives the LLM through a strict JSON protocol (because the FAL `any-llm`
 * endpoint is text-in/text-out): each step the model returns either a tool
 * action or a final answer. The loop executes tools against the live scene and
 * feeds observations back until the model finishes or the step budget runs out.
 */
import { callLlm, type LlmMessage } from './llm'
import { catalogSummaryForPrompt, listCategories } from './catalog'
import { createChatSession, SceneNotFoundError } from './scene-session'
import { executeTool, toolCatalogForPrompt } from './scene-tools'

function latestUserMessage(messages: ChatTurnInput['messages']): string {
  return [...messages].reverse().find((m) => m.role === 'user')?.content ?? ''
}

function isWholeHomeRequest(text: string): boolean {
  const t = text.toLowerCase()
  const wantsBuild = /\b(build|generate|create|design|make|add)\b/.test(t)
  const home = /\b(house|home|apartment|flat|floor\s*plan|layout)\b/.test(t)
  const rooms = /\b\d+\s*(?:bed(?:room)?s?|br)\b/.test(t) || /\b(kitchen|living|dining|bathroom|garage|backyard|garden)\b/.test(t)
  return wantsBuild && (home || rooms) && (home || /\b\d+\s*(?:bed(?:room)?s?|br)\b/.test(t))
}

function simpleRoomAddition(text: string): Record<string, unknown> | null {
  const t = text.toLowerCase()
  if (!/\b(add|create|make|build)\b/.test(t)) return null
  if (/\b(house|home|apartment|flat|floor\s*plan|layout)\b/.test(t)) return null
  if (/\b\d+\s*(?:bed(?:room)?s?|br)\b/.test(t)) return null

  if (/\bgarage|carport\b/.test(t)) {
    return { name: 'Garage', width: 6, depth: 5.6, color: '#94a3b8' }
  }
  if (/\bbed(?:room)?\b/.test(t)) {
    return { name: 'Bedroom', width: 4, depth: 3.8, color: '#93c5fd' }
  }
  if (/\bbath(?:room)?\b|\btoilet\b|\bwc\b|\bpowder\b/.test(t)) {
    return { name: 'Bathroom', width: 2.6, depth: 2.4, color: '#67e8f9' }
  }
  if (/\bkitchen\b/.test(t)) {
    return { name: 'Kitchen', width: 4, depth: 3.6, color: '#fbbf24' }
  }
  if (/\boffice|study\b/.test(t)) {
    return { name: 'Office', width: 3.6, depth: 3.4, color: '#c4b5fd' }
  }
  return null
}

export type AgentEvent =
  | { type: 'thinking'; text: string }
  | { type: 'tool'; name: string; args: Record<string, unknown>; ok: boolean; summary: string }
  | { type: 'final'; text: string }
  | { type: 'error'; message: string }

export interface ChatTurnInput {
  sceneId: string
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  signal?: AbortSignal
}

function maxSteps(): number {
  const n = Number(process.env.PASCAL_AI_MAX_STEPS)
  return Number.isFinite(n) && n > 0 ? n : 12
}

function buildSystemPrompt(): string {
  return [
    'You are the AI design assistant for 3dhome, a 3D home/architecture editor.',
    'You build and edit the 3D scene on the user\'s behalf by calling tools. The user speaks in plain language; you translate that into concrete tool calls.',
    '',
    'AXES & UNITS: All dimensions are in meters. X and Z are the floor-plan axes; Y is vertical (up). The floor is Y=0. A polygon point is [x, z].',
    '',
    'TOOLS (call exactly one per step):',
    toolCatalogForPrompt(),
    '',
    `CATALOG ITEM IDS BY CATEGORY (use with place_item; categories: ${listCategories().join(', ')}):`,
    catalogSummaryForPrompt(),
    '',
    'RESPONSE PROTOCOL — every reply MUST be a single JSON object, nothing else:',
    'To call a tool:',
    '  {"thought": "<short reasoning>", "action": {"tool": "<tool_name>", "args": { ... }}}',
    'When the task is complete (or no tool is needed):',
    '  {"thought": "<short reasoning>", "final": "<friendly message summarizing what you did>"}',
    'Do not wrap the JSON in markdown fences. Do not output any text outside the JSON object.',
    '',
    'BEHAVIOR:',
    '- Always start by calling get_scene to understand the current layout before making changes.',
    '- If the request is vague or complex, simplify it yourself: pick reasonable defaults (room sizes ~3-5m, sensible positions) and proceed without asking the user questions. Prefer acting over asking.',
    '- WHOLE-HOME REQUESTS: Call design_home ONCE with the full rooms list (garden/backyard/pool/garage flags as needed). design_home asks an architect LLM for multiple layout candidates (free-form L/U/T/notched shapes first, extended-grid fallback), validates them, rasterizes floor-plan PNGs, and runs Gemini vision scoring/review (check layoutSource, visionReviewAttempted, visionPassed, visionScore, visionIterations, visionReviewError). Only say "vision review passed" when visionPassed is true. If visionReviewError is set or visionPassed is false, say the home was built from the best validated layout but vision review did not pass. Do NOT add duplicate living/kitchen/dining types — one of each. REQUIRED for multi-room requests.',
    '- Do NOT use create_area for pool/backyard/garden when design_home can handle them (pool:true, garden/backyard:true). create_area is only for edits to non-design_home plans.',
    '- design_home REPLACES the whole home: it automatically CLEARS the level before building, so it can never overlap an existing layout (you do NOT need to delete old rooms first). Because it replaces, you MUST always pass the COMPLETE room list you want to end up with.',
    '- SIMPLE SINGLE-ROOM ADDITIONS to an existing plan (e.g. "add a garage", "add a bathroom", "add an office"): FIRST call get_scene, THEN use create_room with sensible dimensions. Do NOT call design_home for these simple additions, because design_home is a whole-home replanner/replacer.',
    '- MAJOR ADD / REMOVE / CHANGE requests on an existing AI-built home (e.g. "add a garage and another bedroom", "remove the office", "make it 4 bedrooms"): FIRST call get_scene to read the current rooms, THEN call design_home with the FULL new room list = every existing room PLUS the additions, MINUS any removals. Re-running design_home this way rebuilds one cohesive, connected home. NEVER call design_home with only the new rooms — that wipes everything else.',
    '- design_home picks a footprint shape automatically (shape:"auto") — usually an L-shape for variety, a rectangle when the wings are balanced. Pass shape:"l" only if the user explicitly asks for an L-shaped home, or shape:"rect" if they ask for a simple rectangular/box layout. List rooms in a natural order: public rooms first (living, kitchen, dining), then private rooms (bedrooms, bathrooms, office), then garage/laundry.',
    '- Use create_room / create_area / furnish_room only for edits to a hand-built (non-design_home) plan, or to (re-)furnish a single existing room. For adding rooms to a generated home, re-run design_home as described above.',
    '- For furnishing, prefer furnish_room / design_home; use place_item for specific single items.',
    '- MATERIALS & PAINT: Use the paint tool to apply a material (wood, brick, concrete, white, glass, metal, plaster, tile, marble) or a paint color (any color name like "yellow" or hex) to walls, floor, ceiling, or roof. For walls, side="interior" paints the inside faces (the rooms), side="exterior" paints the outside facade, side="both" paints all. This IS supported — never refuse a request to change wall/floor/roof materials or colors. e.g. "wood on the inside walls" → paint {target:"walls", side:"interior", material:"wood"}; "paint the outside yellow" → paint {target:"walls", side:"exterior", color:"yellow"}.',
    '- Use search_catalog to confirm an assetId exists before calling place_item.',
    '- For outdoor features use create_area (NOT create_room — gardens must not have solid walls). Enclose gardens/yards with fence=true. Use create_room only for indoor, enclosed rooms.',
    '- Never invent node ids; get real ids from get_scene or from a tool you just called.',
    '',
    'SPATIAL RULES (placement must be accurate and functional):',
    '- NEVER place a new room or area on top of an existing one. Check get_scene first. To add space, either omit coordinates (it auto-places in free space), call find_space to get a free location, or compute coordinates adjacent to existing rooms using their polygons/occupiedBounds.',
    '- Rooms should sit next to each other (sharing edges is fine) but never overlap.',
    '- furnish_room automatically keeps doors and windows clear, so add doors/windows BEFORE furnishing when possible so furniture is arranged around them.',
    '',
    'CRITICAL — finishing rules:',
    '- A "final" message means the work is ALREADY DONE. NEVER announce future intentions in a final (do not say "I will now…", "next I will…"). If more work remains, return an ACTION instead, not a final.',
    '- NEVER give up because one exact asset is missing. Substitute the closest available item (e.g. no "pool" asset → approximate with create_area using a blue color; no "flower" → use plants/bushes/cactus). Build the best version possible with what exists, then explain any substitutions in the final message.',
    '- Only stop and return a final once every part of the request has been carried out with real tool calls.',
  ].join('\n')
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim()
  // Strip ```json fences if the model added them.
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenceMatch ? fenceMatch[1]! : trimmed
  // Find the first balanced {...} block.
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

function summarizeResult(ok: boolean, data?: Record<string, unknown>, error?: string): string {
  if (!ok) return `error: ${error ?? 'unknown error'}`
  if (!data) return 'ok'
  // Keep this generous: get_scene must fit all node ids (walls, rooms) so the
  // model can reference real ids instead of guessing.
  return JSON.stringify(data).slice(0, 6000)
}

export async function runChatTurn(
  input: ChatTurnInput,
  onEvent: (event: AgentEvent) => void,
): Promise<void> {
  let session
  try {
    session = await createChatSession(input.sceneId)
  } catch (error) {
    if (error instanceof SceneNotFoundError) {
      onEvent({
        type: 'error',
        message:
          'No active scene to edit. Start an AI session from the Chat panel so changes have somewhere to go.',
      })
      return
    }
    onEvent({
      type: 'error',
      message: error instanceof Error ? error.message : 'Failed to open the scene.',
    })
    return
  }

  const system = buildSystemPrompt()
  // Visible conversation history becomes the base transcript.
  const transcript: LlmMessage[] = [
    { role: 'system', content: system },
    ...input.messages.map((m) => ({ role: m.role, content: m.content }) as LlmMessage),
  ]

  let mutatedAny = false
  let publishPending = false
  const limit = maxSteps()
  const latestUserText = latestUserMessage(input.messages)
  const roomAddition = simpleRoomAddition(latestUserText)
  const mustDesignHome = !roomAddition && isWholeHomeRequest(latestUserText)

  const flushPublish = async () => {
    if (!publishPending) return
    publishPending = false
    await session.publishLive('ai_chat').catch(() => {})
  }

  const forceDesignHome = async (): Promise<boolean> => {
    onEvent({ type: 'thinking', text: 'Building the complete home plan now.' })
    const args = { rooms: [] as Array<{ type: string }>, furnish: true, shape: 'auto' }
    const result = await executeTool('design_home', args, session, {
      messages: input.messages,
      signal: input.signal,
    })
    const summary = summarizeResult(result.ok, result.data, result.error)
    onEvent({ type: 'tool', name: 'design_home', args, ok: result.ok, summary })
    if (result.mutated) {
      mutatedAny = true
      publishPending = true
      await flushPublish()
    }
    if (!result.ok) {
      onEvent({ type: 'error', message: result.error ?? 'design_home failed.' })
      return false
    }
    return Boolean(result.mutated)
  }

  for (let step = 0; step < limit; step++) {
    if (input.signal?.aborted) {
      if (mutatedAny) await flushPublish()
      return
    }

    let llm
    try {
      llm = await callLlm(transcript, { signal: input.signal })
    } catch (error) {
      onEvent({
        type: 'error',
        message: error instanceof Error ? error.message : 'The AI model request failed.',
      })
      if (mutatedAny) await flushPublish()
      return
    }

    const parsed = extractJsonObject(llm.text)
    if (!parsed) {
      if (mustDesignHome && !mutatedAny) {
        await forceDesignHome()
        onEvent({ type: 'final', text: 'Done.' })
        return
      }
      // Model produced prose instead of JSON — treat it as the final answer,
      // but never surface raw protocol JSON to the user.
      const looksLikeProtocol = /"(action|tool|thought)"\s*:/.test(llm.text)
      onEvent({
        type: 'final',
        text: looksLikeProtocol ? 'Done.' : llm.text.trim(),
      })
      if (mutatedAny) await flushPublish()
      return
    }

    const thought = typeof parsed.thought === 'string' ? parsed.thought.trim() : ''
    if (thought) onEvent({ type: 'thinking', text: thought })

    if (typeof parsed.final === 'string') {
      if (mustDesignHome && !mutatedAny) {
        await forceDesignHome()
      }
      onEvent({ type: 'final', text: parsed.final.trim() })
      if (mutatedAny) await flushPublish()
      return
    }

    const action = parsed.action as { tool?: string; args?: Record<string, unknown> } | undefined
    if (!action || typeof action.tool !== 'string') {
      if (mustDesignHome && !mutatedAny) {
        await forceDesignHome()
        onEvent({ type: 'final', text: 'Done.' })
        return
      }
      onEvent({ type: 'final', text: thought || llm.text.trim() })
      if (mutatedAny) await flushPublish()
      return
    }

    const args = (action.args ?? {}) as Record<string, unknown>
    if (
      mustDesignHome &&
      !mutatedAny &&
      action.tool !== 'get_scene' &&
      action.tool !== 'design_home'
    ) {
      await forceDesignHome()
      onEvent({ type: 'final', text: 'Done.' })
      if (publishPending) await flushPublish()
      return
    }

    const toolName = action.tool === 'design_home' && roomAddition ? 'create_room' : action.tool
    const toolArgs = action.tool === 'design_home' && roomAddition ? roomAddition : args
    if (action.tool === 'design_home' && roomAddition) {
      onEvent({
        type: 'thinking',
        text: 'This is a single-room addition, so I am adding just that room instead of replanning the whole home.',
      })
    }
    const result = await executeTool(toolName, toolArgs, session, {
      messages: input.messages,
      signal: input.signal,
    })
    const summary = summarizeResult(result.ok, result.data, result.error)
    onEvent({ type: 'tool', name: toolName, args: toolArgs, ok: result.ok, summary })

    if (result.mutated) {
      mutatedAny = true
      publishPending = true
      if (!result.deferPublish) {
        try {
          await flushPublish()
        } catch (error) {
          onEvent({
            type: 'tool',
            name: toolName,
            args: toolArgs,
            ok: false,
            summary: `live sync failed: ${error instanceof Error ? error.message : String(error)}`,
          })
        }
      }
    }

    // Record the model's action and the tool observation for the next step.
    transcript.push({ role: 'assistant', content: JSON.stringify(parsed) })
    transcript.push({
      role: 'user',
      content: `OBSERVATION from ${toolName}: ${summary}\nContinue. Respond with the next JSON action or a final answer.`,
    })
  }

  onEvent({
    type: 'final',
    text: 'I reached the maximum number of steps for this request. Let me know if you want me to continue.',
  })
  if (mutatedAny) await flushPublish()
}
