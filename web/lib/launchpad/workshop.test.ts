import { describe, expect, it } from 'vitest'
import { resolvePreset } from '@/lib/devPresets'
import { validateBuild } from '@/lib/data/parts'
import { TARGETS } from '@/lib/data'
import { loadoutBonuses } from './rocketBuilder'
import { DEFAULT_STATE, normalizeAndRepair, mergeRemoteState } from '@/lib/game-state'
import { applyConfirmShipCustomizerBuild } from '@/lib/systems/EconomySystem'
import { BUILDER_SLOTS, installSlot, rocketBuilderStats } from './rocketBuilder'
import { STARTER_ACCENTS, accentGradient, locationPalette, locationColourCount, accentColour, earnedRocketParts, sanitizeLivery, workshopParts } from './workshop'

describe('rocket workshop', () => {
  it('unlocks the lander at the post-flyby milestone and fits it through the workshop purchase path', () => {
    const state = structuredClone(DEFAULT_STATE)
    state.player.missionsDone = 2
    state.player.francs = 10_000_000
    const slot = BUILDER_SLOTS.find(candidate => candidate.id === 'lander')!
    expect(workshopParts(slot, state.player).map(part => part.id)).toContain('lander-module-t1')
    const result = applyConfirmShipCustomizerBuild(state, installSlot({}, slot, 'lander-module-t1'), {})
    expect(result.ok).toBe(true)
    expect(result.state.player.shipCustomizerParts?.lander).toBe('lander-module-t1')
    expect(result.state.player.francs).toBe(4_500_000)
  })
  it('clears the fixture mission limits with the earned parts and opens without a selected mission', () => {
    const fixture = resolvePreset('ui-rocket-workshop')!
    const mission = fixture.player!.dailyClientPool!.missions[0]
    const target = TARGETS.find(target => target.id === mission.targetId)!
    const rocket = fixture.rocket!
    expect(validateBuild({ mission, target, rocket }).holds?.map(hold => hold.kind)).toEqual(['orbit', 'cargo', 'drill'])
    const loadout = { engine: 'fusion-thruster-t2', payload: 'storage-silo-t2', 'mining-laser': 'ringed-laser-t3' }
    expect(validateBuild({ mission, target, rocket, loadoutBonus: loadoutBonuses(loadout) }).ok).toBe(true)
    expect(normalizeAndRepair({ ...structuredClone(DEFAULT_STATE), screen: 'rocket-workshop' as never }).screen).toBe('hangar')
  })
  it('keeps previously stored research parts free to fit below their mission unlock', () => {
    const state = structuredClone(DEFAULT_STATE)
    state.player.researchRocketParts = ['storage-silo-t2']
    expect(workshopParts(BUILDER_SLOTS[2], state.player).map(part => part.id)).toContain('storage-silo-t2')
    const fitted = applyConfirmShipCustomizerBuild(state, installSlot({}, BUILDER_SLOTS[2], 'storage-silo-t2'), {})
    expect(fitted.ok).toBe(true)
    expect(fitted.state.player.francs).toBe(state.player.francs)
    expect(rocketBuilderStats(state.rocket, fitted.state.player.shipCustomizerParts ?? {}).capacity).toBe(8)
    expect(earnedRocketParts(normalizeAndRepair(JSON.parse(JSON.stringify(fitted.state))).player)).toContain('storage-silo-t2')
  })
  it('never refunds free parts or trusts a forged previous loadout; rejects wrong slots and locked parts', () => {
    const state = structuredClone(DEFAULT_STATE)
    state.player.francs = 0
    state.player.researchRocketParts = ['storage-silo-t2']
    state.player.shipCustomizerParts = { payload: 'storage-silo-t2' }
    expect(applyConfirmShipCustomizerBuild(state, {}, { payload: 'storage-silo-t5' }).state.player.francs).toBe(0)
    expect(applyConfirmShipCustomizerBuild(state, { engine: 'storage-silo-t2' }, {}).ok).toBe(false)
    expect(applyConfirmShipCustomizerBuild(state, { engine: 'antimatter-thruster-t5' }, {}).ok).toBe(false)
    expect(applyConfirmShipCustomizerBuild(state, { engine: 'ion-thruster-t1' }, { engine: 'antimatter-thruster-t5' }).ok).toBe(false)
  })
  it('keeps explicitly earned parts and newer livery through stale saves', () => {
    const local = structuredClone(DEFAULT_STATE)
    local.player.researchRocketParts = ['storage-silo-t2']
    local.player.badges = { 'community-research-2026-11-09': { eventId: 'community-research-2026-11-09', tier: 'gold', earnedAt: 100 } }
    local.player.rocketLivery = { hull: 'blue', trim: 'cream', decal: 'star', updatedAt: 200 }
    const remote = structuredClone(DEFAULT_STATE)
    remote.player.rocketLivery = { hull: 'ink', trim: 'cyan', decal: 'orbit', updatedAt: 100 }
    const merged = mergeRemoteState(local, remote)
    expect(earnedRocketParts(merged.player)).toEqual(['storage-silo-t2'])
    expect(merged.player.rocketLivery).toEqual(local.player.rocketLivery)
    expect(normalizeAndRepair(JSON.parse(JSON.stringify(merged))).player.rocketLivery).toEqual(local.player.rocketLivery)
    expect(sanitizeLivery({ hull: 'bad' as 'blue', updatedAt: NaN })).toMatchObject({ hull: 'cream', updatedAt: 0 })
  })
})

