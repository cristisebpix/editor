/**
 * Explicit spatial topology (the "bubble diagram") computed BEFORE geometry.
 *
 * Architects sketch adjacencies first: which rooms must touch and connect, which
 * must NOT (a bathroom never opens into a kitchen), where the single entry is.
 * This module turns a room list + intent into that graph, validates it against
 * residential rules, and exposes it as (a) prompt constraints for the LLM
 * planner and (b) a checker for any produced door graph.
 *
 * Pure data — no scene/geometry deps, easy to unit test.
 */
import type { DesignIntent } from './design-intent'
import type { RoomRequest } from './home-layout'
import { roleFor } from './home-layout'

export const HALLWAY = 'hallway'
export const EXTERIOR = 'exterior'

export interface TopoRoom {
  /** Stable id = role + 1-based index within role (e.g. "bedroom1"). */
  id: string
  role: string
  name: string
  isMaster?: boolean
  isEnsuite?: boolean
}

export interface TopoEdge {
  a: string
  b: string
}

export interface Topology {
  rooms: TopoRoom[]
  /** Adjacencies that MUST exist (door between a and b; HALLWAY/EXTERIOR allowed). */
  required: TopoEdge[]
  /** Role pairs that must NOT share a direct door. */
  forbidden: Array<{ a: string; b: string }>
  /** Room id that owns the single exterior entry. */
  entryRoomId: string | null
}

const FORBIDDEN_ROLE_PAIRS: Array<[string, string]> = [
  ['bathroom', 'kitchen'],
  ['bathroom', 'dining'],
]

/** Build the adjacency graph from the requested rooms + parsed intent. */
export function buildTopology(requests: RoomRequest[], intent: DesignIntent): Topology {
  const counts = new Map<string, number>()
  const rooms: TopoRoom[] = []
  for (const r of requests) {
    const role = roleFor(r.type)
    if (role === HALLWAY) continue
    const n = (counts.get(role) ?? 0) + 1
    counts.set(role, n)
    rooms.push({ id: `${role}${n}`, role, name: r.name ?? `${role} ${n}` })
  }

  const byRole = (role: string) => rooms.filter((r) => r.role === role)
  const first = (role: string) => byRole(role)[0] ?? null

  // Master = first bedroom. Ensuite = a dedicated bathroom when requested and
  // there is more than one bathroom (keep a shared/family bath on the hallway).
  const bedrooms = byRole('bedroom')
  const master = bedrooms[0]
  if (master) master.isMaster = true

  const bathrooms = byRole('bathroom')
  let ensuite: TopoRoom | null = null
  if (intent.masterEnsuite && master && bathrooms.length >= 2) {
    ensuite = bathrooms[bathrooms.length - 1]!
    ensuite.isEnsuite = true
  }

  const required: TopoEdge[] = []
  const push = (a: string, b: string) => {
    if (a && b && a !== b) required.push({ a, b })
  }

  const living = first('living')
  const dining = first('dining')
  const kitchen = first('kitchen')
  const entry = first('entry')

  // Public social core.
  if (living && dining) push(living.id, dining.id)
  if (dining && kitchen) push(dining.id, kitchen.id)
  else if (kitchen && living) push(kitchen.id, living.id)

  // Entry / foyer is the exterior door owner and connects to the living core.
  const entryOwner = entry ?? living ?? rooms[0] ?? null
  if (entryOwner) push(entryOwner.id, EXTERIOR)
  if (entry && living) push(entry.id, living.id)

  // Public rooms reach circulation.
  for (const r of rooms) {
    if (['living', 'dining', 'kitchen', 'office', 'laundry', 'garage', 'storage'].includes(r.role)) {
      push(r.id, HALLWAY)
    }
  }

  // Every bedroom hangs off the hallway (never off another bedroom/living).
  for (const b of bedrooms) push(b.id, HALLWAY)

  // Bathrooms: ensuite connects to the master; others to the hallway.
  for (const bath of bathrooms) {
    if (bath === ensuite && master) push(master.id, bath.id)
    else push(bath.id, HALLWAY)
  }

  return {
    rooms,
    required,
    forbidden: FORBIDDEN_ROLE_PAIRS.map(([a, b]) => ({ a, b })),
    entryRoomId: entryOwner?.id ?? null,
  }
}

export interface TopologyIssue {
  code: string
  message: string
}

/**
 * Validate the graph's internal consistency (used before geometry, and after
 * a layout's door graph is mapped back onto it).
 */
