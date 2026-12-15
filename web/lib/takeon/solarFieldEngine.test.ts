import { readFileSync } from 'node:fs'
import * as engine from '@takeon/engine'
import { applyMoonOutpostCosts, type SandboxEngine } from './sandbox'
import { moonConstruction } from './moonConstruction'
import { EventBus, Simulation, cloneBody, getBody, preloadCore, registerDem } from '@takeon/engine'
import { expect, it } from 'vitest'
import { guestDeliveryRunId, GuestSolarFieldSync } from './GuestSolarFieldSync'
import { assertSolarFieldRestored, writeSolarFieldIdentity } from './solarFieldIdentity'

it('restores Moon prime surface voxels, a mined column and one four-silicon guest receipt', async () => {
  const wasmBytes = readFileSync('public/takeon-engine/takeon-0.3.0-solar.1.wasm')
  await preloadCore({ wasmBytes })
  const body = cloneBody(getBody('moon')!)
  body.dem = 'test-moon-prime'
  const size = 81
  const grid = {
    size, source: 'Moon regression', heights: Array<number>(size * size).fill(0.5),
    surfaceMaterials: Array.from({ length: size * size }, (_, i) => i % size < size / 2 ? 110 : 119),
  }
  registerDem(body.dem, grid)
  const reset = applyMoonOutpostCosts(engine as unknown as SandboxEngine)
  const sim = new Simulation({ body, events: new EventBus(), seed: 12 })
  reset()
  const fieldId = 'solar:moon:prime'
  const identity = { kind: 'solar', version: 1, bodyId: 'moon', zone: 'prime', seed: 12 } as const
  const store = new Map<string, string>()
  const storage: Storage = {
    get length() { return store.size }, clear: () => store.clear(), key: i => [...store.keys()][i] ?? null,
    getItem: k => store.get(k) ?? null, removeItem: k => { store.delete(k) }, setItem: (k, v) => { store.set(k, v) },
  }
  const guest = new GuestSolarFieldSync(storage)
  try {
    const edge = sim.world.size - 1
    expect(sim.world.surfaceMaterial(0, 0)).toBe(110)
    expect(sim.world.surfaceMaterial(edge, edge)).toBe(119)
    expect(sim.world.mineTop(0, 0)).toBe(110)
    const minedHeight = sim.world.height(0, 0)
    const saved = sim.serialize()
    const marked = writeSolarFieldIdentity(saved.coreSnapshot!, identity)
    expect(JSON.parse(marked).config.body.coreDEM.surfaceMaterials).toEqual(grid.surfaceMaterials)
    await guest.saveMission({ ...saved, id: fieldId, coreSnapshot: marked }, 'Mule')
    const flight = { missionId: 'self-plan-moon-parts', deliveryUnloadStartedAt: 1893456000000 }
    await guest.receiveParts(fieldId, guestDeliveryRunId(undefined, flight.missionId, flight.deliveryUnloadStartedAt), { silicon: 4 })
    const reopened = new GuestSolarFieldSync(storage)
    const delivered = (await reopened.loadMission(fieldId))!
    const restored = new Simulation({ body: cloneBody(getBody('moon')!), events: new EventBus(), resume: delivered })
    try {
      const state = restored.serialize()
      assertSolarFieldRestored(delivered.coreSnapshot!, state.coreSnapshot)
      expect(restored.world.height(0, 0)).toBe(minedHeight)
      expect(restored.world.surfaceMaterial(edge, edge)).toBe(119)
      expect(restored.rover.pos).toEqual(sim.rover.pos)
      expect(restored.rover.cargo).toEqual({ silica: 4 })
      await reopened.saveMission({ ...state, coreSnapshot: writeSolarFieldIdentity(state.coreSnapshot!, identity) }, 'Mule')
      const resumed = JSON.parse(JSON.stringify(flight)) as typeof flight
      await reopened.receiveParts(fieldId, guestDeliveryRunId(undefined, resumed.missionId, resumed.deliveryUnloadStartedAt), { silicon: 4 })
      expect((await reopened.loadMission(fieldId))!.rover.cargoUsed).toBe(4)
      const short = (await reopened.loadMission(fieldId))!
      expect(moonConstruction(short, 'prime').shortages).toEqual({ aluminium: 2, silicon: 0, nickel: 1 })
      expect(() => moonConstruction(short, 'east')).toThrow('another landing site')
      await reopened.receiveParts(fieldId, 'flight-aluminium', { aluminium: 4 })
      await reopened.receiveParts(fieldId, 'flight-nickel', { nickel: 2 })
      const supplied = (await reopened.loadMission(fieldId))!
      expect(moonConstruction(supplied, 'prime').shortages).toEqual({ aluminium: 0, silicon: 0, nickel: 0 })
      const building = new Simulation({ body, events: new EventBus(), resume: supplied })
      try {
        expect(building.build('habitat-frame')).toBeFalsy()
        expect(building.craft('glass')).toBe(true)
        expect(building.build('habitat-frame')).toBeTruthy()
        const frame = building.serialize()
        await reopened.saveMission({ ...frame, coreSnapshot: writeSolarFieldIdentity(frame.coreSnapshot!, identity) }, 'Mule')
        await reopened.receiveParts(fieldId, 'flight-aluminium', { aluminium: 4 })
        const reopenedFrame = moonConstruction(await reopened.loadMission(fieldId), 'prime')
        expect(reopenedFrame.frame).toBe(true)
        expect(reopenedFrame.plates).toBe(2)
        expect(reopenedFrame.titanium).toBe(1)
      } finally { building.dispose() }

    } finally { restored.dispose() }
  } finally { sim.dispose() }
})
