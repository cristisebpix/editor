// @ts-expect-error — bun:test is provided by the Bun runtime.
import { describe, expect, test } from 'bun:test'
import { extractDesignIntent, buildRoomListFromIntent, mergeDesignHomeArgs } from './design-intent'
import { planHomeWithQuality, validateHomePlan } from './design-quality'
import { applyPlannedHomeToSession } from './design-home-build'
import { roleFor } from './home-layout'
import { furnishRoom } from './furnish'
import { polygonBounds, rectPolygon } from './geometry'
import { SceneSession } from './scene-session'
import { LevelNode } from '@pascal-app/core/schema'

describe('extractDesignIntent', () => {
  test('parses 3 bedroom house with backyard and pool', () => {
    const intent = extractDesignIntent([
      { role: 'user', content: 'build a 3 bedroom house with a backyard and swimming pool' },
    ])
    expect(intent.minBedrooms).toBe(3)
    expect(intent.backyard).toBe(true)
    expect(intent.pool).toBe(true)
  })

  test('parses garage request', () => {
    const intent = extractDesignIntent([
      { role: 'user', content: '3 bedroom house with garage' },
    ])
    expect(intent.minBedrooms).toBe(3)
    expect(intent.garage).toBe(true)
  })

  test('parses word-number bedroom and bathroom counts', () => {
    const intent = extractDesignIntent([
      { role: 'user', content: 'create a minimal apartment with one bedroom and one bathroom' },
    ])
    expect(intent.minBedrooms).toBe(1)
    expect(intent.bathrooms).toBe(1)
  })

  test('parses two-storey house', () => {
    const intent = extractDesignIntent([{ role: 'user', content: 'build a two storey 3 bedroom house' }])
    expect(intent.stories).toBe(2)
    expect(intent.minBedrooms).toBe(3)
  })

  test('parses style, ensuite, and foyer', () => {
    const intent = extractDesignIntent([
      { role: 'user', content: 'build a modern 3 bedroom house with a master ensuite and a foyer' },
    ])
    expect(intent.style).toBe('modern')
    expect(intent.masterEnsuite).toBe(true)
    expect(intent.entryFoyer).toBe(true)
  })

  test('plain house request does not enable a garden', () => {
    const intent = extractDesignIntent([{ role: 'user', content: 'build a 3 bedroom house' }])
    expect(intent.allowGarden).toBe(false)
    expect(intent.garden).toBe(false)
    const merged = mergeDesignHomeArgs({ rooms: [] }, [
      { role: 'user', content: 'build a 3 bedroom house' },
    ])
    expect(merged.garden).toBe(false)
  })
})

describe('bedroom naming', () => {
  test('bedrooms are numbered 1..N', () => {
    const intent = extractDesignIntent([{ role: 'user', content: 'build a 3 bedroom house' }])
    const rooms = buildRoomListFromIntent([], intent)
    const bedroomNames = rooms.filter((r) => roleFor(r.type) === 'bedroom').map((r) => r.name)
    expect(bedroomNames).toEqual(['Bedroom 1', 'Bedroom 2', 'Bedroom 3'])
  })
})

describe('entry foyer', () => {
  test('foyer requests produce a real entry room, not just the generated hallway', () => {
    const intent = extractDesignIntent([
      { role: 'user', content: 'build a 3 bedroom family house with a foyer and laundry room' },
    ])
    const rooms = buildRoomListFromIntent([], intent)
    const { plan } = planHomeWithQuality(rooms, intent, { garden: false, pool: false })
    expect(plan.rooms.some((r) => r.role === 'entry' && r.name === 'Foyer')).toBe(true)
    expect(plan.rooms.some((r) => r.role === 'hallway' && r.name === 'Hallway')).toBe(true)
  })
})

