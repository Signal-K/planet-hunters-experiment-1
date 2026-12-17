import { describe, expect, it } from 'vitest'
import { LANDING_RESEARCH_XP_COST } from '@/lib/data'
import { DEFAULT_STATE } from '@/lib/game-state'
import { getBuildSequence } from '@/lib/data/shipCustomizer'
import type { GameState, Player } from '@/lib/game-types'
import type { Mission, Target } from '@/lib/data'
import {
  applyLandingTouchdown,
  applyRedockComplete,
  applyResearchLanding,
  landingProgress,
} from './LandingSystem'

function game(player: Partial<Player> = {}, overrides: Partial<GameState> = {}): GameState {
  return {
    ...DEFAULT_STATE,
    player: {
      ...DEFAULT_STATE.player,
      francs: 100_000_000,
      explorationUnlocked: true,
      missionsDone: 2,
      ...player,
    },
    ...overrides,
  }
}

describe('landingProgress', () => {
  it('is 0 with no start time and clamps to [0,1]', () => {
    expect(landingProgress(undefined)).toBe(0)
    expect(landingProgress(1000, 1000, 8000)).toBe(0)
    expect(landingProgress(1000, 5000, 8000)).toBeCloseTo(0.5)
    expect(landingProgress(1000, 20000, 8000)).toBe(1)
    expect(landingProgress(0, 4000, 8000)).toBe(0.5)
  })
})

describe('applyResearchLanding', () => {
  it('shows the lander after the mission milestone and preserves early unlocks', () => {
    expect(getBuildSequence(1, false)).not.toContain('lander')
    expect(getBuildSequence(2, false)).toContain('lander')
    expect(getBuildSequence(1, true)).toContain('lander')
  })
  it('unlocks after two missions without spending research XP', () => {
    const tooEarly = applyResearchLanding(game({ missionsDone: 1, researchXP: LANDING_RESEARCH_XP_COST }))
    expect(tooEarly.player.landingResearched).toBeFalsy()

    const tooPoor = applyResearchLanding(game({ researchXP: LANDING_RESEARCH_XP_COST - 1 }))
    expect(tooPoor.player.landingResearched).toBe(true)
    expect(tooPoor.player.researchXP).toBe(LANDING_RESEARCH_XP_COST - 1)

    const researched = applyResearchLanding(game({ researchXP: LANDING_RESEARCH_XP_COST }))
    expect(researched.player.landingResearched).toBe(true)
    expect(researched.player.researchXP).toBe(LANDING_RESEARCH_XP_COST)
  })

  it('is a no-op once already researched', () => {
    const state = game({ landingResearched: true, researchXP: LANDING_RESEARCH_XP_COST })
    expect(applyResearchLanding(state)).toBe(state)
  })
})

