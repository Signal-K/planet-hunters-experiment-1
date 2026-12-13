import { describe, expect, it } from 'vitest'
import { takeonYieldForBiome } from './sandbox'

describe('Moon outpost materials', () => {
  it('lets players drill silica, iron and titanium from real Moon biomes', () => {
    expect(takeonYieldForBiome('silica-regolith')).toEqual({ resource: 'silica', amount: 2 })
    expect(takeonYieldForBiome('crater-highlands')).toEqual({ resource: 'iron', amount: 1 })
    expect(takeonYieldForBiome('metallic-regolith')).toEqual({ resource: 'titanium', amount: 1 })
  })
})
