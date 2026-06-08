// @ts-expect-error — bun:test is provided by the Bun runtime.
import { describe, expect, test } from 'bun:test'
import { extractDesignIntent, buildRoomListFromIntent } from './design-intent'
import {
  buildTopology,
  validateTopology,
  checkDoorsAgainstTopology,
  adjacencyPromptLines,
  EXTERIOR,
} from './home-topology'

function intentFor(prompt: string) {
  return extractDesignIntent([{ role: 'user', content: prompt }])
}

describe('buildTopology + validateTopology', () => {
  test('3-bed home: every bedroom is reachable from the hallway', () => {
    const intent = intentFor('build a 3 bedroom 2 bathroom house')
    const rooms = buildRoomListFromIntent([], intent)
    const topo = buildTopology(rooms, intent)
    const bedrooms = topo.rooms.filter((r) => r.role === 'bedroom')
    expect(bedrooms.length).toBe(3)
    for (const bed of bedrooms) {
      expect(topo.required.some((e) => (e.a === bed.id || e.b === bed.id))).toBe(true)
    }
    expect(validateTopology(topo).ok).toBe(true)
  })

  test('exactly one exterior entry', () => {
    const intent = intentFor('build a 2 bedroom house')
    const rooms = buildRoomListFromIntent([], intent)
    const topo = buildTopology(rooms, intent)
    const entries = topo.required.filter((e) => e.a === EXTERIOR || e.b === EXTERIOR)
    expect(entries.length).toBe(1)
    expect(validateTopology(topo).ok).toBe(true)
  })

  test('ensuite attaches to the master bedroom when requested', () => {
    const intent = intentFor('build a 3 bedroom house with a master ensuite and 2 bathrooms')
    expect(intent.masterEnsuite).toBe(true)
    const rooms = buildRoomListFromIntent([], intent)
    const topo = buildTopology(rooms, intent)
    const ensuite = topo.rooms.find((r) => r.isEnsuite)
    const master = topo.rooms.find((r) => r.isMaster)
    expect(ensuite).toBeTruthy()
    expect(master).toBeTruthy()
    const attached = topo.required.some(
      (e) =>
        (e.a === ensuite!.id && e.b === master!.id) || (e.a === master!.id && e.b === ensuite!.id),
    )
    expect(attached).toBe(true)
    expect(validateTopology(topo).ok).toBe(true)
  })

  test('no bathroom opens directly into the kitchen', () => {
    const intent = intentFor('build a 2 bedroom house')
    const rooms = buildRoomListFromIntent([], intent)
    const topo = buildTopology(rooms, intent)
    const kitchen = topo.rooms.find((r) => r.role === 'kitchen')!
    const bathroom = topo.rooms.find((r) => r.role === 'bathroom')!
    const direct = topo.required.some(
      (e) =>
        (e.a === kitchen.id && e.b === bathroom.id) ||
        (e.a === bathroom.id && e.b === kitchen.id),
    )
    expect(direct).toBe(false)
  })

  test('adjacencyPromptLines list required + forbidden pairs', () => {
    const intent = intentFor('build a 3 bedroom house')
    const rooms = buildRoomListFromIntent([], intent)
    const lines = adjacencyPromptLines(buildTopology(rooms, intent)).join('\n')
    expect(lines).toContain('REQUIRED ADJACENCIES')
    expect(lines).toContain('FORBIDDEN')
  })
})

describe('checkDoorsAgainstTopology', () => {
  test('flags a missing living<->dining door', () => {
    const intent = intentFor('build a 2 bedroom house')
    const rooms = buildRoomListFromIntent([], intent)
    const topo = buildTopology(rooms, intent)
    // Provide only the entry door; room-to-room adjacencies are missing.
    const issues = checkDoorsAgainstTopology([{ from: 'Living Room', to: 'outside' }], topo)
    expect(issues.some((i) => i.code === 'missing_adjacency')).toBe(true)
  })

  test('passes when required room-to-room doors are present', () => {
    const intent = intentFor('build a 2 bedroom house')
    const rooms = buildRoomListFromIntent([], intent)
    const topo = buildTopology(rooms, intent)
    const doors = [
      { from: 'Living Room', to: 'outside' },
      { from: 'Living Room', to: 'Dining Room' },
      { from: 'Dining Room', to: 'Kitchen' },
    ]
    const issues = checkDoorsAgainstTopology(doors, topo)
    expect(issues.length).toBe(0)
  })
})
