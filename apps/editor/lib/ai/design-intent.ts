/**
 * Deterministic extraction of whole-home design requirements from natural language.
 * Used as a safety net when the LLM omits garage, pool, backyard, or room counts.
 */
import type { RoomRequest } from './home-layout'
import { roleFor } from './home-layout'
import { extractFurnishStyle, type FurnishStyle } from './furnish-style'

export interface DesignIntent {
  bedrooms: number
  bathrooms: number
  garage: boolean
  garden: boolean
  backyard: boolean
  pool: boolean
  living: boolean
  kitchen: boolean
  dining: boolean
  office: boolean
  laundry: boolean
  entry: boolean
  stories: number
  /** Furnishing style parsed from the prompt. */
  style: FurnishStyle
  /** Master bedroom should get a private (ensuite) bathroom. */
  masterEnsuite: boolean
  /** A dedicated entry/foyer/mudroom space was requested. */
  entryFoyer: boolean
  /** Optional footprint hints parsed from prompt text. */
  footprintHint?: { maxWidth?: number }
  /** Whether outdoor garden/backyard was explicitly requested. */
  allowGarden: boolean
  /** Minimum bedrooms requested (0 = not specified). */
  minBedrooms: number
}

const BEDROOM_RE = /\b(\d+)\s*(?:-?\s*)?(?:bed(?:room)?s?|br)\b/i
const BATH_RE = /\b(\d+)\s*(?:-?\s*)?(?:bath(?:room)?s?|bathroom)\b/i
const STORY_RE = /\b(\d+)\s*(?:-?\s*)?(?:story|storey|stories|storeys|floor|level)s?\b/i
const STORY_WORD_RE =
  /\b(one|two|three|2[\s-]?story|two[\s-]?story|three[\s-]?story|double[\s-]?storey|split[\s-]?level)\b/i
const ROOM_COUNT_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
}
const BEDROOM_WORD_RE =
  /\b(one|two|three|four|five|six|seven|eight)\s*(?:-?\s*)?(?:bed(?:room)?s?|br)\b/i
const BATH_WORD_RE =
  /\b(one|two|three|four|five|six|seven|eight)\s*(?:-?\s*)?bath(?:room)?s?\b/i

function countFrom(text: string, re: RegExp, fallback: number): number {
  const m = text.match(re)
  return m ? Math.max(0, parseInt(m[1]!, 10)) : fallback
}

function wordCountFrom(text: string, re: RegExp, fallback: number): number {
  const m = text.match(re)
  if (!m) return fallback
  return ROOM_COUNT_WORDS[m[1]!.toLowerCase()] ?? fallback
}

function wordStoryCount(text: string): number {
  const t = text.toLowerCase()
  if (/\b(three[\s-]?story|3[\s-]?story|three[\s-]?storey)\b/.test(t)) return 3
  if (/\b(two[\s-]?story|2[\s-]?story|two[\s-]?storey|double[\s-]?storey|split[\s-]?level)\b/.test(t))
    return 2
  if (/\bone[\s-]?story\b/.test(t)) return 1
  return 0
}

function storyCountFrom(text: string): number {
  const m = text.match(STORY_RE)
  if (m) return Math.max(1, Math.min(4, parseInt(m[1]!, 10)))
  const word = wordStoryCount(text)
  if (word > 0) return word
  if (STORY_WORD_RE.test(text.toLowerCase()) && wordStoryCount(text) === 0) return 2
  return 1
}

function has(text: string, patterns: RegExp[]): boolean {
  const t = text.toLowerCase()
  return patterns.some((re) => re.test(t))
}

/**
 * Parse the latest user message (and full conversation text as fallback) into
 * structured design requirements.
 */