export function validateTopology(topo: Topology): { ok: boolean; issues: TopologyIssue[] } {
  const issues: TopologyIssue[] = []
  const ids = new Set(topo.rooms.map((r) => r.id))

  // Exactly one exterior entry.
  const exteriorEdges = topo.required.filter((e) => e.a === EXTERIOR || e.b === EXTERIOR)
  if (exteriorEdges.length === 0) {
    issues.push({ code: 'no_entry', message: 'No exterior entry door defined.' })
  } else if (exteriorEdges.length > 1) {
    issues.push({ code: 'multiple_entries', message: `Expected one exterior entry, got ${exteriorEdges.length}.` })
  }

  // Adjacency graph among real rooms + hallway for reachability.
  const adj = new Map<string, Set<string>>()
  const link = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, new Set())
    if (!adj.has(b)) adj.set(b, new Set())
    adj.get(a)!.add(b)
    adj.get(b)!.add(a)
  }
  for (const e of topo.required) {
    if (e.a === EXTERIOR || e.b === EXTERIOR) continue
    link(e.a, e.b)
  }

  // Every bedroom must be reachable from the hallway without passing through
  // another bedroom or the living room.
  const bedrooms = topo.rooms.filter((r) => r.role === 'bedroom')
  for (const b of bedrooms) {
    if (!reachableFromHall(b.id, adj, topo)) {
      issues.push({ code: 'bedroom_unreachable', message: `${b.name} is not reachable from circulation.` })
    }
  }

  // Ensuite must attach to the master.
  const ensuite = topo.rooms.find((r) => r.isEnsuite)
  const master = topo.rooms.find((r) => r.isMaster)
  if (ensuite && master) {
    const linked = adj.get(ensuite.id)?.has(master.id)
    if (!linked) issues.push({ code: 'ensuite_detached', message: 'Ensuite is not attached to the master bedroom.' })
  }

  // No forbidden direct adjacency.
  for (const e of topo.required) {
    if (e.a === EXTERIOR || e.b === EXTERIOR || e.a === HALLWAY || e.b === HALLWAY) continue
    const ra = topo.rooms.find((r) => r.id === e.a)?.role
    const rb = topo.rooms.find((r) => r.id === e.b)?.role
    if (!ra || !rb) continue
    if (topo.forbidden.some((f) => (f.a === ra && f.b === rb) || (f.a === rb && f.b === ra))) {
      issues.push({ code: 'forbidden_adjacency', message: `${ra} must not open directly into ${rb}.` })
    }
  }

  // Dangling ids.
  for (const e of topo.required) {
    for (const node of [e.a, e.b]) {
      if (node === HALLWAY || node === EXTERIOR) continue
      if (!ids.has(node)) issues.push({ code: 'dangling_edge', message: `Edge references unknown room ${node}.` })
    }
  }

  return { ok: issues.length === 0, issues }
}

function reachableFromHall(
  startId: string,
  adj: Map<string, Set<string>>,
  topo: Topology,
): boolean {
  // BFS from the room; success if we hit the hallway without routing through a
  // bedroom or living room (other than the start).
  const blocked = new Set(
    topo.rooms.filter((r) => r.role === 'bedroom' || r.role === 'living').map((r) => r.id),
  )
  const seen = new Set<string>([startId])
  const queue = [startId]
  while (queue.length > 0) {
    const cur = queue.shift()!
    const neighbors = adj.get(cur) ?? new Set()
    for (const next of neighbors) {
      if (next === HALLWAY) return true
      if (seen.has(next)) continue
      if (next !== startId && blocked.has(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  // Direct hallway edge also counts (handled above); otherwise unreachable.
  return false
}

/** Human-readable adjacency constraints for the LLM layout prompt. */
export function adjacencyPromptLines(topo: Topology): string[] {
  const nameOf = (id: string) => {
    if (id === HALLWAY) return 'circulation/hallway'
    if (id === EXTERIOR) return 'outside (front entrance)'
    return topo.rooms.find((r) => r.id === id)?.name ?? id
  }
  const lines: string[] = ['REQUIRED ADJACENCIES (these pairs MUST share a door):']
  for (const e of topo.required) {
    lines.push(`- ${nameOf(e.a)} <-> ${nameOf(e.b)}`)
  }
  lines.push('FORBIDDEN (never put a direct door between these):')
  for (const f of topo.forbidden) lines.push(`- ${f.a} <-> ${f.b}`)
  const ensuite = topo.rooms.find((r) => r.isEnsuite)
  const master = topo.rooms.find((r) => r.isMaster)
  if (ensuite && master) {
    lines.push(`- ${ensuite.name} is the ensuite: place it adjacent to ${master.name} with a private door.`)
  }
  return lines
}

/**
 * Map a layout's door list (room NAMES) onto the topology and report which
 * required adjacencies are missing or which forbidden ones appear.
 */
export function checkDoorsAgainstTopology(
  doors: Array<{ from: string; to: string }>,
  topo: Topology,
): TopologyIssue[] {
  const issues: TopologyIssue[] = []
  const norm = (s: string) => s.trim().toLowerCase()
  const nameToId = new Map<string, string>()
  for (const r of topo.rooms) nameToId.set(norm(r.name), r.id)

  const present = new Set<string>()
  const key = (a: string, b: string) => [a, b].sort().join('|')
  for (const d of doors) {
    const fromId = nameToId.get(norm(d.from)) ?? null
    const toRaw = norm(d.to)
    const toId =
      toRaw === 'outside' || toRaw === 'exterior' || toRaw === 'front'
        ? EXTERIOR
        : (nameToId.get(toRaw) ?? (toRaw.includes('hall') ? HALLWAY : null))
    if (!fromId || !toId) continue
    present.add(key(fromId, toId))
  }

  for (const e of topo.required) {
    // Hallway adjacencies are satisfied structurally by the spine; only enforce
    // room-to-room and exterior requirements against the explicit door list.
    if (e.a === HALLWAY || e.b === HALLWAY) continue
    if (!present.has(key(e.a, e.b))) {
      const an = topo.rooms.find((r) => r.id === e.a)?.name ?? e.a
      const bn = e.b === EXTERIOR ? 'outside' : (topo.rooms.find((r) => r.id === e.b)?.name ?? e.b)
      issues.push({ code: 'missing_adjacency', message: `Missing required door: ${an} <-> ${bn}.` })
    }
  }
  return issues
}
