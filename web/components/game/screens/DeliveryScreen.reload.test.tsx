// @vitest-environment jsdom
import { act, type ComponentProps, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { FIRST_OUTPOST_CLIENT_GRANT, FIRST_OUTPOST_CLIENT_GRANT_ID, withFirstOutpostPlaced } from '@/lib/progression/playerOutpost'
import type { MissionState } from '@takeon/engine'
import { GuestSolarFieldSync, guestDeliveryRunId } from '@/lib/takeon/GuestSolarFieldSync'
import { applyDeliveryUnloadComplete, applyPartsStored } from '@/lib/systems/DeliverySystem'
import { DEFAULT_STATE, normalizeAndRepair } from '@/lib/game-state'
import type { GameState } from '@/lib/game-types'
import DeliveryScreen from './DeliveryScreen'

vi.mock('@/lib/stage-guest', () => ({ isStageGuestAllowedOnCurrentHost: () => true }))
vi.mock('@/components/ui/useHelp', () => ({ useHelp: () => ({}) }))
vi.mock('./PlayerOutpostField', () => ({ default: () => null }))
vi.mock('@/components/layout/frame/SceneFrame', () => ({
  default: (p: { status: ReactNode; actions: ReactNode; children: ReactNode }) => <>{p.status}{p.actions}{p.children}</>,
}))
vi.mock('@/components/takeon/TakeOnMount', async () => {
  const { useEffect, useImperativeHandle } = await import('react')
  return { default: (p: { ref: React.Ref<unknown>; onReady: () => void }) => {
    useEffect(p.onReady, [p.onReady])
    useImperativeHandle(p.ref, () => ({ saveNow: async () => ({}), stopSaving: async () => {} }))
    return null
  } }
})

it('restores Return rover after a dump, including when the flight save still says the ship has four silicon', async () => {
  const missionId = 'self-plan-moon-parts', site = 'solar:moon:prime'
  const plan = { id: missionId, targetId: 'moon', zone: 'prime', mineral: 'silicon', amount: 4, work: 'deliver', createdAt: 1 } as const
  const mission = { id: missionId, targetId: 'moon', customPlan: plan, payout: { francs: 0 } } as ComponentProps<typeof DeliveryScreen>['mission']
  const identity = { kind: 'solar', version: 1, bodyId: 'moon', zone: 'prime', seed: 12 }
  const field = new GuestSolarFieldSync(localStorage)
  await field.saveMission({ id: site, rover: { spec: { name: 'Mule' }, cargo: {}, cargoUsed: 0, stats: { cargoCapacity: 8 } },
    coreSnapshot: JSON.stringify({ landnamTerrain: identity, rover: { cargo: {}, cargoUsed: 0 }, config: { body: {
      coreDEM: { size: 2, heights: [0, 0, 0, 0], surfaceMaterials: [110, 110, 110, 110] },
    } } }),
  } as unknown as MissionState, 'Mule')
  const before: GameState = { ...DEFAULT_STATE, screen: 'delivery', missionId, targetId: 'moon', deliveryTargetId: 'moon', lastCargo: { silicon: 4 },
    player: { ...DEFAULT_STATE.player, activeMission: { id: missionId, label: 'Moon', mission }, missionPhase: 'delivery', headingToDelivery: true, deliveryUnloadStartedAt: 1234 } }
  let state = before
  const runId = guestDeliveryRunId(undefined, missionId, 1234)
  const host = document.createElement('div')
  let root = createRoot(host)
  const mount = async () => {
    await act(async () => root.render(<DeliveryScreen scene={{} as ComponentProps<typeof DeliveryScreen>['scene']} mission={mission}
      target={{ id: 'moon', name: 'Moon' } as ComponentProps<typeof DeliveryScreen>['target']} minerals={{}} cargo={state.lastCargo!}
      useTakeonDropoff stageGuestMode solarSiteId={site} runId={runId} startedAt={1234} storedCargo={state.player.deliveryReceipts?.[runId]?.cargo}
      onPartsStored={(id, cargo) => { state = applyPartsStored(state, id, cargo) }} onComplete={() => {}} onBack={() => {}} />))
  }
  await mount()
  const dump = host.querySelector<HTMLButtonElement>('[data-testid="delivery-dump-cargo"]')!
  expect(dump.disabled).toBe(false)
  await act(async () => dump.click())
  expect(state.lastCargo).toEqual({})
  expect(state.deliveredCargo).toEqual({ silicon: 4 })
  const checkpoint = JSON.stringify(state)
  for (const flight of [JSON.stringify(before), checkpoint]) {
    await act(async () => root.unmount())
    root = createRoot(host)
    state = normalizeAndRepair(JSON.parse(flight))
    await mount()
    expect(host.querySelector('[data-testid="delivery-dump-cargo"]')).toBeNull()
    expect(host.querySelector('[data-testid="delivery-return-rover"]')).toBeTruthy()
    expect(host.textContent).toContain('Ship hold empty.')
    expect(state.screen).toBe('delivery')
    expect(state.lastCargo).toEqual({})
    expect((await field.loadMission(site))?.rover.cargo).toEqual({ silica: 4 })
    const returning = applyDeliveryUnloadComplete(state, 2000)
    expect(returning.screen).toBe('flight')
    expect(returning.deliveredCargo).toEqual({ silicon: 4 })
    expect(Object.keys(returning.player.deliveryReceipts!)).toEqual([runId])
  }
  await act(async () => root.unmount())
})

it.each([false, true])('recovers an interrupted completed outpost from real stored receipt and field (account gate saved=%s)', async accountGateSaved => {
  vi.useFakeTimers()
  localStorage.clear()
  const site = 'solar:mars:prime', missionId = 'self-plan-mars-kit'
  const plan = { id: missionId, targetId: 'mars', zone: 'prime', mineral: 'aluminium', amount: 4, work: 'deliver', createdAt: 1, outpostKit: true } as const
  const kit = { aluminium: 4, silicon: 4, nickel: 2 }
  const mission = { id: missionId, targetId: 'mars', customPlan: plan, payout: { francs: 0 }, requires: { minerals: kit } } as unknown as ComponentProps<typeof DeliveryScreen>['mission']
  const field = new GuestSolarFieldSync(localStorage)
  const identity = { kind: 'solar', version: 1, bodyId: 'mars', zone: 'prime', seed: 12 }
  await field.saveMission({ id: site, rover: { spec: { name: 'Mule' }, cargo: {}, cargoUsed: 0, stats: { cargoCapacity: 10 } },
    structures: [], coreSnapshot: JSON.stringify({ landnamTerrain: identity, rover: { cargo: {}, cargoUsed: 0 }, config: { body: {
      coreDEM: { size: 2, heights: [0, 0, 0, 0], surfaceMaterials: [110, 110, 110, 110] },
    } } }),
  } as unknown as MissionState, 'Mule')
  const runId = guestDeliveryRunId(undefined, missionId, 1234)
  await field.receiveParts(site, runId, kit)
  const stocked = (await field.loadMission(site))!
  const cargo = { titanium: 1 }
  await field.saveMission({ ...stocked,
    structures: [{ id: 'habitat-1', type: 'habitat', pos: { x: 10, y: 10 } }],
    rover: { ...stocked.rover, cargo, cargoUsed: 1 },
    coreSnapshot: JSON.stringify({ ...JSON.parse(stocked.coreSnapshot!), rover: { cargo, cargoUsed: 1 } }),
  } as unknown as MissionState, 'Mule')
  const before: GameState = { ...DEFAULT_STATE, screen: 'delivery', missionId, targetId: 'mars', deliveryTargetId: 'mars', lastCargo: kit,
    player: { ...DEFAULT_STATE.player, activeMission: { id: missionId, label: 'Mars', mission }, missionPhase: 'delivery', headingToDelivery: true, deliveryUnloadStartedAt: 1234 } }
  const verified = withFirstOutpostPlaced(applyPartsStored(before, runId, kit), { targetId: 'mars', zone: 'prime' }, 1235)
  const checkpoint = JSON.stringify(accountGateSaved ? verified : applyPartsStored(before, runId, kit))
  let state = normalizeAndRepair(JSON.parse(checkpoint))
  const host = document.createElement('div')
  const root = createRoot(host)
  let calls = 0
  const confirmPersisted = vi.fn(async (outpost: { targetId: string; zone: 'prime' }) => {
    expect(outpost).toEqual({ targetId: 'mars', zone: 'prime' })
    expect((await field.loadMission(site))?.structures.some(structure => structure.type === 'habitat')).toBe(true)
    state = withFirstOutpostPlaced(state, outpost, 1235)
    return true
  })
  const render = async () => {
    await act(async () => root.render(<DeliveryScreen scene={{} as ComponentProps<typeof DeliveryScreen>['scene']} mission={mission}
      target={{ id: 'mars', name: 'Mars' } as ComponentProps<typeof DeliveryScreen>['target']} minerals={{}} cargo={state.lastCargo!}
      useTakeonDropoff stageGuestMode solarSiteId={site} runId={runId} startedAt={1234} storedCargo={state.player.deliveryReceipts?.[runId]?.cargo}
      solarPartsComplete siteHabitatVerified={!!state.player.outposts?.[site]}
      onConfirmPersistedHabitat={confirmPersisted as ComponentProps<typeof DeliveryScreen>['onConfirmPersistedHabitat']}
      onPartsStored={(id, received) => { state = applyPartsStored(state, id, received) }}
      onComplete={() => { calls++; state = applyDeliveryUnloadComplete(state, 5000, 2000) }} onBack={() => {}} />))
  }
  try {
    await render()
    expect(host.querySelector('[data-testid="delivery-auto-return"]')?.textContent).toContain('Outpost saved')
    expect(host.querySelector('[data-testid="delivery-return-rover"]')).toBeNull()
    expect(host.querySelector('[data-testid="delivery-dump-cargo"]')).toBeNull()
    // A rerender replaces the callback while the handoff is armed; it must not
    // cancel the only timer. The completed transition remains idempotent.
    await act(async () => vi.advanceTimersByTimeAsync(150))
    await render()
    await act(async () => vi.advanceTimersByTimeAsync(400))
    expect(calls).toBe(1)
    expect(confirmPersisted).toHaveBeenCalledTimes(accountGateSaved ? 0 : 1)
    expect(state.screen).toBe('flight')
    expect(state.player.returningToEarth).toBe(true)
    expect(state.player.transitStartedAt).toBe(2000)
    expect(state.deliveredCargo).toEqual(kit)
    expect(state.lastCargo).toEqual({})
    expect(Object.keys(state.player.deliveryReceipts!)).toEqual([runId])
    expect((await field.loadMission(site))?.rover.cargo).toEqual(cargo)
    expect(await field.recoverParts(site, runId, kit)).toEqual(kit)
    expect(state.player.francs).toBe(before.player.francs + FIRST_OUTPOST_CLIENT_GRANT)
    expect(state.syncLedger?.grants?.[FIRST_OUTPOST_CLIENT_GRANT_ID]).toBeTruthy()
    expect(applyDeliveryUnloadComplete(state, 6000, 3000)).toBe(state)
    expect(withFirstOutpostPlaced(state, { targetId: 'mars', zone: 'prime' }).player.francs).toBe(state.player.francs)
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(calls).toBe(1)
  } finally {
    await act(async () => root.unmount())
    vi.useRealTimers()
  }
})
