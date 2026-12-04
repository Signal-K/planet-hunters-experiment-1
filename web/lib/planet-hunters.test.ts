import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, mergeRemoteState, normalizeAndRepair } from './game-state'
import { planetHunterCandidates, recordPlanetHunterClassification } from './planet-hunters'
import type { TessCandidate } from './data'
import { transitLogRecords } from './mission-log'

describe('Planet Hunters recovery', () => {
  it('preserves old and new classifications through reload and a stale-device merge', () => {
    const old = { subjectId: 'old', verdict: 'planet' as const, ranges: [{ x1: 1, x2: 2 }], submittedAt: 10 }
    const player = recordPlanetHunterClassification({ ...DEFAULT_STATE.player, transitSatelliteLaunchedAt: 100, tessClassifications: { old } }, 'new', 'unsure', 20)
    const saved = normalizeAndRepair(JSON.parse(JSON.stringify({ ...DEFAULT_STATE, player })))
    for (const merged of [mergeRemoteState(saved, DEFAULT_STATE), mergeRemoteState(DEFAULT_STATE, saved)]) {
      expect(merged.player.transitSatelliteLaunchedAt).toBe(100)
      expect(merged.player.tessClassifications?.old).toEqual(old)
      expect(transitLogRecords(merged.player).map(entry => entry.runId).sort()).toEqual(['transit:new', 'transit:old'])
      expect(merged.player.tessClassifications?.new?.verdict).toBe('unsure')
      expect(planetHunterCandidates([{ id: 'old' }, { id: 'new' }, { id: 'next' }] as TessCandidate[], merged.player).map(item => item.id)).toEqual(['next'])
      expect(recordPlanetHunterClassification(merged.player, 'old', 'not_planet', 30)).toBe(merged.player)
    }
  })
  it('recovers a legacy telescope and protects an existing marked verdict', () => {
    const saved = normalizeAndRepair({ ...DEFAULT_STATE, player: { ...DEFAULT_STATE.player, deepSpaceTelescopeBuilt: true, deepSpaceTelescopeLaunchedAt: 42, tessClassifications: { x: { subjectId: 'x', verdict: 'planet', ranges: [{ x1: 2, x2: 3 }], submittedAt: 1 } } } })
    expect(saved.player.transitSatelliteLaunchedAt).toBe(42)
    const duplicate = recordPlanetHunterClassification(saved.player, 'x', 'not_planet', 100)
    expect(duplicate).toBe(saved.player)
    expect(duplicate.tessClassifications?.x.ranges).toEqual([{ x1: 2, x2: 3 }])
  })

})
