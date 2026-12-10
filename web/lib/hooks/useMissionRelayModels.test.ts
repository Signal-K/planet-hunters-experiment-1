import { describe, expect, it } from 'vitest'
import type { Mission } from '@/lib/data/types'
import { mergeExplorationClientOffers } from './useMissionRelayModels'

function job(overrides: Partial<Mission> = {}): Mission {
  return {
    id: 'daily-job', title: 'Nickel extraction', brief: 'Deliver nickel to Helios.', client: 'helios',
    tag: 'STARTER', difficulty: 'L1', locked: false, sequence: 1,
    requires: { minerals: { nickel: 2 }, cargo_min: 2, drill_tier: 1, max_orbit: 4 },
    payout: { francs: 1000, affinity: 5 },
    ...overrides,
  }
}

describe('mergeExplorationClientOffers', () => {
  it('removes superseded opening offers and exact duplicate rows, preserving different work', () => {
    const opening = job({ id: 'generated-s1-starter-bulk-1' })
    const pool = job()
    const exactStaticCopy = job({ id: 'old-catalog-copy' })
    const differentJob = job({ id: 'higher-quantity', requires: { minerals: { nickel: 3 }, cargo_min: 3, drill_tier: 1, max_orbit: 4 } })

    expect(mergeExplorationClientOffers([pool], [opening, exactStaticCopy, differentJob]).map(mission => mission.id))
      .toEqual(['daily-job', 'higher-quantity'])
  })

  it('keeps offers from different clients even when their request details match', () => {
    const first = job()
    const second = job({ id: 'other-client', client: 'arcturus' })
    expect(mergeExplorationClientOffers([first], [second])).toHaveLength(2)
  })
})
