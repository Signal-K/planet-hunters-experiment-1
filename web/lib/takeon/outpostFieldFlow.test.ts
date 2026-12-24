import { readFileSync } from 'node:fs'
import * as engine from '@takeon/engine'
import { EventBus, Simulation, cloneBody, getBody, preloadCore, registerDem, type MissionState } from '@takeon/engine'
import { describe, expect, it } from 'vitest'
import { applyGuestParts, GuestSolarFieldSync } from './GuestSolarFieldSync'
import { applyMoonOutpostCosts, type SandboxEngine } from './sandbox'
import { assertSolarFieldRestored, writeSolarFieldIdentity } from './solarFieldIdentity'
import { planStructurePlacement } from './placeStructure'

const identity = { kind: 'solar', version: 1, bodyId: 'moon', zone: 'prime', seed: 12 } as const
const site = 'solar:moon:prime'
const kit = { aluminium: 4, silicon: 4, nickel: 2 }
type GuestField = MissionState & { landnamPartsRuns?: Record<string, unknown> }

async function moonSim(cargo: Record<string, number>, storage?: Storage) {
  const wasmBytes = readFileSync('public/takeon-engine/takeon-0.3.0-solar.1.wasm')
  await preloadCore({ wasmBytes })
  const body = cloneBody(getBody('moon')!)
  body.dem = 'test-outpost-flow'
  const size = 81
  registerDem(body.dem, {
    size, source: 'Moon outpost flow',
    heights: Array<number>(size * size).fill(0.5),
    surfaceMaterials: Array<number>(size * size).fill(110),
  })
  const reset = applyMoonOutpostCosts(engine as unknown as SandboxEngine)
  const base = new Simulation({ body, events: new EventBus(), seed: 12 })
  reset()
  const serialized = base.serialize()
  base.dispose()
  const cargoUsed = Object.values(cargo).reduce((sum, amount) => sum + amount, 0)
  const core = JSON.parse(serialized.coreSnapshot!)
  const seeded = {
    ...serialized,
    id: site,
    rover: { ...serialized.rover, cargo, cargoUsed },
    coreSnapshot: writeSolarFieldIdentity(JSON.stringify({
      ...core, rover: { ...core.rover, cargo, cargoUsed },
    }), identity),
  } as MissionState
  const sim = new Simulation({ body: cloneBody(getBody('moon')!), events: new EventBus(), resume: seeded })
  return { sim, seeded, storage }
}

function storageMock() {
  const store = new Map<string, string>()
  const storage: Storage = {
    get length() { return store.size }, clear: () => store.clear(), key: i => [...store.keys()][i] ?? null,
    getItem: k => store.get(k) ?? null, removeItem: k => { store.delete(k) }, setItem: (k, v) => { store.set(k, v) },
  }
  return storage
}

