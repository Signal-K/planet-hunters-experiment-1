// @vitest-environment jsdom
import { act, type ComponentProps, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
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
