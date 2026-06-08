/**
 * Read and merge room lists from live scenes for incremental home revisions.
 */
import type { DesignIntent } from './design-intent'
import { buildRoomListFromIntent } from './design-intent'
import type { RoomRequest } from './home-layout'
import { roleFor } from './home-layout'
import type { SceneSession } from './scene-session'

const HALLWAY_ROLES = new Set(['hallway', 'corridor'])

export function readRoomsFromSession(session: SceneSession, levelId: string): RoomRequest[] {
  const out: RoomRequest[] = []
  for (const zone of session.nodesByType('zone')) {
    if ((zone.parentId as string) !== levelId) continue
    const meta = zone.metadata as { roomType?: string; aiTool?: string } | undefined
    const roomType = meta?.roomType?.trim()
    if (!roomType || HALLWAY_ROLES.has(roomType)) continue
    const name = typeof zone.name === 'string' ? zone.name : undefined
    out.push({ type: roomType, name })
  }
  return out
}

export function sceneHasDesignedHome(session: SceneSession, levelId: string): boolean {
  return session.nodesByType('zone').some((z) => {
    if ((z.parentId as string) !== levelId) return false
    const meta = z.metadata as { aiTool?: string; roomType?: string } | undefined
    return meta?.aiTool === 'design_home' || Boolean(meta?.roomType)
  })
}

/** User is editing an existing AI/home layout rather than starting from scratch. */
export function isHomeRevisionRequest(text: string): boolean {
  const t = text.toLowerCase()
  const hasHome = /\b(house|home|apartment|flat|layout|floor\s*plan)\b/.test(t)
  const revises =
    /\b(add|remove|delete|drop|extra|another|more|make it|change|convert|expand|extend|without)\b/.test(t)
  const counts =
    /\b\d+\s*(?:bed(?:room)?s?|br|bath(?:room)?s?|story|storey|stories|floor)\b/.test(t) ||
    /\b(garage|pool|backyard|garden|office)\b/.test(t)
  return revises && (hasHome || counts)
}

function stripRoles(rooms: RoomRequest[], roles: string[]): RoomRequest[] {
  const drop = new Set(roles)
  return rooms.filter((r) => !drop.has(roleFor(r.type)))
}

/** Apply explicit removals from natural language onto an existing room list. */
export function applyRoomRemovals(rooms: RoomRequest[], userText: string): RoomRequest[] {
  const t = userText.toLowerCase()
  if (!/\b(remove|delete|drop|without|no)\b/.test(t)) return rooms

  let out = [...rooms]
  const maybeStrip = (role: string, patterns: RegExp[]) => {
    if (patterns.some((re) => re.test(t))) out = stripRoles(out, [role])
  }

  maybeStrip('office', [/\b(remove|delete|drop|without|no)\b.*\boffice\b/, /\boffice\b.*\b(remove|delete|drop|gone)\b/])
  maybeStrip('garage', [/\b(remove|delete|drop|without|no)\b.*\bgarage\b/, /\bgarage\b.*\b(remove|delete|drop|gone)\b/])
  maybeStrip('laundry', [/\b(remove|delete|drop|without|no)\b.*\blaundry\b/])
  maybeStrip('dining', [/\b(remove|delete|drop|without|no)\b.*\bdining\b/])

  if (/\b(remove|delete|drop|without|no)\b.*\bpool\b/.test(t)) {
    // pool is outdoor flag, not a room — handled via intent
  }

  return out
}

/**
 * Merge rooms already in the scene with new requirements from the latest message.
 * Ensures design_home always receives the FULL target room list for cohesive replans.
 */
export function mergeRoomsForRevision(
  existing: RoomRequest[],
  intent: DesignIntent,
  userText: string,
): RoomRequest[] {
  const afterRemovals = applyRoomRemovals(existing, userText)
  return buildRoomListFromIntent(afterRemovals, intent)
}

export function formatDesignHomeSummary(data: Record<string, unknown>, userText: string): string {
  const rooms = Number(data.rooms ?? 0)
  const doors = Number(data.doors ?? 0)
  const windows = Number(data.windows ?? 0)
  const furnished = Number(data.furnishedRooms ?? 0)
  const items = Number(data.itemsPlaced ?? 0)
  const stories = Number(data.stories ?? 1)
  const shape = String(data.footprintShape ?? 'rect')
  const source = String(data.layoutSource ?? 'planner')
  const bedroomHint = /\b\d+\s*(?:bed(?:room)?s?|br)\b/i.exec(userText)?.[0]

  const parts: string[] = []
  if (bedroomHint) {
    parts.push(`Your ${bedroomHint} home is ready`)
  } else if (rooms > 0) {
    parts.push(`Built a ${rooms}-room home`)
  } else {
    parts.push('Home layout is ready')
  }

  const style = typeof data.furnishStyle === 'string' && data.furnishStyle !== 'default' ? data.furnishStyle : null

  if (stories > 1) parts.push(`${stories} storeys with stairs`)
  if (shape === 'l') parts.push('L-shaped footprint')
  if (style) parts.push(`${style} style`)
  if (data.garden) parts.push('rear garden')
  if (data.pool) parts.push('pool')
  if (doors > 0) parts.push(`${doors} doors`)
  if (windows > 0) parts.push(`${windows} windows`)
  if (furnished > 0) parts.push(`${furnished} furnished rooms (${items} items)`)

  // Honest review status: never claim a clean pass when the validator failed.
  const validatorPassed = data.validatorPassed !== false && data.qualityOk !== false
  if (data.visionReviewAttempted) {
    if (data.visionPassed === true) parts.push('passed design review')
    else if (data.visionPassed === false) parts.push('built from the best validated layout')
  } else if (source === 'llm') {
    parts.push('architect-style floor plan')
  }

  const issues = data.qualityIssues
  if (!validatorPassed && Array.isArray(issues) && issues.length > 0) {
    parts.push(`note: unresolved ${issues.slice(0, 2).join(', ')}`)
  } else if (typeof data.qualityNote === 'string' && data.qualityNote && data.visionPassed === false) {
    parts.push(`note: ${data.qualityNote}`)
  }

  return `${parts.join(' · ')}.`
}
