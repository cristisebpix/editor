// @ts-expect-error — bun:test is provided by the Bun runtime.
import { describe, expect, test } from 'bun:test'
import { layoutSpecToHomePlan, parseLayoutSpec, type LayoutSpec } from './layout-spec'

// A clean, tiled 3-bedroom layout: public front row + hallway + private back row.
const TILED: LayoutSpec = {
  rooms: [
    { type: 'living', name: 'Living Room', x: 0, z: 0, w: 5, d: 4 },
    { type: 'kitchen', name: 'Kitchen', x: 5, z: 0, w: 4, d: 4 },
    { type: 'dining', name: 'Dining Room', x: 9, z: 0, w: 4, d: 4 },
    { type: 'hallway', name: 'Hallway', x: 0, z: 4, w: 13, d: 1.6 },
    { type: 'bedroom', name: 'Bedroom 1', x: 0, z: 5.6, w: 4.5, d: 4 },
    { type: 'bedroom', name: 'Bedroom 2', x: 4.5, z: 5.6, w: 4.5, d: 4 },
    { type: 'bedroom', name: 'Bedroom 3', x: 9, z: 5.6, w: 4, d: 4 },
    { type: 'bathroom', name: 'Bathroom', x: 13, z: 5.6, w: 0, d: 0 }, // degenerate, dropped
  ],
  doors: [
    { from: 'Living Room', to: 'outside' },
    { from: 'Living Room', to: 'Hallway' },
    { from: 'Kitchen', to: 'Hallway' },
    { from: 'Dining Room', to: 'Hallway' },
    { from: 'Bedroom 1', to: 'Hallway' },
    { from: 'Bedroom 2', to: 'Hallway' },
    { from: 'Bedroom 3', to: 'Hallway' },
  ],
}

describe('layoutSpecToHomePlan', () => {
  test('converts a clean tiled layout into a buildable plan', () => {
    const result = layoutSpecToHomePlan(TILED, { garden: true })
    expect(result).not.toBeNull()
    const { plan } = result!
    // Degenerate bathroom dropped; 7 valid rooms remain.
    expect(plan.rooms.length).toBe(7)
    expect(plan.walls.length).toBeGreaterThan(4)
    // Doors exist (front entry + per-room).
    const doors = plan.openings.filter((o) => o.kind === 'door')
    expect(doors.length).toBeGreaterThanOrEqual(6)
    // Garden attaches flush to the rear facade.
    expect(plan.garden).not.toBeNull()
  })

  test('snaps slightly-misaligned edges so rooms still tile', () => {
    const wobbly: LayoutSpec = {
      rooms: [
        { type: 'living', name: 'Living', x: 0, z: 0, w: 5, d: 4 },
        { type: 'kitchen', name: 'Kitchen', x: 5.2, z: 0.15, w: 4, d: 3.9 },
        { type: 'bedroom', name: 'Bedroom 1', x: 0, z: 4.1, w: 4.6, d: 4 },
        { type: 'bedroom', name: 'Bedroom 2', x: 4.6, z: 4.05, w: 4.6, d: 4 },
      ],
    }
    const result = layoutSpecToHomePlan(wobbly, {})
    expect(result).not.toBeNull()
    // Connectivity pass should leave no more than one unreachable room.
    const unreachable = result!.issues.find((i) => i.startsWith('unreachable_rooms'))
    expect(unreachable).toBeUndefined()
  })

  test('rejects heavily overlapping layouts', () => {
    const overlapping: LayoutSpec = {
      rooms: [
        { type: 'living', name: 'Living', x: 0, z: 0, w: 6, d: 6 },
        { type: 'kitchen', name: 'Kitchen', x: 1, z: 1, w: 6, d: 6 },
        { type: 'bedroom', name: 'Bedroom', x: 2, z: 2, w: 6, d: 6 },
      ],
    }
    expect(layoutSpecToHomePlan(overlapping, {})).toBeNull()
  })
})

describe('parseLayoutSpec', () => {
  test('parses rooms with alternate keys and ignores bad entries', () => {
    const spec = parseLayoutSpec({
      rooms: [
        { type: 'living', name: 'Living', x: 0, y: 0, width: 5, height: 4 },
        { type: 'kitchen', x: 5, z: 0, w: 4, d: 4 },
        { name: 'no type', x: 0, z: 0, w: 3, d: 3 },
      ],
      doors: [{ from: 'Living', to: 'Kitchen' }],
    })
    expect(spec).not.toBeNull()
    expect(spec!.rooms.length).toBe(2)
    expect(spec!.doors?.length).toBe(1)
  })

  test('returns null without enough rooms', () => {
    expect(parseLayoutSpec({ rooms: [{ type: 'living', x: 0, z: 0, w: 5, d: 4 }] })).toBeNull()
  })
})
