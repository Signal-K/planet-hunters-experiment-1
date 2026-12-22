import { describe, expect, it } from 'vitest'
import { FIRST_OUTPOST_SANDBOX_FIXTURES, FIRST_OUTPOST_SANDBOX_TARGETS, resolvePreset } from './devPresets'
import type { Player } from './game-types'
import { firstOutpostRoutes } from './progression/firstOutpostGuard'
import { outpostMissionPlan } from './mission-planner'
import { TARGETS } from './data'

describe('first-outpost sandbox', () => {
  it('has one fixture per early-game location', () => {
    expect(FIRST_OUTPOST_SANDBOX_FIXTURES).toEqual(FIRST_OUTPOST_SANDBOX_TARGETS.map(target => `first-outpost-${target}`))
  })

  for (const targetId of FIRST_OUTPOST_SANDBOX_TARGETS) {
    it(`${targetId}: starts at Base with the lander route ready and no outpost built`, () => {
      const preset = resolvePreset(`first-outpost-${targetId}`)!
      const player = preset.player as Player
      expect(preset.screen).toBe('hub')
      expect(player.landedSites).toBeUndefined()
      expect(player.firstOutpostPlacedAt).toBeUndefined()
      expect(player.explorationUnlocked).toBe(true)
      expect(player.missionsDone).toBe(3)
      expect(player.landingResearched).toBe(true)
      expect(player.shipCustomizerParts).toEqual({ lander: 'lander-module-t1' })
      expect(Object.keys(player.chartedBodies ?? {})).toEqual([targetId])
      expect(player.completedMissions?.map(record => record.id)).toEqual([`flyby-${targetId}`, `orbiter-${targetId}`])
      expect(player.stash).toEqual({ aluminium: 4, silicon: 4, nickel: 2 })

      const route = firstOutpostRoutes(player).find(candidate => candidate.targetId === targetId)
      if (targetId === 'venus') {
        expect(route).toBeUndefined()
        expect(outpostMissionPlan(TARGETS.find(target => target.id === targetId)!)).toBeNull()
      } else {
        expect(route?.nextStep).toBe('lander')
        expect(route?.uncovered.lander).toBe(1)
        expect(outpostMissionPlan(TARGETS.find(target => target.id === targetId)!)).not.toBeNull()
      }
    })
  }

  it('returns null for an unknown sandbox location', () => {
    expect(resolvePreset('first-outpost-pluto')).toBeNull()
  })
})
