import { describe, expect, it } from 'vitest'
import type { Mission } from '@/lib/data'
import { STATIC_CATALOG } from '@/lib/catalog'
import { DEFAULT_STATE, normalizeState } from '@/lib/game-state'
import { buildRuntimeCatalog } from '@/lib/runtimeCatalog'
import { applyMissionCompletionResearchXP, missionResearchXPReward } from './MissionCompletionSystem'

function completedState(mission: Mission, overrides: { failed?: true } = {}) {
  const state = structuredClone(DEFAULT_STATE)
  state.player.researchXP = 0
  state.player.completedMissions = [{
    id: mission.id,
    title: mission.title,
    targetId: mission.targetId,
    completedAt: 123,
    runId: 'flyby-run-1',
    kind: 'program',
    ...overrides,
  }]
  return state
}

describe('mission completion Research XP', () => {
  it('credits a generated non-Mars flyby once and retains its receipt across reload', () => {
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 2 })
    const mercuryFlyby = catalog.missions.find(mission => mission.id === 'flyby-mercury')!
    expect(mercuryFlyby.programReward?.researchXP).toBe(12)

    const completed = applyMissionCompletionResearchXP(completedState(mercuryFlyby), mercuryFlyby, 'flyby-run-1')
    expect(completed.player.researchXP).toBe(12)
    expect(completed.player.completedMissions?.[0].researchXpAwarded).toBe(12)

    const reloaded = normalizeState(JSON.parse(JSON.stringify(completed)))
    const duplicateDelivery = applyMissionCompletionResearchXP(reloaded, mercuryFlyby, 'flyby-run-1')
    expect(duplicateDelivery.player.researchXP).toBe(12)
    expect(duplicateDelivery.player.completedMissions?.[0].researchXpAwarded).toBe(12)
  })

  it('uses the authored reward amount on an authored flyby mission', () => {
    const authored: Mission = {
      id: 'flyby-phobos', title: 'Phobos close pass', brief: 'Map Phobos from orbit.',
      tag: 'PROGRAM', difficulty: 'L1', locked: false, sequence: 3, targetId: 'phobos',
      payload: { type: 'deep-space-survey', name: 'Flyby instruments', cargoCost: 0 },
      requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 1 },
      programReward: { researchXP: 18, outcome: 'Phobos mapped' },
      payout: { francs: 0, affinity: 0 },
    }
    const completed = applyMissionCompletionResearchXP(completedState(authored), authored, 'flyby-run-1')
    expect(missionResearchXPReward(authored)).toBe(18)
    expect(completed.player.researchXP).toBe(18)
    expect(completed.player.completedMissions?.[0].researchXpAwarded).toBe(18)
    expect(applyMissionCompletionResearchXP(completed, authored, 'flyby-run-1')).toBe(completed)
  })

  it('records zero XP for a failed flyby', () => {
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 2 })
    const mercuryFlyby = catalog.missions.find(mission => mission.id === 'flyby-mercury')!
    const completed = applyMissionCompletionResearchXP(completedState(mercuryFlyby, { failed: true }), mercuryFlyby, 'flyby-run-1')
    expect(completed.player.researchXP).toBe(0)
    expect(completed.player.completedMissions?.[0].researchXpAwarded).toBe(0)
  })
})

import { TELESCOPE_COMMISSION_RESEARCH_XP, missionResearchXPForRun, missionResearchGrantId } from './MissionCompletionSystem'
import { ledgerValues, mergeLedgers, stampLedger } from '@/lib/sync/ledger'

it('records commissioning XP exactly once across devices and does not repay a previous commissioning', () => {
  const telescope: Mission = { id: 'story-transit-telescope-launch', title: 'Commission Planet Hunters', brief: '', tag: 'PROGRAM', difficulty: 'L1', locked: false, sequence: 1, requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 1 }, programReward: { researchXP: 0, outcome: 'Telescope online' }, payout: { francs: 0, affinity: 0 } } as Mission
  const base = stampLedger(completedState(telescope), 'seed')
  const left = applyMissionCompletionResearchXP(base, telescope, 'flyby-run-1')
  const right = applyMissionCompletionResearchXP(base, telescope, 'flyby-run-1')
  expect(left.player.researchXP).toBe(TELESCOPE_COMMISSION_RESEARCH_XP)
  expect(left.syncLedger?.grants?.[missionResearchGrantId(telescope, 'flyby-run-1')]).toEqual({ researchXP: 12 })
  expect(ledgerValues(mergeLedgers(left.syncLedger, right.syncLedger)!).researchXP).toBe(12)
  expect(missionResearchXPForRun(telescope, left.player, 'different-run', left.syncLedger)).toBe(0)
  const legacy = completedState(telescope)
  legacy.player.completedMissions![0] = { ...legacy.player.completedMissions![0], runId: 'old-run' }
  expect(missionResearchXPForRun(telescope, legacy.player, 'new-run')).toBe(0)
})

it('keeps authored zero-XP ordinary cargo deliveries at zero rather than inventing science credit', () => {
  const mission = { id: 'ordinary-delivery', programReward: { researchXP: 0, outcome: 'Kit delivered' } }
  expect(missionResearchXPReward(mission)).toBe(0)
})