describe('furnishing density', () => {
  test('no habitable room is left empty in a 3-bed home', () => {
    const intent = extractDesignIntent([{ role: 'user', content: 'build a 3 bedroom 2 bathroom house' }])
    const rooms = buildRoomListFromIntent([], intent)
    const { plan } = planHomeWithQuality(rooms, intent, { garden: false, pool: false })
    const habitable = plan.rooms.filter((r) => r.role && r.role !== 'hallway')
    for (const room of habitable) {
      const placements = furnishRoom(room.role!, room.polygon, [])
      expect(placements.length).toBeGreaterThan(0)
    }
  })

  const namesOf = (placements: ReturnType<typeof furnishRoom>) =>
    placements.map((p) => p.item.name.toLowerCase())

  test('every bedroom variant gets an actual bed', () => {
    const poly = rectPolygon(4.0, 3.6, 0, 0)
    const bedRe = /\bbed\b/
    for (const style of ['default', 'modern', 'luxury', 'rustic', 'minimal'] as const) {
      for (let roomIndex = 0; roomIndex < 5; roomIndex++) {
        const names = namesOf(furnishRoom('bedroom', poly, [], { style, variantSeed: 7, roomIndex }))
        expect(names.some((n) => bedRe.test(n) && !/bedside|nightstand/.test(n))).toBe(true)
      }
    }
  })

  test('bedrooms keep one primary bed, not duplicate beds', () => {
    const poly = rectPolygon(4.9, 3.8, 0, 0)
    const names = namesOf(furnishRoom('bedroom', poly, [], { style: 'rustic', roomIndex: 2 }))
    const primaryBeds = names.filter((n) => /\b(bed|bunk|mattress)\b/.test(n) && !/bedside|nightstand/.test(n))
    expect(primaryBeds.length).toBe(1)
  })

  test('living room gets a sofa, coffee table, and tv', () => {
    const poly = rectPolygon(5.4, 5.2, 0, 0)
    for (const style of ['default', 'modern', 'luxury', 'rustic', 'minimal'] as const) {
      for (let roomIndex = 0; roomIndex < 4; roomIndex++) {
        const names = namesOf(furnishRoom('living', poly, [], { style, variantSeed: 7, roomIndex }))
        expect(names.some((n) => /\b(sofa|sectional|loveseat|couch|settee)\b/.test(n))).toBe(true)
        expect(names.some((n) => /coffee table/.test(n))).toBe(true)
        expect(names.some((n) => /\b(tv|television)\b/.test(n))).toBe(true)
      }
    }
  })

  test('compact generated living rooms still get a real sofa', () => {
    const poly = rectPolygon(3.6, 3.2, 0, 0)
    const names = namesOf(furnishRoom('living', poly, [], { style: 'default', roomIndex: 0 }))
    expect(names.some((n) => /\b(sofa|loveseat|couch|settee)\b/.test(n))).toBe(true)
  })

  test('dining room gets a real dining table plus chairs', () => {
    const poly = rectPolygon(4.0, 4.0, 0, 0)
    const names = namesOf(furnishRoom('dining', poly, [], { style: 'default', roomIndex: 0 }))
    expect(names.some((n) => /table/.test(n) && !/vanity|dressing|coffee|bedside/.test(n))).toBe(true)
    expect(names.filter((n) => /chair/.test(n)).length).toBeGreaterThanOrEqual(2)
  })

  test('kitchen gets a fridge and a cooktop/oven', () => {
    const poly = rectPolygon(4.0, 5.6, 0, 0)
    const names = namesOf(furnishRoom('kitchen', poly, [], { style: 'default', roomIndex: 0 }))
    expect(names.some((n) => /fridge|refrigerator/.test(n))).toBe(true)
    expect(names.some((n) => /cooktop|stove|oven|range/.test(n))).toBe(true)
  })

  test('garage does not get beds or sofas', () => {
    const poly = rectPolygon(6.0, 5.6, 0, 0)
    const names = namesOf(furnishRoom('garage', poly, [], { style: 'default', roomIndex: 0 }))
    expect(names.some((n) => /\bbed\b/.test(n) || /\b(sofa|sectional|couch)\b/.test(n))).toBe(false)
  })

  test('office does not get beds or loft-bed desk hybrids', () => {
    const poly = rectPolygon(3.6, 3.2, 0, 0)
    const names = namesOf(furnishRoom('office', poly, [], { style: 'default', roomIndex: 0 }))
    expect(names.some((n) => /\b(bed|bunk|loft)\b/.test(n))).toBe(false)
  })

  test('style biases furnishing without emptying the room', () => {
    const poly = rectPolygon(4.2, 3.8, 0, 0)
    const def = furnishRoom('bedroom', poly, [], { style: 'default', roomIndex: 0 })
    const modern = furnishRoom('bedroom', poly, [], { style: 'modern', variantSeed: 3, roomIndex: 1 })
    expect(def.length).toBeGreaterThan(0)
    expect(modern.length).toBeGreaterThan(0)
  })

  test('generated furniture uses real catalog model sources, not placeholders', () => {
    const roomPolygons = {
      bedroom: rectPolygon(4.0, 3.8, 0, 0),
      living: rectPolygon(5.5, 4.5, 0, 0),
      dining: rectPolygon(4.0, 3.8, 0, 0),
      kitchen: rectPolygon(4.0, 3.6, 0, 0),
    }
    for (const [roomType, polygon] of Object.entries(roomPolygons)) {
      const placements = furnishRoom(roomType, polygon, [], { style: 'default', roomIndex: 0 })
      expect(placements.length).toBeGreaterThan(0)
      for (const placement of placements) {
        expect(placement.item.src).toContain('/items/')
        expect(placement.item.src).toContain('/model.glb')
        expect(placement.item.src).not.toBe('asset:placeholder')
      }
    }
  })
})