describe('agency colours', () => {
  const mars = TARGETS.find(t => t.id === 'mars')!
  it('starts with 16 colours and keeps all location colours locked before exploration', () => {
    expect(Object.keys(STARTER_ACCENTS)).toHaveLength(16)
    expect(locationPalette(mars)).toHaveLength(5)
    expect(locationColourCount({}, 'mars')).toBe(0)
    expect(accentColour({agencyAccent:{id:'mars:4',updatedAt:1}}, [mars])).toBe(STARTER_ACCENTS.blue)
  })
  it('awards colours for a scan and mission milestones, including existing mission history', () => {
    expect(locationColourCount({chartedBodies:{mars:{chartedAt:1,researchXpAwarded:12}}}, 'mars')).toBe(1)
    for (const [missions, count] of [[1,2],[2,2],[3,3],[5,4],[10,5]]) expect(locationColourCount({locationColourMissions:{mars:missions}}, 'mars')).toBe(count)
    const completedMissions = [{id:'run',runId:'one',title:'Mars',targetId:'mars',completedAt:1}]
    expect(locationColourCount({completedMissions:[...completedMissions,...completedMissions]}, 'mars')).toBe(2)
    expect(accentColour({agencyAccent:{id:'mars:4',updatedAt:1},locationColourMissions:{mars:10}}, [mars])).toBe(locationPalette(mars)[4])
  })
  it('preserves newer choices and earned progress through a stale save and reload', () => {
    const local = structuredClone(DEFAULT_STATE), remote = structuredClone(DEFAULT_STATE)
    local.player.agencyAccent = {id:'mars:2',updatedAt:200}
    local.player.locationColourMissions = {mars:5}
    local.player.earthBiomeChosenAt = 100
    remote.player.agencyAccent = {id:'rust',updatedAt:100}
    remote.player.locationColourMissions = {mars:1,venus:3}
    const merged = normalizeAndRepair(mergeRemoteState(local,remote))
    expect(merged.player.agencyAccent).toEqual(local.player.agencyAccent)
    expect(merged.player.locationColourMissions).toEqual({mars:5,venus:3})
    expect(merged.player.earthBiomeChosenAt).toBe(100)
  })
})

it('only equips a full location gradient after earning all five colours', () => {
  const mars = TARGETS.find(t => t.id === 'mars')!
  const agencyAccent = {id:'mars:gradient',updatedAt:1}
  expect(accentGradient({agencyAccent,locationColourMissions:{mars:5}},[mars])).toEqual([])
  expect(accentGradient({agencyAccent,locationColourMissions:{mars:10}},[mars])).toEqual(locationPalette(mars))
})
