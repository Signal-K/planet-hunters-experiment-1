import { describe, expect, it } from 'vitest'
import { CLIENT_SLOTS, MINERAL_META } from '@/lib/data'
import { DEFAULT_COMPLEXITY_BANDS, generateMissionsFromRules } from './mission-generator'
import { compatibleTargetsFor, TARGETS } from './targets'

/** Current normal-entry contract: the first two actual client offers must be
 * completable on inner planets; old asteroid-only onboarding fixtures do not
 * count as player-flow evidence. */
describe('fresh client mission destinations', () => {
  it('gives both real sequence-one client choices an inner planet target', () => {
    const missions = generateMissionsFromRules({ clients: CLIENT_SLOTS, minerals: MINERAL_META }, DEFAULT_COMPLEXITY_BANDS.length)
      .filter(mission => mission.sequence === 1)
    expect(missions).toHaveLength(2)
    for (const mission of missions) {
      const available = compatibleTargetsFor(mission, TARGETS)
      expect(available.length, mission.id).toBeGreaterThan(0)
      expect(available.every(target => target.type === 'planet' && target.orbit <= 4), mission.id).toBe(true)
    }
  })
})
