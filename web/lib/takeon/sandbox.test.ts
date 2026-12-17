import { describe, expect, it, vi } from 'vitest'
import { RECIPES } from '@takeon/engine'
import { biomeIdsForTarget } from '@/lib/data/biomes'
import { applyMoonOutpostCosts, MOON_OUTPOST_STRUCTURE_COSTS, registerLandnamSandbox, takeonYieldForBiome, type SandboxEngine } from './sandbox'
import { upgradeMoonOutpostSnapshot, upgradeSolarOutpostCosts } from './moonResourceSnapshot'
import { outpostConstruction } from './moonConstruction'

describe('Moon outpost materials', () => {
  it('makes every foundation material discoverable on the Moon at recipe-reachable yields', () => {
    expect(biomeIdsForTarget({ id: 'moon', type: 'planet' })).toEqual(expect.arrayContaining([
      'silica-regolith', 'crater-highlands', 'metallic-regolith',
    ]))
    expect(takeonYieldForBiome('silica-regolith')).toEqual({ resource: 'silica', amount: 2 })
    expect(takeonYieldForBiome('crater-highlands')).toEqual({ resource: 'iron', amount: 2 })
    expect(takeonYieldForBiome('metallic-regolith')).toEqual({ resource: 'titanium', amount: 1 })
  })

  it('keeps the Moon hints tied to TakeOn recipe and structure costs', () => {
    expect(RECIPES.find(recipe => recipe.id === 'iron-plate')?.input).toEqual({ iron: 2 })
    expect(RECIPES.find(recipe => recipe.id === 'glass')?.input).toEqual({ silica: 2 })
    expect(MOON_OUTPOST_STRUCTURE_COSTS['habitat-frame']).toEqual({ 'iron-plate': 2, glass: 1, titanium: 1 })
    expect(MOON_OUTPOST_STRUCTURE_COSTS['solar-array']).toEqual({ 'iron-plate': 2, silica: 2 })
    expect(MOON_OUTPOST_STRUCTURE_COSTS.cache).toEqual({ stone: 2 })
  })

  it('scopes the starter recipe costs to the outpost simulation and restores global rules', () => {
    const structures = {
      cache: { cost: { regolith: 4, iron: 2 } },
      'habitat-frame': { cost: { 'iron-plate': 4, glass: 2, titanium: 2 } },
      'solar-array': { cost: { iron: 4, silica: 6 } },
    }
    const restore = applyMoonOutpostCosts({ STRUCTURES: structures } as unknown as SandboxEngine)
    expect(structures['habitat-frame'].cost).toEqual(MOON_OUTPOST_STRUCTURE_COSTS['habitat-frame'])
    expect(structures['solar-array'].cost).toEqual(MOON_OUTPOST_STRUCTURE_COSTS['solar-array'])
    expect(structures.cache.cost).toEqual({ stone: 2 })
    restore()
    expect(structures.cache.cost).toEqual({ regolith: 4, iron: 2 })
    expect(structures['habitat-frame'].cost).toEqual({ 'iron-plate': 4, glass: 2, titanium: 2 })
  })

  it('registers cargo-bearing surfaces for the built-in Moon resource biomes', () => {
    const materials = new Map<number, { id: number; yields: { resource: string; amount: number } | null }>()
    const biomes = new Map<string, { id: string; surface: number[] }>()
    const engine = {
      CUSTOM_MATERIAL_BASE: 64,
      MATERIALS: {},
      registerStructure: vi.fn(),
      registerMaterial: (def: { id: number; yields: { resource: string; amount: number } | null }) => { materials.set(def.id, def); return def },
      registerBiome: (def: { id: string; surface: number[] }) => { biomes.set(def.id, def); return def },
      registerBodyKind: vi.fn(), getBodyKind: vi.fn(), listBodyKinds: vi.fn(), getBody: vi.fn(), cloneBody: vi.fn(),
    } as unknown as SandboxEngine
    registerLandnamSandbox(engine)
    expect(biomes.get('crater-highlands')?.surface).toEqual([128])
    expect(materials.get(128)?.yields).toEqual({ resource: 'iron', amount: 2 })
    expect(biomes.get('metallic-regolith')?.surface).toEqual([129])
    expect(materials.get(129)?.yields).toEqual({ resource: 'titanium', amount: 1 })
  })

  it('upgrades the saved Moon field definitions in memory without changing its edits or cargo', () => {
    const saved = JSON.stringify({ v: 1, bodyId: 'moon--moon', rover: { cargo: { glass: 2, silica: 6 } },
      edits: { '1,2,3': 0 }, config: { body: { coreBiomes: [
        { id: 'crater-highlands', surface: [2, 1] }, { id: 'metallic-regolith', surface: [1, 2] },
      ] }, materials: { '2': { hardness: 2 }, '1': { hardness: 1 } }, rules: { structures: {
        cache: { cost: { regolith: 4, iron: 2 } },
        'habitat-frame': { cost: { 'iron-plate': 4, glass: 2, titanium: 2 } },
        'solar-array': { cost: { iron: 4, silica: 6 } },
      } } } })
    const upgraded = JSON.parse(upgradeMoonOutpostSnapshot(saved, 'player-outpost-moon')!)
    expect(upgraded.edits).toEqual({ '1,2,3': 0 })
    expect(upgraded.rover.cargo).toEqual({ glass: 2, silica: 6 })
    expect(upgraded.config.body.coreBiomes).toEqual([
      { id: 'crater-highlands', surface: [128] }, { id: 'metallic-regolith', surface: [129] },
    ])
    expect(upgraded.config.materials['128']).toEqual({ hardness: 2, density: 0, yields: { resource: 'iron', amount: 2 } })
    expect(upgraded.config.materials['129']).toEqual({ hardness: 2, density: 0, yields: { resource: 'titanium', amount: 1 } })
    expect(upgraded.config.rules.structures['habitat-frame'].cost).toEqual(MOON_OUTPOST_STRUCTURE_COSTS['habitat-frame'])
    expect(upgraded.config.rules.structures.cache.cost).toEqual({ stone: 2 })
    expect(upgradeMoonOutpostSnapshot(saved, 'another-field')).toBe(saved)
  })

  it('uses the starter outpost recipes and stock check on any landed body', () => {
    const saved = JSON.stringify({ v: 1, bodyId: 'mars--mars', rover: { cargo: {} }, edits: {}, config: { body: { coreDEM: { size: 2, heights: [0, 0, 0, 0], surfaceMaterials: [1, 1, 1, 1] } }, rules: { recipes: [{ id: 'glass', input: { silica: 2 }, output: { amount: 1 } }], structures: {
      'habitat-frame': { cost: { 'iron-plate': 4, glass: 2, titanium: 2 } },
      'solar-array': { cost: { iron: 4, silica: 6 } },
    } } } })
    const upgraded = JSON.parse(upgradeSolarOutpostCosts(saved, 'solar:mars:prime')!)
    expect(upgraded.config.rules.structures['habitat-frame'].cost).toEqual(MOON_OUTPOST_STRUCTURE_COSTS['habitat-frame'])
    expect(upgraded.config.rules.structures['solar-array'].cost).toEqual(MOON_OUTPOST_STRUCTURE_COSTS['solar-array'])
    expect(upgradeSolarOutpostCosts(saved, 'player-outpost-moon')).toBe(saved)
    const coreSnapshot = JSON.stringify({ ...upgraded, landnamTerrain: { kind: 'solar', version: 1, bodyId: 'mars', zone: 'prime', seed: 7 } })
    const state = { id: 'solar:mars:prime', coreSnapshot, rover: { cargo: { 'iron-plate': 4, silica: 4, titanium: 2 } }, structures: [] } as unknown as Parameters<typeof outpostConstruction>[0]
    expect(outpostConstruction(state, 'prime').shortages).toEqual({ aluminium: 0, silicon: 0, nickel: 0 })
    expect(() => outpostConstruction(state, 'east')).toThrow('another landing site')
  })
})