describe('real engine outpost flow', () => {
  it('reproduces the full-hold kit refusal, recovers with a real cache, then builds and powers the first habitat', async () => {
    const storage = storageMock()
    const guest = new GuestSolarFieldSync(storage)
    const { sim: initial, seeded } = await moonSim({ silica: 4, stone: 2 })
    const cloneMoon = () => { const next = cloneBody(getBody('moon')!); next.dem = 'test-outpost-flow'; return next }
    try {
      await guest.saveMission(seeded, 'Mule')
      // Regression: the site rover already holds 6 units, so the 10-unit kit cannot fit.
      expect(() => applyGuestParts(seeded, 'run-kit', kit)).toThrow('The landing-site rover does not have enough room for these parts')
      await expect(guest.receiveParts(site, 'run-kit', kit)).rejects.toThrow('enough room')
      const refused = await guest.loadMission(site)
      expect(refused?.rover.cargo).toEqual({ silica: 4, stone: 2 })
      expect((refused as GuestField | null)?.landnamPartsRuns?.['run:run-kit']).toBeUndefined()

      // Recovery: build a cache on the faced tile, deposit the 4 silica, then the kit fits exactly.
      const cache = initial.build('cache')
      expect(cache).toBeTruthy()
      expect(initial.rover.cargo).toEqual({ silica: 4 })
      const moved = initial.depositCargo()
      expect(moved).toBeGreaterThan(0)
      expect(initial.rover.cargo).toEqual({})
      expect(initial.rover.cargoUsed).toBe(0)
      // The cache accepts the old site cargo into the site depot; it is never destroyed.
      expect(initial.banked).toEqual({ silica: 4 })
      const afterCache = initial.serialize()
      await guest.saveMission({
        ...afterCache, id: site,
        coreSnapshot: writeSolarFieldIdentity(afterCache.coreSnapshot!, identity),
      } as MissionState, 'Mule')
      await guest.receiveParts(site, 'run-kit', kit)
      const loaded = (await guest.loadMission(site)) as GuestField
      expect(loaded.rover.cargo).toEqual({ 'iron-plate': 4, silica: 4, titanium: 2 })
      expect(loaded.rover.cargoUsed).toBe(10)
      expect(loaded.landnamPartsRuns?.['run:run-kit']).toEqual(kit)
      expect(loaded.structures.some(part => part.type === 'cache')).toBe(true)
      await guest.receiveParts(site, 'run-kit', kit)
      expect((await guest.loadMission(site))?.rover.cargoUsed).toBe(10)
      await expect(guest.receiveParts(site, 'run-kit-2', kit)).rejects.toThrow('enough room')
      await expect(guest.receiveParts('solar:mars:prime', 'run-kit', kit)).rejects.toThrow('not ready')

      // Resume the real engine from the saved field and run the automatic build order.
      const field = new Simulation({ body: cloneMoon(), events: new EventBus(), resume: loaded })
      try {
        expect(field.build('habitat-frame')).toBeFalsy()
        expect(field.craft('glass')).toBe(true)
        expect(field.rover.cargo).toEqual({ 'iron-plate': 4, silica: 2, titanium: 2, glass: 1 })
        const world = () => ({
          inBounds: (x: number, y: number) => field.world.inBounds(x, y),
          isSolid: (x: number, y: number) => field.world.isSolid(x, y),
          height: (x: number, y: number) => field.world.height(x, y),
        })
        const planFor = (type: string) => planStructurePlacement({
          type, structures: field.structures,
          rover: { pos: field.rover.pos, facing: field.rover.facing as 0 | 1 | 2 | 3 },
          world: world(),
        })
        const autoPlace = (type: string) => {
          for (let attempt = 0; attempt < 5; attempt++) {
            const built = field.build(type)
            if (built) return built
            const plan = planFor(type)
            if (!plan.reachable || plan.path.length === 0) return null
            expect(field.move(plan.path[0])).toBeTruthy()
            for (let i = 0; i < 8 && field.rover.moveFrom; i++) field.tick()
            expect(field.rover.moveFrom).toBeNull()
          }
          return null
        }

        // The cache blocks the first faced tile, so the planner turns the rover before placing the foundation.
        const framePlan = planFor('habitat-frame')
        expect(framePlan.reachable).toBe(true)
        expect(framePlan.path[0]).toBe(1)
        const frame = autoPlace('habitat-frame')
        expect(frame?.type).toBe('habitat-frame')
        expect(frame?.pos).toEqual(framePlan.tile)
        expect(field.rover.cargo).toEqual({ 'iron-plate': 2, silica: 2, titanium: 1 })

        // Building the solar array on the occupied foundation tile fails without a charge.
        expect(field.build('solar-array')).toBeFalsy()
        expect(field.structures.some(part => part.type === 'solar-array')).toBe(false)
        expect(field.rover.cargo).toEqual({ 'iron-plate': 2, silica: 2, titanium: 1 })
        const framePos = { ...frame!.pos }
        const solarPlan = planFor('solar-array')
        expect(solarPlan.reachable).toBe(true)
        expect(solarPlan.path.length).toBeGreaterThan(0)
        expect(Math.max(Math.abs(solarPlan.tile.x - framePos.x), Math.abs(solarPlan.tile.y - framePos.y))).toBeLessThanOrEqual(5)
        const beforeSolar = { ...field.rover.pos }
        const solar = autoPlace('solar-array')
        expect(solar?.type).toBe('solar-array')
        expect(solar?.pos).toEqual(solarPlan.tile)
        expect(field.rover.pos).not.toEqual(beforeSolar)
        expect(field.rover.cargo).toEqual({ titanium: 1 })
        expect(field.rover.cargoUsed).toBe(1)
        expect(field.structures.filter(part => part.type === 'solar-array')).toHaveLength(1)

        // Daylight powers the foundation and the engine advances it to a habitat without more parts.
        let habitat = field.structures.find(part => part.id === frame!.id)
        let ticks = 0
        while (habitat?.type === 'habitat-frame' && ticks < 500) { field.tick(); ticks++; habitat = field.structures.find(part => part.id === frame!.id) }
        expect(ticks).toBeGreaterThan(0)
        expect(ticks).toBeLessThan(500)
        expect(habitat?.type).toBe('habitat')
        expect(field.structures.some(part => part.type === 'solar-array')).toBe(true)
        expect(field.rover.cargo).toEqual({ titanium: 1 })
        expect(field.rover.cargoUsed).toBe(1)

        // Persist and reload: the habitat, solar array, cache cargo and receipt all survive, with no re-charge.
        const finished = field.serialize()
        const savedState = {
          ...finished, id: site,
          coreSnapshot: writeSolarFieldIdentity(finished.coreSnapshot!, identity),
          landnamPartsRuns: loaded.landnamPartsRuns,
        } as MissionState
        await guest.saveMission(savedState, 'Mule')
        const reloaded = (await guest.loadMission(site))!
        expect(reloaded.rover.cargo).toEqual({ titanium: 1 })
        expect(reloaded.structures.some(part => part.type === 'cache')).toBe(true)
        expect((reloaded as GuestField).landnamPartsRuns?.['run:run-kit']).toEqual(kit)
        expect(await guest.recoverParts(site, 'run-kit', kit)).toEqual(kit)
        const restored = new Simulation({ body: cloneMoon(), events: new EventBus(), resume: reloaded })
        try {
          const state = restored.serialize()
          assertSolarFieldRestored(reloaded.coreSnapshot!, state.coreSnapshot)
          expect(restored.structures.some(part => part.type === 'habitat')).toBe(true)
          expect(restored.structures.filter(part => part.type === 'solar-array')).toHaveLength(1)
          expect(restored.rover.cargo).toEqual({ titanium: 1 })
          expect(restored.banked).toEqual({ silica: 4 })
        } finally { restored.dispose() }
      } finally { field.dispose() }
    } finally { initial.dispose() }
  })
})

