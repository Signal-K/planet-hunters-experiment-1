import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE } from '@/lib/game-state'
import { STATIC_CATALOG } from '@/lib/catalog'
import { CLIENT_SLOTS, MINERAL_META } from '@/lib/data'
import { DEFAULT_COMPLEXITY_BANDS, generateMissionsFromRules } from './mission-generator'
import { agencyTargets } from '@/lib/rockets'
import type { Mission } from './types'

describe('normal mission destination availability', () => {
  it('gives both real opening client choices an inner-planet launch destination', () => {
    const opening = generateMissionsFromRules(
      { clients: CLIENT_SLOTS, minerals: MINERAL_META },
      DEFAULT_COMPLEXITY_BANDS.length,
    ).filter(mission => mission.sequence === 1)
    expect(opening).toHaveLength(2)

    for (const player of [
      DEFAULT_STATE.player,
      { ...DEFAULT_STATE.player, missionsDone: 12, explorationUnlocked: true },
    ]) {
      for (const mission of opening) {
        const reachable = agencyTargets(mission, STATIC_CATALOG, player)
        expect(reachable.length, mission.id).toBeGreaterThan(0)
        expect(reachable.every(target => target.type === 'planet' && target.orbit <= 4), mission.id).toBe(true)
      }
    }
  })

  it('rejects fixed asteroid and outer-planet destinations at the normal launch picker', () => {
    const base: Mission = {
      id: 'legacy-fixed-route', title: 'Legacy route', brief: '', tag: 'CLIENT',
      difficulty: 'L1', locked: false, sequence: 4,
      requires: { minerals: {}, cargo_min: 1, drill_tier: 1, max_orbit: 20 },
      payout: { francs: 0, affinity: 0 },
    }
    for (const targetId of ['eros', 'bennu', 'jupiter']) {
      expect(agencyTargets({ ...base, targetId }, STATIC_CATALOG, {
        ...DEFAULT_STATE.player, missionsDone: 12, explorationUnlocked: true,
      })).toEqual([])
    }
  })
})