describe('planHomeWithQuality', () => {
  test('3 bed + backyard + pool produces attached garden and pool', () => {
    const prompt = 'build a 3 bedroom house with a backyard and swimming pool'
    const intent = extractDesignIntent([{ role: 'user', content: prompt }])
    const merged = mergeDesignHomeArgs({ rooms: [{ type: 'living' }, { type: 'kitchen' }] }, [
      { role: 'user', content: prompt },
    ])
    const rooms = buildRoomListFromIntent(
      (merged.rooms as Array<{ type: string }>).map((r) => ({ type: r.type })),
      intent,
    )
    const { plan, report } = planHomeWithQuality(rooms, intent, {
      garden: true,
      backyard: true,
      pool: true,
    })

    expect(report.facts.bedroomCount).toBeGreaterThanOrEqual(3)
    expect(plan.garden).not.toBeNull()
    expect(plan.pool).not.toBeNull()
    expect(report.facts.hasPool).toBe(true)
    expect(report.facts.gardenAttached).toBe(true)

    const indoor = plan.rooms.filter((r) => r.role !== 'hallway')
    const houseMaxZ = Math.max(...indoor.map((r) => r.cz + r.d / 2))
    const gb = polygonBounds(plan.garden!.polygon)
    expect(gb.minZ - houseMaxZ).toBeLessThan(0.2)
  })

  test('garage included when requested', () => {
    const prompt = '3 bedroom house with garage'
    const intent = extractDesignIntent([{ role: 'user', content: prompt }])
    const rooms = buildRoomListFromIntent([], intent)
    const { plan, report } = planHomeWithQuality(rooms, intent, { garden: false, pool: false })
    expect(plan.rooms.some((r) => r.role === 'garage')).toBe(true)
    expect(report.facts.hasGarage).toBe(true)
    expect(validateHomePlan(plan, intent, {}).ok).toBe(true)
  })

  test('family home with kitchen dining living garden', () => {
    const prompt = 'family home with kitchen, dining, living, 2 bathrooms, garden'
    const intent = extractDesignIntent([{ role: 'user', content: prompt }])
    const rooms = buildRoomListFromIntent(
      [
        { type: 'living' },
        { type: 'kitchen' },
        { type: 'dining' },
        { type: 'bedroom' },
        { type: 'bedroom' },
        { type: 'bathroom' },
      ],
      intent,
    )
    const { plan, report } = planHomeWithQuality(rooms, intent, { garden: true })
    expect(report.facts.bathroomCount).toBeGreaterThanOrEqual(2)
    expect(plan.garden).not.toBeNull()
    expect(plan.rooms.filter((r) => roleFor(r.type) === 'living').length).toBeGreaterThanOrEqual(1)
  })

  test('4-bedroom home uses connected core with foyer and hallway bedroom wing', () => {
    const intent = extractDesignIntent([{ role: 'user', content: 'create a 4 bedroom house' }])
    const rooms = buildRoomListFromIntent([], intent)
    const { plan, report } = planHomeWithQuality(rooms, intent, { garden: false, pool: false })
    const hallways = plan.rooms.filter((r) => r.role === 'hallway')
    const bedrooms = plan.rooms.filter((r) => r.role === 'bedroom')

    expect(report.ok).toBe(true)
    expect(plan.shape).toBe('rect')
    expect(plan.rooms.some((r) => r.role === 'entry')).toBe(true)
    expect(hallways.length).toBeGreaterThanOrEqual(1)
    expect(bedrooms.length).toBe(4)
    for (const bedroom of bedrooms) {
      expect(hallways.some((hall) => {
        const touchX =
          Math.abs(bedroom.cx + bedroom.w / 2 - (hall.cx - hall.w / 2)) < 0.2 ||
          Math.abs(hall.cx + hall.w / 2 - (bedroom.cx - bedroom.w / 2)) < 0.2
        const overlapZ = Math.min(bedroom.cz + bedroom.d / 2, hall.cz + hall.d / 2) -
          Math.max(bedroom.cz - bedroom.d / 2, hall.cz - hall.d / 2)
        const touchZ =
          Math.abs(bedroom.cz + bedroom.d / 2 - (hall.cz - hall.d / 2)) < 0.2 ||
          Math.abs(hall.cz + hall.d / 2 - (bedroom.cz - bedroom.d / 2)) < 0.2
        const overlapX = Math.min(bedroom.cx + bedroom.w / 2, hall.cx + hall.w / 2) -
          Math.max(bedroom.cx - bedroom.w / 2, hall.cx - hall.w / 2)
        return (touchX && overlapZ > 0.6) || (touchZ && overlapX > 0.6)
      })).toBe(true)
    }
    expect(report.issues.map((i) => i.code)).not.toContain('large_home_notched_footprint')
    expect(report.issues.map((i) => i.code)).not.toContain('bedrooms_not_on_hallway')
  })

  test('generated home creates visible hinged doors including a front door', () => {
    const intent = extractDesignIntent([{ role: 'user', content: 'build a 3 bedroom apartment' }])
    const rooms = buildRoomListFromIntent([], intent)
    const { plan } = planHomeWithQuality(rooms, intent, { garden: false, pool: false })
    const level = LevelNode.parse({ name: 'Ground Floor' })
    const session = new SceneSession(
      {} as never,
      'test-scene',
      { nodes: { [level.id]: level as never }, rootNodeIds: [level.id] },
      { name: 'Test', projectId: null, ownerId: null, thumbnailUrl: null, version: 1 },
    )

    const stats = applyPlannedHomeToSession(session, level.id, plan, false)
    const nodes = Object.values(session.toGraph().nodes)
    const doors = nodes.filter((n) => n.type === 'door')
    const slabs = nodes.filter((n) => n.type === 'slab')
    const frontDoor = doors.find((n) => n.name === 'Front Door')

    expect(stats.doors).toBeGreaterThanOrEqual(4)
    expect(doors.length).toBe(stats.doors)
    expect(slabs.length).toBeGreaterThan(0)
    expect(slabs.every((slab) => slab.materialPreset === 'library:wood-woodparquet14')).toBe(true)
    expect(frontDoor).toBeTruthy()
    expect(frontDoor?.swingAngle).toBeGreaterThan(0)
    expect(doors.every((door) => door.side === 'front' && door.doorType === 'hinged')).toBe(true)
  })
})