it('recovers a minimal operational layout only for an exact visited surveyed outpost; it survives reload without stock or grants', async () => {
  const {recoverOperationalLayout,canRecoverOutpost}=await import('./recoverOutpost')
  const {DEFAULT_STATE}=await import('@/lib/game-state')
  const {adoptFieldRover}=await import('@/lib/systems/IdleClientMining')
  const player={...DEFAULT_STATE.player,chartedBodies:{moon:{chartedAt:1,researchXpAwarded:12}},landedSites:{moon:{zone:'prime' as const,landedAt:2}},outposts:{[site]:{targetId:'moon',zone:'prime' as const,builtAt:3}},francs:22_500_000}
  expect(canRecoverOutpost(player,site)).toBe(true)
  expect(canRecoverOutpost({...player,landedSites:{}},site)).toBe(false)
  expect(canRecoverOutpost(player,'solar:moon:east')).toBe(false)
  const {sim}=await moonSim({})
  const storage=storageMock(), adapter=new GuestSolarFieldSync(storage)
  try {
    recoverOperationalLayout(sim,site)
    recoverOperationalLayout(sim,site)
    const saved=sim.serialize()
    expect(saved.structures.filter(s=>s.type==='habitat')).toHaveLength(1)
    expect(saved.structures.filter(s=>s.type==='solar-array')).toHaveLength(1)
    expect(saved.rover.cargo).toEqual({})
    await adapter.saveMission({...saved,id:site,coreSnapshot:writeSolarFieldIdentity(saved.coreSnapshot!,identity)},'Mule')
    const field=await new GuestSolarFieldSync(storage).loadMission(site)
    const state={...DEFAULT_STATE,player}
    const adopted=adoptFieldRover(state,site,field,10)
    expect(adopted.player.miningSettlements?.[site]?.roverId).toBe('field-rover:'+site)
    expect(adopted.player.francs).toBe(player.francs)
    expect(adopted.player.stash).toEqual(player.stash)
    expect(adopted.player.missionsDone).toBe(player.missionsDone)
    const restored=new Simulation({body:cloneBody(getBody('moon')!),events:new EventBus(),resume:field!})
    try {expect(restored.structures.some(s=>s.type==='habitat')).toBe(true);expect(restored.rover.cargo).toEqual({})}finally{restored.dispose()}
  }finally{sim.dispose()}
})