export function extractDesignIntent(messages: Array<{ role: string; content: string }>): DesignIntent {
  const userTexts = messages.filter((m) => m.role === 'user').map((m) => m.content)
  const latest = userTexts[userTexts.length - 1] ?? ''
  const allUser = userTexts.join('\n')

  const bedroomFromLatest = Math.max(
    countFrom(latest, BEDROOM_RE, 0),
    wordCountFrom(latest, BEDROOM_WORD_RE, 0),
  )
  const bedroomFromAll = Math.max(
    countFrom(allUser, BEDROOM_RE, 0),
    wordCountFrom(allUser, BEDROOM_WORD_RE, 0),
  )
  const bedrooms = Math.max(bedroomFromLatest, bedroomFromAll, 0)

  const bathFromLatest = Math.max(
    countFrom(latest, BATH_RE, 0),
    wordCountFrom(latest, BATH_WORD_RE, 0),
  )
  const bathFromAll = Math.max(
    countFrom(allUser, BATH_RE, 0),
    wordCountFrom(allUser, BATH_WORD_RE, 0),
  )
  const bathrooms = Math.max(bathFromLatest, bathFromAll, bedrooms >= 3 ? 2 : 1, 0)

  const pool = has(allUser, [
    /\bpool\b/,
    /\bswimming\s*pool\b/,
    /\bswim\s*pool\b/,
  ])
  const backyard = has(allUser, [/\bbackyard\b/, /\bback\s*yard\b/, /\brear\s*yard\b/])
  const garden = has(allUser, [/\bgarden\b/, /\byard\b/, /\blawn\b/])
  const garage = has(allUser, [/\bgarage\b/, /\bcarport\b/])
  const living = has(allUser, [/\bliving\b/, /\blounge\b/, /\bfamily\s*room\b/])
  const kitchen = has(allUser, [/\bkitchen\b/])
  const dining = has(allUser, [/\bdining\b/, /\bdinette\b/])
  const office = has(allUser, [/\boffice\b/, /\bstudy\b/])
  const laundry = has(allUser, [/\blaundry\b/, /\butility\s*room\b/])
  const storiesLatest = storyCountFrom(latest)
  const storiesAll = storyCountFrom(allUser)
  const stories = Math.max(storiesLatest, storiesAll, 1)

  const style = extractFurnishStyle(allUser)
  // A garden/backyard is only added when the user explicitly asks for one (or a
  // pool, which needs a yard to sit in). "3 bedroom house" must never sprout a
  // stray garden strip.
  const allowGarden = garden || backyard || pool
  const masterEnsuite = has(allUser, [
    /\bmaster\s+(?:en[-\s]?suite|bath(?:room)?)\b/,
    /\bprimary\s+(?:en[-\s]?suite|bath(?:room)?)\b/,
    /\ben[-\s]?suite\b/,
  ])
  const explicitEntryFoyer = has(allUser, [/\bfoyer\b/, /\bentry(?:way)?\b/, /\bmud\s*room\b/])
  // Large homes need an arrival space even when the prompt only says "4 bedroom
  // house"; otherwise the plan reads like rooms opening straight from outdoors.
  const entryFoyer = explicitEntryFoyer || bedrooms >= 4
  const compact = has(allUser, [/\bcompact\b/, /\bnarrow\b/, /\bsmall\s+footprint\b/])
  const footprintHint = compact ? { maxWidth: 18 } : undefined

  return {
    bedrooms,
    bathrooms,
    garage,
    garden: allowGarden,
    backyard: backyard || garden,
    pool,
    living: living || bedrooms > 0 || kitchen || dining,
    kitchen: kitchen || living || bedrooms > 0,
    dining: dining || kitchen || living,
    office,
    laundry,
    entry: entryFoyer,
    stories,
    style,
    masterEnsuite,
    entryFoyer,
    footprintHint,
    allowGarden,
    minBedrooms: bedrooms,
  }
}

/** Only one room per role except bedrooms and bathrooms. */
const SINGLETON_ROLES = new Set([
  'living',
  'kitchen',
  'dining',
  'garage',
  'laundry',
  'office',
  'entry',
  'storage',
  'hallway',
])

