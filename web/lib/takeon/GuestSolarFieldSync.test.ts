import type { MissionState } from '@takeon/engine'
import { describe, expect, it } from 'vitest'
import { applyGuestParts, guestDeliveryRunId, GuestSolarFieldSync } from './GuestSolarFieldSync'

const state = {
  id: 'solar:moon:east',
  rover: { spec: { name: 'Mule' }, cargo: {}, cargoUsed: 0, stats: { cargoCapacity: 8 } },
  coreSnapshot: JSON.stringify({
    landnamTerrain: { kind: 'solar', version: 1, bodyId: 'moon', zone: 'east', seed: 42 },
    config: { body: { coreDEM: { size: 2, heights: [1, 2, 3, 4], surfaceMaterials: [1, 2, 3, 4] } } },
    rover: { cargo: {}, cargoUsed: 0 },
  }),
} as unknown as MissionState

describe('guest solar construction deliveries', () => {
  it('keeps the same site, saves both rover holds and does not credit a retried run twice', async () => {
    const data = new Map<string, string>()
    const storage: Storage = {
      get length() { return data.size },
      clear: () => data.clear(),
      key: n => [...data.keys()][n] ?? null,
      removeItem: k => { data.delete(k) },
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => data.set(k, v),
    }
    const first = new GuestSolarFieldSync(storage)
    await first.saveMission(state, 'Mule')
    await first.receiveParts(state.id, 'run-1', { silicon: 4 })
    const reopened = new GuestSolarFieldSync(storage)
    const saved = await reopened.loadMission(state.id)
    expect(saved?.rover.cargo).toEqual({ silica: 4 })
    expect(JSON.parse(saved!.coreSnapshot!).rover).toMatchObject({ cargo: { silica: 4 }, cargoUsed: 4 })
    expect(await reopened.recoverParts(state.id, 'run-1', { silicon: 4 })).toEqual({ silicon: 4 })
    // The parked staging build stored a boolean receipt. Its flight plan
    // still fixes the manifest, even after the pilot has used the rover.
    await reopened.saveMission({ ...saved!, landnamPartsRuns: { 'run:run-1': true } }, 'Mule')
    expect(await reopened.recoverParts(state.id, 'run-1', { silicon: 4 })).toEqual({ silicon: 4 })
    // The engine does not know about the host receipt when saving a new snapshot.
    await reopened.saveMission({ ...state, rover: saved!.rover, coreSnapshot: saved!.coreSnapshot }, 'Mule')
    await reopened.receiveParts(state.id, 'run-1', { silicon: 4 })
    expect((await first.loadMission(state.id))?.rover.cargoUsed).toBe(4)
    expect([...data.keys()]).toEqual([expect.stringMatching(/^landnam-stage-guest-solar-v1:/)])
  })

  it('preserves existing run receipts and distinguishes repeat flights of the same plan', () => {
    expect(guestDeliveryRunId('run-1', 'self-plan-test', 1000)).toBe('run-1')
    expect(guestDeliveryRunId(undefined, 'self-plan-test', 2000)).not.toBe(guestDeliveryRunId(undefined, 'self-plan-test', 1000))
    expect(() => guestDeliveryRunId(undefined, 'self-plan-test')).toThrow('not saved yet')
  })

  it('accepts the multi-part outpost kit and checks the combined hold', () => {
    const kit = { aluminium: 4, silicon: 4, nickel: 2 }
    const roomy = { ...state, rover: { ...state.rover, stats: { cargoCapacity: 12 } } } as unknown as MissionState
    const updated = applyGuestParts(roomy, 'run-kit', kit)
    expect(updated.rover.cargo).toEqual({ 'iron-plate': 4, silica: 4, titanium: 2 })
    expect(updated.rover.cargoUsed).toBe(10)
    expect(JSON.parse(updated.coreSnapshot!).rover).toMatchObject({ cargo: { 'iron-plate': 4, silica: 4, titanium: 2 }, cargoUsed: 10 })
    expect(() => applyGuestParts({ ...roomy, rover: { ...roomy.rover, stats: { ...roomy.rover.stats, cargoCapacity: 9 } } }, 'run-small', kit)).toThrow('enough room')
    expect(() => applyGuestParts(state, 'run-unknown', { aluminium: 1, gold: 1 })).toThrow('Invalid construction cargo')
    expect(() => applyGuestParts(state, 'run-empty', {})).toThrow('at least one')
  })

  it('does not change a mismatched site or a full hold', () => {
    expect(() => applyGuestParts({ ...state, id: 'solar:mars:east' }, 'run-2', { silicon: 4 })).toThrow('landing site')
    expect(() => applyGuestParts(state, 'run-2', { silicon: 9 })).toThrow('enough room')
    expect(state.rover.cargo).toEqual({})
  })
})
