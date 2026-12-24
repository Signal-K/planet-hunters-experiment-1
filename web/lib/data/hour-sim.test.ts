import { describe, expect, it } from 'vitest'
import { generateDailyClientPool } from './daily-client-missions'
import { CLIENT_SLOTS, MINERAL_META } from '@/lib/data'
import { PARTS } from './parts'
import { TARGETS, feasibleTargetsFor } from './targets'
import { DEFAULT_STATE } from '@/lib/game-state'
import { STATIC_CATALOG } from '@/lib/catalog'
import { agencyTargets } from '@/lib/rockets'
import { isInnerSystemBody } from '@/lib/inner-system'

// The pre-outpost client gate is intentional. The actual daily pool, not the
// retired guided generator, must have no un-flyable offers at every stage.
describe('release contract pool across progression', () => {
  for (let done = 0; done <= 20; done++) {
    it(`after ${done} missions every generated daily contract has a reachable inner-system target`, () => {
      const unlocked = <T extends { locked?: boolean; missionsRequired?: number }>(parts: T[]) => parts.filter(p => !p.locked && (p.missionsRequired ?? 0) <= done)
      const parts = { chassis: unlocked(PARTS.chassis), propulsion: unlocked(PARTS.propulsion), drill: unlocked(PARTS.drill) }
      for (const date of ['2026-12-24', '2026-12-25', '2026-12-31']) {
        const board = generateDailyClientPool(date, done, CLIENT_SLOTS, MINERAL_META)
        expect(board.length).toBeGreaterThan(0)
        for (const mission of board) {
          const candidates = feasibleTargetsFor(mission, TARGETS, parts, done, 1)
          expect(candidates.length).toBeGreaterThan(0)
          expect(candidates.every(t => isInnerSystemBody(t.id))).toBe(true)
          // No number of previous trips can replace a local scan and landing.
          expect(agencyTargets(mission, STATIC_CATALOG, { ...DEFAULT_STATE.player, missionsDone: done, explorationUnlocked: true })).toEqual([])
        }
      }
    })
  }
})