describe('applyLandingTouchdown', () => {
  it('moves to mining and sets hasLanded, only while on the landing screen mid-descent', () => {
    const state = game(
      { landingStartedAt: Date.now(), missionPhase: 'landing' },
      { screen: 'landing' },
    )
    const result = applyLandingTouchdown(state)
    expect(result.screen).toBe('mining')
    expect(result.player.missionPhase).toBe('mining')
    expect(result.player.hasLanded).toBe(true)
    expect(result.player.landingStartedAt).toBeUndefined()
  })

  it('is a no-op off the landing screen or without a descent in progress', () => {
    const wrongScreen = game({ landingStartedAt: Date.now() }, { screen: 'mining' })
    expect(applyLandingTouchdown(wrongScreen)).toBe(wrongScreen)

    const noDescent = game({}, { screen: 'landing' })
    expect(applyLandingTouchdown(noDescent)).toBe(noDescent)
  })

  it('accepts a descent clock starting at zero', () => {
    expect(applyLandingTouchdown(game({ landingStartedAt: 0 }, { screen: 'landing' })).screen).toBe('mining')
  })

  it('records standalone touchdown at the selected body and ends at debrief', () => {
    const lander = { id: 'lander-mars', title: 'Mars lander touchdown', brief: '', tag: 'PROGRAM', difficulty: 'L2', locked: false, sequence: 1, targetId: 'mars', requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 4, lander: true }, payout: { francs: 0, affinity: 0 } } as Mission
    const target = { id: 'mars', name: 'Mars', type: 'planet', orbit: 4, difficulty: 'L2', brief: '', minerals: [] } as Target
    const state = game({ landingStartedAt: 100, missionPhase: 'landing', activeMission: { id: 'lander-mars', label: 'Standalone lander → Mars', mission: lander, target } }, { screen: 'landing', missionId: 'lander-mars', targetId: 'mars' })
    const result = applyLandingTouchdown(state)
    expect(result.screen).toBe('debrief')
    expect(result.lastCargo).toEqual({})
    expect(result.player.missionPhase).toBe('debrief')
    expect(result.player.landedSites?.mars).toMatchObject({ zone: 'prime' })
    expect(result.player.landedSites?.moon).toBeUndefined()
  })

  it('grants the first outpost supply kit on a standalone touchdown until the first outpost', () => {
    const lander = { id: 'lander-mars', title: 'Mars lander touchdown', brief: '', tag: 'PROGRAM', difficulty: 'L2', locked: false, sequence: 1, targetId: 'mars', requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 4, lander: true }, payout: { francs: 0, affinity: 0 } } as Mission
    const target = { id: 'mars', name: 'Mars', type: 'planet', orbit: 4, difficulty: 'L2', brief: '', minerals: [] } as Target
    const state = game({ landingStartedAt: 100, missionPhase: 'landing', activeMission: { id: 'lander-mars', label: 'Standalone lander → Mars', mission: lander, target } }, { screen: 'landing', missionId: 'lander-mars', targetId: 'mars' })
    const result = applyLandingTouchdown(state)
    expect(result.player.stash).toMatchObject({ aluminium: 4, silicon: 4, nickel: 2 })
    expect(result.player.firstOutpostKitGrantedAt).toBeGreaterThan(0)
    const spent = { ...result, screen: 'landing' as const, player: { ...result.player, stash: {}, landingStartedAt: 200, activeMission: state.player.activeMission } }
    const again = applyLandingTouchdown(spent)
    expect(again.player.stash).toEqual({})
    const built = applyLandingTouchdown({ ...state, player: { ...state.player, firstOutpostPlacedAt: 5 } })
    expect(built.player.stash).toBeUndefined()
  })
})

describe('applyRedockComplete', () => {
  it('starts the return leg once ascent is in progress on the landing screen', () => {
    const state = game(
      { landingReturnStartedAt: Date.now(), hasLanded: true },
      { screen: 'landing', missionId: 'm1', targetId: 't1', deliveryTargetId: null },
    )
    const result = applyRedockComplete(state, { iron: 3 }, null, null)
    expect(result.screen).toBe('flight')
    expect(result.lastCargo).toEqual({ iron: 3 })
    expect(result.player.landingReturnStartedAt).toBeUndefined()
    expect(result.player.returningToEarth).toBe(true)
  })

  it('is a no-op without an ascent in progress', () => {
    const state = game({}, { screen: 'landing', missionId: 'm1', targetId: 't1' })
    expect(applyRedockComplete(state, {}, null, null)).toBe(state)
  })

  it('accepts an ascent clock starting at zero and preserves cargo', () => {
    const state = game({ landingReturnStartedAt: 0 }, { screen: 'landing', missionId: 'm1', targetId: 't1' })
    expect(applyRedockComplete(state, { iron: 3 }, null).lastCargo).toEqual({ iron: 3 })
  })
})

import { landingUnlocked } from './LandingSystem'

describe('landingUnlocked', () => {
  it('opens after two missions without spending research', () => {
    expect(landingUnlocked({ missionsDone: 1 })).toBe(false)
    expect(landingUnlocked({ missionsDone: 2 })).toBe(true)
  })
  it('keeps a landing the save already researched', () => {
    expect(landingUnlocked({ missionsDone: 0, landingResearched: true })).toBe(true)
  })
})