function titleCase(type: string): string {
  return type
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

/**
 * Build a complete room list from LLM-provided rooms plus extracted intent.
 */
export function buildRoomListFromIntent(
  rawRooms: RoomRequest[],
  intent: DesignIntent,
): RoomRequest[] {
  const out: RoomRequest[] = []
  const seen = new Set<string>()

  const add = (type: string, name?: string) => {
    const role = roleFor(type)
    const label = (name ?? type).toLowerCase()
    const key =
      role === 'bedroom' || role === 'bathroom'
        ? `${role}:${label}`
        : SINGLETON_ROLES.has(role)
          ? role
          : `${role}:${type.toLowerCase()}`
    if (seen.has(key)) return
    seen.add(key)
    out.push({ type, name: name ?? titleCase(type) })
  }

  for (const r of rawRooms) {
    add(r.type, r.name)
  }

  // Every dwelling needs a public core. Keep these unconditional so a vague
  // request like "3 bedroom house" cannot produce a home with no kitchen.
  if (intent.entryFoyer) add('entry', 'Foyer')
  add('living', 'Living Room')
  add('kitchen', 'Kitchen')
  add('dining', 'Dining Room')
  if (intent.office) add('office', 'Office')
  if (intent.laundry) add('laundry', 'Laundry')
  if (intent.garage) add('garage', 'Garage')

  const bedroomCount = Math.max(intent.bedrooms, intent.minBedrooms, 0)
  const existingBedrooms = out.filter((r) => roleFor(r.type) === 'bedroom').length
  // Always number bedrooms (Bedroom 1, Bedroom 2, ...) so naming is consistent
  // and the first bedroom can be treated as the master for ensuite logic.
  for (let i = existingBedrooms; i < bedroomCount; i++) {
    add('bedroom', `Bedroom ${i + 1}`)
  }

  const bathCount = Math.max(intent.bathrooms, 1)
  const existingBaths = out.filter((r) => roleFor(r.type) === 'bathroom').length
  for (let i = existingBaths; i < bathCount; i++) {
    add('bathroom', bathCount > 1 ? `Bathroom ${i + 1}` : 'Bathroom')
  }

  if (out.length === 0) add('bedroom', 'Bedroom 1')

  return renumberBedrooms(out)
}

/** Ensure bedrooms read Bedroom 1..N in order regardless of merge history. */
function renumberBedrooms(rooms: RoomRequest[]): RoomRequest[] {
  const bedrooms = rooms.filter((r) => roleFor(r.type) === 'bedroom')
  if (bedrooms.length <= 1) {
    return rooms.map((r) =>
      roleFor(r.type) === 'bedroom' && (!r.name || /^bedroom$/i.test(r.name.trim()))
        ? { ...r, name: 'Bedroom 1' }
        : r,
    )
  }
  let n = 0
  return rooms.map((r) => {
    if (roleFor(r.type) !== 'bedroom') return r
    n++
    // Preserve a meaningful custom name (e.g. "Master Bedroom"); only renumber
    // generic/blank labels.
    if (r.name && !/^bedroom(\s*\d+)?$/i.test(r.name.trim())) return r
    return { ...r, name: `Bedroom ${n}` }
  })
}

export function parseRoomRequests(raw: unknown): RoomRequest[] {
  if (!Array.isArray(raw)) return []
  const out: RoomRequest[] = []
  for (const entry of raw) {
    if (typeof entry === 'string') {
      out.push({ type: entry })
      continue
    }
    if (entry && typeof entry === 'object' && 'type' in entry) {
      const type = String((entry as { type: unknown }).type).trim()
      if (!type) continue
      const name = (entry as { name?: string }).name
      out.push(name ? { type, name } : { type })
    }
  }
  return out
}

export function mergeDesignHomeArgs(
  args: Record<string, unknown>,
  messages: Array<{ role: string; content: string }>,
): Record<string, unknown> {
  const intent = extractDesignIntent(messages)
  const rooms = buildRoomListFromIntent(parseRoomRequests(args.rooms), intent)

  return {
    ...args,
    rooms,
    garden: intent.allowGarden ? Boolean(args.garden) || intent.garden || intent.backyard : false,
    backyard: intent.allowGarden ? Boolean(args.backyard) || intent.backyard || intent.garden : false,
    pool: Boolean(args.pool) || intent.pool,
  }
}
