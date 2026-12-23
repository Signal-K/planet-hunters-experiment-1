import { describe, expect, it } from 'vitest'
import { facedTile, placementLabel, planStructurePlacement, PLACEMENT_STEPS, type PlacementWorld } from './placeStructure'

const openWorld = (overrides: Partial<PlacementWorld> = {}): PlacementWorld => ({
  inBounds: () => true,
  isSolid: () => true,
  height: () => 0,
  ...overrides,
})

describe('outpost placement planner', () => {
  it('builds on a clear faced tile immediately', () => {
    const plan = planStructurePlacement({ type: 'habitat-frame', world: openWorld(), structures: [], rover: { pos: { x: 10, y: 10 }, facing: 0 } })
    expect(plan).toEqual({ tile: { x: 11, y: 10 }, path: [], reachable: true })
    expect(PLACEMENT_STEPS.map(step => step.dir)).toEqual([1, 0, 2, 3])
    expect(placementLabel(1)).toBe('down')
    expect(facedTile({ x: 10, y: 10 }, 1)).toEqual({ x: 10, y: 11 })
  })

  it('turns a blocked tile into one down-first repositioning move', () => {
    const plan = planStructurePlacement({
      type: 'solar-array', world: openWorld(),
      structures: [{ id: 'frame', type: 'habitat-frame', pos: { x: 11, y: 10 } }],
      rover: { pos: { x: 10, y: 10 }, facing: 0 },
    })
    expect(plan.reachable).toBe(true)
    expect(plan.path).toEqual([1])
    expect(plan.tile).toEqual({ x: 10, y: 12 })
    expect(Math.max(Math.abs(plan.tile.x - 11), Math.abs(plan.tile.y - 10))).toBeLessThanOrEqual(5)
  })

  it('explains an obstructed tile when no safe reposition is reachable', () => {
    const walls = [{ x: 11, y: 10 }, { x: 9, y: 10 }, { x: 10, y: 9 }, { x: 10, y: 11 }]
      .map((pos, index) => ({ id: `cache-${index}`, type: 'cache', pos }))
    const plan = planStructurePlacement({ type: 'habitat-frame', world: openWorld(), structures: walls, rover: { pos: { x: 10, y: 10 }, facing: 0 } })
    expect(plan.reachable).toBe(false)
    expect(plan.path).toEqual([])
    expect(plan.tile).toEqual({ x: 11, y: 10 })
    expect(plan.reason).toContain('occupied by the cache')
  })

  it('requires the solar array to stay within the square power range of the foundation', () => {
    const near = planStructurePlacement({
      type: 'solar-array', world: openWorld(),
      structures: [{ id: 'frame', type: 'habitat-frame', pos: { x: 12, y: 10 } }],
      rover: { pos: { x: 10, y: 10 }, facing: 0 },
    })
    expect(near.reachable).toBe(true)
    const far = planStructurePlacement({
      type: 'solar-array', world: openWorld(),
      structures: [{ id: 'frame', type: 'habitat-frame', pos: { x: 30, y: 30 } }],
      rover: { pos: { x: 10, y: 10 }, facing: 0 },
    })
    expect(far.reachable).toBe(false)
    expect(far.reason).toContain('within 5 tiles of the habitat foundation')
  })

  it('does not step onto steep faces or outside solid ground', () => {
    const world = openWorld({
      height: (x, y) => (x === 11 && y === 10 ? 4 : 0),
      inBounds: (x, y) => x >= 0 && y >= 0 && x <= 14 && y <= 14,
    })
    const plan = planStructurePlacement({ type: 'habitat-frame', world, structures: [], rover: { pos: { x: 10, y: 10 }, facing: 0 } })
    expect(plan.reachable).toBe(true)
    expect(plan.path).toEqual([1])
    expect(plan.tile).toEqual({ x: 10, y: 12 })
    const island = planStructurePlacement({
      type: 'habitat-frame',
      world: openWorld({ inBounds: (x, y) => x === 10 && y === 10 }),
      structures: [],
      rover: { pos: { x: 10, y: 10 }, facing: 0 },
    })
    expect(island.reachable).toBe(false)
    expect(island.reason).toContain('no solid ground')
  })
})
