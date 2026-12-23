import { describe, expect, it } from 'vitest'
import { ROCKET_MODELS, TARGETS } from '@/lib/data'
import { PARTS } from '@/lib/data/parts'
import { rocketConfigForModel } from '@/lib/data/rockets'
import type { Mission } from '@/lib/data'
import { DEFAULT_STATE } from '@/lib/game-state'
import type { GameState, StagedRocket } from '@/lib/game-types'
import { reaimStagedRocket, reassignCompatibleStagedRocket, stagedRocketSupportsMission } from './stage-reuse'

const STAGED_ROCKET_FIXTURE: StagedRocket = {
  id: 'fixture-rocket',
  rocketId: 'explorer',
  rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
  location: 'launchpad',
  source: 'company',
  missionId: 'fixture-mission',
  targetId: 'moon',
  payload: null,
  loadout: {},
  stage: 'stack',
}

const explorer = ROCKET_MODELS.find(model => model.id === 'explorer')!
const moon = TARGETS.find(target => target.id === 'moon')!
const mars = TARGETS.find(target => target.id === 'mars')!
const venus = TARGETS.find(target => target.id === 'venus')!

function satelliteMission(id: string): Mission {
  return {
    id,
    title: 'Scanning satellite launch',
    brief: 'Deploy a scanning satellite.',
    tag: 'STORY',
    difficulty: 'L1',
    locked: false,
    sequence: 0,
    payload: { type: 'satellite', name: 'Scanning satellite', cargoCost: 0, instrumentId: 'planet-scan-satellite' },
    requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 9 },
    payout: { francs: 1_000_000, affinity: 0 },
  }
}

function stateWith(rockets: StagedRocket[], selectedId = rockets[0]?.id, francs = DEFAULT_STATE.player.francs): GameState {
  return {
    ...structuredClone(DEFAULT_STATE),
    screen: 'missions',
    missionId: null,
    targetId: null,
    player: {
      ...structuredClone(DEFAULT_STATE.player),
      francs,
      stagedRockets: rockets,
      selectedStagedRocketId: selectedId,
    },
  }
}

function staged(id: string, missionId: string, targetId: string, location: StagedRocket['location']): StagedRocket {
  const payload = satelliteMission('old').payload ?? null
  return {
    ...structuredClone(STAGED_ROCKET_FIXTURE),
    id,
    rocketId: explorer.id,
    rocket: rocketConfigForModel(explorer),
    missionId,
    targetId,
    location,
    payload,
  }
}

const catalog = { parts: PARTS }

describe('reusing a staged rocket for another mission', () => {
  it('re-aims a rocket on the launchpad to the newly picked scan mission', () => {
    const old = staged('moon-scan', 'old-mission', 'moon', 'launchpad')
    const state = stateWith([old])
    const mission = satelliteMission('story-planet-scan-satellite-launch')
    const reuse = reassignCompatibleStagedRocket(state, mission, mars, catalog)

    expect(reuse).not.toBeNull()
    expect(reuse!.vehicle.id).toBe(old.id)
    expect(reuse!.vehicle.location).toBe('launchpad')
    expect(reuse!.vehicle.rocketId).toBe('explorer')
    expect(reuse!.vehicle.missionId).toBe(mission.id)
    expect(reuse!.vehicle.targetId).toBe('mars')
    expect(reuse!.vehicle.payload?.instrumentId).toBe('planet-scan-satellite')
    expect(reuse!.state.player.stagedRockets).toEqual([reuse!.vehicle])
    expect(state.player.stagedRockets?.[0].targetId).toBe('moon')
  })

  it('re-aims a compatible rocket waiting in the Workshop', () => {
    const old = staged('hangar-rocket', 'old-mission', 'moon', 'hangar')
    const state = stateWith([old])
    const mission = satelliteMission('story-planet-scan-satellite-launch')
    const reuse = reassignCompatibleStagedRocket(state, mission, moon, catalog)

    expect(reuse?.vehicle.id).toBe(old.id)
    expect(reuse?.vehicle.location).toBe('hangar')
    expect(reuse?.vehicle.missionId).toBe(mission.id)
  })

  it('keeps the exact-job rocket when one is already staged for the mission and target', () => {
    const exact = staged('mars-scan', 'scan-mars', 'mars', 'launchpad')
    const other = staged('moon-scan', 'old-mission', 'moon', 'launchpad')
    const state = stateWith([other, exact], other.id)
    const reuse = reassignCompatibleStagedRocket(state, satelliteMission('scan-mars'), mars, catalog)

    expect(reuse?.vehicle).toBe(exact)
    expect(reuse?.state).toBe(state)
  })

  it('prefers the selected rocket, then a pad rocket, before an incompatible one', () => {
    const hangar = staged('hangar-scan', 'old-mission', 'moon', 'hangar')
    const pad = staged('pad-scan', 'old-mission', 'moon', 'launchpad')
    const state = stateWith([hangar, pad], hangar.id)
    const reuse = reassignCompatibleStagedRocket(state, satelliteMission('scan-mars'), mars, catalog)

    expect(reuse?.vehicle.id).toBe(hangar.id)
  })

  it('does not re-aim a rocket that cannot fly the new job', () => {
    const landerMission: Mission = {
      ...satelliteMission('lander-moon'),
      requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 9, lander: true },
    }
    const state = stateWith([staged('moon-scan', 'old-mission', 'moon', 'launchpad')])
    expect(reassignCompatibleStagedRocket(state, landerMission, moon, catalog)).toBeNull()
  })

  it('keeps a cheap satellite rocket out of a rover job so the hardware premium is paid', () => {
    const roverMission: Mission = {
      ...satelliteMission('rover-moon'),
      payload: { type: 'rover', name: 'Rover', cargoCost: 0 },
    }
    const rocket = staged('moon-scan', 'old-mission', 'moon', 'launchpad')
    rocket.loadout = { lander: 'lander-module-t1' }
    const state = stateWith([rocket])
    expect(stagedRocketSupportsMission(rocket, state, roverMission, moon, catalog)).toBe(true)
    expect(reassignCompatibleStagedRocket(state, roverMission, moon, catalog)).toBeNull()
  })

  it('refuses a free re-aim that would break the first-outpost budget', () => {
    const rocket = staged('moon-scan', 'old-mission', 'moon', 'launchpad')
    const base = stateWith([rocket], rocket.id, 5_000_000)
    // After one completed mission the remaining onboarding income no longer covers a Venus re-aim.
    const state = { ...base, player: { ...base.player, missionsDone: 1 } }
    const scanMission = satelliteMission('story-planet-scan-satellite-launch')

    expect(reassignCompatibleStagedRocket(state, scanMission, mars, catalog)?.vehicle.targetId).toBe('mars')
    expect(reassignCompatibleStagedRocket(state, scanMission, venus, catalog)).toBeNull()
  })

  it('updates payload and rover drill when re-aiming', () => {
    const old = staged('satellite-rocket', 'old-mission', 'moon', 'launchpad')
    const roverMission: Mission = {
      ...satelliteMission('rover-moon'),
      payload: { type: 'rover', name: 'Rover', cargoCost: 0 },
    }
    const next = reaimStagedRocket(old, roverMission, moon)
    expect(next.payload?.type).toBe('rover')
    expect(next.rocket.drill).toBe('cargo-module-t1')
    expect(next.deliveryTargetId).toBeNull()
  })
})
