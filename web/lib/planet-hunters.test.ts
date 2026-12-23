import { describe, expect, it } from 'vitest'
import type { TessCandidate } from '@/lib/data'
import type { Player } from '@/lib/game-types'
import { TRAINING_TESS_CANDIDATE, VISUAL_TESS_CANDIDATE } from '@/lib/visual-fixtures'
import { PLANET_HUNTERS_MISSION_ID as RESEARCH_ID } from '@/lib/research/weekly'
import { fieldId } from '@/lib/research/sky-map'
import {
  PLANET_HUNTERS_MISSION_ID,
  PLANET_HUNTERS_MISSION_VERSION,
  PLANET_HUNTERS_PROVENANCE,
  PLANET_HUNTERS_TRACK,
  addPlanetHunterReceipt,
  classificationRecordId,
  cleanTransitRanges,
  dipMarkersForRanges,
  hasPendingPlanetHunterReceipts,
  hasUnsettledPlanetHunterReceipts,
  isPracticeSubjectId,
  planetHunterCandidates,
  planetHunterReceipt,
  planetHunterSectors,
  planetHunterSkyCoverage,
  planetHunterWeeklyAim,
  planetHuntersReceiptId,
  planetHuntersTelescopeOwned,
  planetHuntersUnlocked,
  reconcilePlanetHunterReceipts,
  recordPlanetHunterClassification,
  setPlanetHunterReceiptStatus,
  syntheticLightcurve,
  validatePlanetHunterVerdict,
} from './planet-hunters'

const CANDIDATES: TessCandidate[] = [VISUAL_TESS_CANDIDATE, { ...VISUAL_TESS_CANDIDATE, id: 'subject-2', toi: 'TOI 7002.01' }]

describe('Planet Hunters canonical mission', () => {
  it('uses one canonical mission identity and science track', () => {
    expect(PLANET_HUNTERS_MISSION_ID).toBe('planet-hunters')
    expect(PLANET_HUNTERS_MISSION_ID).toBe(RESEARCH_ID)
    expect(PLANET_HUNTERS_MISSION_VERSION).toBe(1)
    expect(PLANET_HUNTERS_TRACK).toBe('science')
    expect(PLANET_HUNTERS_PROVENANCE).toBe('planet-hunters:tess')
  })

  it('opens after an outpost and keeps access for legacy telescope owners', () => {
    expect(planetHuntersUnlocked({ firstOutpostPlacedAt: undefined })).toBe(false)
    expect(planetHuntersUnlocked({ firstOutpostPlacedAt: 100 })).toBe(true)
    expect(planetHuntersUnlocked({ firstOutpostPlacedAt: undefined, transitSatelliteLaunchedAt: 50 })).toBe(true)
    expect(planetHuntersUnlocked({ firstOutpostPlacedAt: undefined, deepSpaceTelescopeBuilt: true })).toBe(true)
    expect(planetHuntersTelescopeOwned({ transitSatelliteLaunchedAt: null })).toBe(false)
    expect(planetHuntersTelescopeOwned({ deepSpaceTelescopeLaunchedAt: 10 })).toBe(true)
  })

  it('never offers an observation that already has a verdict', () => {
    const player = { tessClassifications: { [CANDIDATES[0].id]: { subjectId: CANDIDATES[0].id, verdict: 'planet' as const, ranges: [], submittedAt: 1 } } }
    expect(planetHunterCandidates(CANDIDATES, player).map(candidate => candidate.id)).toEqual(['subject-2'])
  })
})

describe('weekly sky patch', () => {
  const now = Date.parse('2026-12-22T12:00:00Z')

  it('reads the aim locked for this week and names a nearby landmark', () => {
    const aimed = planetHunterWeeklyAim({ telescopeAim: { transit: { week: '2026-12-21', aim: { ra: 291, dec: 44 } } } }, now)
    expect(aimed).toMatchObject({ week: '2026-12-21', aim: { ra: 291, dec: 44 }, name: 'Cygnus field', seed: 'cygnus' })
    expect(aimed?.landmark?.id).toBe('cygnus')
  })

  it('returns null without a lock for this week and falls back to coordinates for a custom aim', () => {
    expect(planetHunterWeeklyAim({ telescopeAim: undefined }, now)).toBeNull()
    expect(planetHunterWeeklyAim({ telescopeAim: { transit: { week: '2026-12-14', aim: { ra: 291, dec: 44 } } } }, now)).toBeNull()
    expect(planetHunterWeeklyAim({ telescopeAim: { transit: { week: '2026-12-21', sector: 'band' } } }, now)).toBeNull()
    const custom = planetHunterWeeklyAim({ telescopeAim: { transit: { week: '2026-12-21', aim: { ra: 150, dec: -30 } } } }, now)
    expect(custom?.name).toBe('10h 00m · −30°')
    expect(custom?.landmark).toBeNull()
    expect(custom?.seed).toBe(`sky-field-${fieldId({ ra: 150, dec: -30 })}`)
  })
})

describe('sector survey for the aiming panel', () => {
  it('lists the ten landmark sectors in right-ascension order with none scanned on an empty sky map', () => {
    const sectors = planetHunterSectors(undefined)
    expect(sectors.map(sector => sector.landmark.id)).toEqual(['andromeda', 'polaris', 'pleiades', 'lmc', 'orion', 'southern', 'virgo', 'centre', 'plane', 'cygnus'])
    expect(sectors.every(sector => !sector.scanned && sector.scannedWeek === null)).toBe(true)
  })

  it('marks a sector scanned when its field or a nearby mapped field is on the sky map', () => {
    const sectors = planetHunterSectors({
      '3_7': { week: '2026-12-14', instrument: 'transit' },
      '5_5': { week: '2026-12-07', instrument: 'transit' },
      '19_8': { week: '2026-12-21', instrument: 'transit' },
    })
    const byId = Object.fromEntries(sectors.map(sector => [sector.landmark.id, sector]))
    expect(byId.pleiades).toMatchObject({ scanned: true, scannedWeek: '2026-12-14', scanTotal: 9, scanFresh: 8 })
    expect(byId.orion).toMatchObject({ scanned: true, scannedWeek: '2026-12-07', scanTotal: 9, scanFresh: 8 })
    expect(byId.cygnus).toMatchObject({ scanned: true, scannedWeek: '2026-12-21', scanTotal: 9, scanFresh: 8 })
    expect(byId.virgo).toMatchObject({ scanned: false, scannedWeek: null, scanTotal: 9, scanFresh: 9 })
    const far = planetHunterSectors({ '11_0': { week: '2026-12-21', instrument: 'deep-space' } })
    expect(far.every(sector => !sector.scanned)).toBe(true)
  })

  it('counts mapped fields across the whole sky and ignores bad field ids', () => {
    expect(planetHunterSkyCoverage(undefined)).toEqual({ mapped: 0, total: 288 })
    const map = {
      '3_7': { week: '2026-12-14', instrument: 'transit' as const },
      '5_5': { week: '2026-12-07', instrument: 'transit' as const },
      '99_1': { week: '2026-12-07', instrument: 'transit' as const },
    }
    expect(planetHunterSkyCoverage(map)).toEqual({ mapped: 2, total: 288 })
  })
})

describe('transit marks and verdicts', () => {
  it('sorts, rounds and drops empty ranges, then submits range midpoints', () => {
    expect(cleanTransitRanges([
      { x1: 0.8234, x2: 0.7012 },
      { x1: 1, x2: 1 },
      { x1: Number.NaN, x2: 2 },
      { x1: 2.0004, x2: 2.1002 },
    ])).toEqual([{ x1: 0.701, x2: 0.823 }, { x1: 2, x2: 2.1 }])
    expect(dipMarkersForRanges([{ x1: 0.7012, x2: 0.8234 }, { x1: 2, x2: 2.1 }])).toEqual([0.762, 2.05])
  })

  it('needs a marked dip for Possible planet but not for No transit or Unsure', () => {
    expect(validatePlanetHunterVerdict('planet', []).ok).toBe(false)
    expect(validatePlanetHunterVerdict('planet', [{ x1: 0.7, x2: 0.8 }])).toEqual({ ok: true, ranges: [{ x1: 0.7, x2: 0.8 }] })
    expect(validatePlanetHunterVerdict('not_planet', []).ok).toBe(true)
    expect(validatePlanetHunterVerdict('unsure', undefined).ok).toBe(true)
    expect(validatePlanetHunterVerdict('maybe' as never, []).ok).toBe(false)
  })
})

type HunterPlayer = Pick<Player, 'tessClassifications' | 'satelliteTargetId'>
function hunter(patch: Partial<HunterPlayer> = {}): HunterPlayer {
  return { tessClassifications: {}, ...patch }
}

describe('first verdict and receipts', () => {
  it('keeps the first verdict and clears the satellite pointing choice once reviewed', () => {
    const first = recordPlanetHunterClassification(hunter({ satelliteTargetId: VISUAL_TESS_CANDIDATE.id }), VISUAL_TESS_CANDIDATE.id, 'planet', [{ x1: 0.75, x2: 0.7 }], 1000)
    expect(first.first).toBe(true)
    expect(first.player.tessClassifications?.[VISUAL_TESS_CANDIDATE.id]).toEqual({
      subjectId: VISUAL_TESS_CANDIDATE.id, verdict: 'planet', ranges: [{ x1: 0.7, x2: 0.75 }], submittedAt: 1000,
    })
    expect(first.player.satelliteTargetId).toBeNull()
    const second = recordPlanetHunterClassification(first.player, VISUAL_TESS_CANDIDATE.id, 'not_planet', [], 2000)
    expect(second.first).toBe(false)
    expect(second.player.tessClassifications?.[VISUAL_TESS_CANDIDATE.id].verdict).toBe('planet')
  })

  it('derives a deterministic 15-character lowercase alphanumeric shared record id', () => {
    const id = classificationRecordId('user-1', VISUAL_TESS_CANDIDATE.id)
    expect(id).toMatch(/^[a-z0-9]{15}$/)
    expect(classificationRecordId('user-1', VISUAL_TESS_CANDIDATE.id)).toBe(id)
    expect(classificationRecordId('user-2', VISUAL_TESS_CANDIDATE.id)).not.toBe(id)
    expect(classificationRecordId('user-1', 'other-subject')).not.toBe(id)
  })

  it('creates one pending science receipt per subject with canonical provenance', () => {
    const at = Date.parse('2026-12-22T09:00:00Z')
    const { player, receiptId } = addPlanetHunterReceipt({ researchRecords: {} }, {
      subjectId: VISUAL_TESS_CANDIDATE.id, verdict: 'planet', completedAt: at, sharedRecordId: 'abc123abc123abc',
    })
    expect(receiptId).toBe(planetHuntersReceiptId(VISUAL_TESS_CANDIDATE.id))
    const receipt = planetHunterReceipt(player, VISUAL_TESS_CANDIDATE.id)
    expect(receipt).toMatchObject({
      receiptId,
      missionId: 'planet-hunters',
      missionVersion: 1,
      track: 'science',
      status: 'pending',
      subjectId: VISUAL_TESS_CANDIDATE.id,
      verdict: 'planet',
      provenance: 'planet-hunters:tess',
      sharedRecordId: 'abc123abc123abc',
      weekKey: '2026-12-21',
    })
    expect(hasPendingPlanetHunterReceipts(player)).toBe(true)
  })

  it('settles receipts through accepted, rejected and late-acceptance transitions', () => {
    const at = Date.parse('2026-12-22T09:00:00Z')
    const pending = addPlanetHunterReceipt({ researchRecords: {} }, { subjectId: 'sub-1', verdict: 'unsure', completedAt: at }).player
    const accepted = setPlanetHunterReceiptStatus(pending, 'sub-1', 'accepted', { at: at + 1000 })
    expect(planetHunterReceipt(accepted, 'sub-1')?.status).toBe('accepted')
    expect(planetHunterReceipt(accepted, 'sub-1')?.resolvedAt).toBe(at + 1000)
    expect(hasPendingPlanetHunterReceipts(accepted)).toBe(false)
    // Accepted is final.
    expect(planetHunterReceipt(setPlanetHunterReceiptStatus(accepted, 'sub-1', 'rejected'), 'sub-1')?.status).toBe('accepted')
    // A rejected receipt can still be reconciled to accepted later.
    const rejected = setPlanetHunterReceiptStatus(pending, 'sub-1', 'rejected', { at: at + 500, reason: 'Missing on server' })
    expect(planetHunterReceipt(rejected, 'sub-1')?.status).toBe('rejected')
    expect(planetHunterReceipt(setPlanetHunterReceiptStatus(rejected, 'sub-1', 'accepted', { at: at + 900 }), 'sub-1')?.status).toBe('accepted')
  })

  it('reconciles pending receipts against own rows and the outbox queue', () => {
    const at = Date.parse('2026-12-22T09:00:00Z')
    let player = addPlanetHunterReceipt({ researchRecords: {} }, { subjectId: 'accepted-sub', verdict: 'planet', completedAt: at }).player
    player = addPlanetHunterReceipt(player, { subjectId: 'queued-sub', verdict: 'not_planet', completedAt: at }).player
    player = addPlanetHunterReceipt(player, { subjectId: 'missing-sub', verdict: 'unsure', completedAt: at }).player
    const next = reconcilePlanetHunterReceipts(player, {
      acceptedSubjects: new Set(['accepted-sub']),
      queuedSubjects: new Set(['queued-sub']),
      now: at + 5000,
    })
    expect(planetHunterReceipt(next, 'accepted-sub')?.status).toBe('accepted')
    expect(planetHunterReceipt(next, 'queued-sub')?.status).toBe('pending')
    const missing = planetHunterReceipt(next, 'missing-sub')
    expect(missing?.status).toBe('rejected')
    expect(missing?.reason).toContain('did not accept')
    expect(hasPendingPlanetHunterReceipts(next)).toBe(true)
    expect(hasUnsettledPlanetHunterReceipts(next)).toBe(true)
  })

  it('reconciles a rejected receipt to accepted when the shared row arrives late', () => {
    const at = Date.parse('2026-12-22T09:00:00Z')
    const pending = addPlanetHunterReceipt({ researchRecords: {} }, { subjectId: 'late-sub', verdict: 'planet', completedAt: at }).player
    const rejected = reconcilePlanetHunterReceipts(pending, {
      acceptedSubjects: new Set(),
      queuedSubjects: new Set(),
      now: at + 1000,
    })
    expect(planetHunterReceipt(rejected, 'late-sub')?.status).toBe('rejected')
    expect(planetHunterReceipt(rejected, 'late-sub')?.resolvedAt).toBe(at + 1000)
    expect(hasPendingPlanetHunterReceipts(rejected)).toBe(false)
    expect(hasUnsettledPlanetHunterReceipts(rejected)).toBe(true)

    // A rejected receipt never downgrades further and keeps its resolution fields.
    const stillRejected = reconcilePlanetHunterReceipts(rejected, {
      acceptedSubjects: new Set(),
      queuedSubjects: new Set(['late-sub']),
      now: at + 2000,
    })
    expect(planetHunterReceipt(stillRejected, 'late-sub')?.status).toBe('rejected')
    expect(planetHunterReceipt(stillRejected, 'late-sub')?.resolvedAt).toBe(at + 1000)

    // Late acceptance: the shared row exists now, so rejected settles to accepted once.
    const accepted = reconcilePlanetHunterReceipts(rejected, {
      acceptedSubjects: new Set(['late-sub']),
      queuedSubjects: new Set(),
      now: at + 9000,
    })
    expect(planetHunterReceipt(accepted, 'late-sub')?.status).toBe('accepted')
    expect(planetHunterReceipt(accepted, 'late-sub')?.resolvedAt).toBe(at + 9000)
    expect(hasUnsettledPlanetHunterReceipts(accepted)).toBe(false)

    // Accepted stays final even when a later read shows no rows.
    const stillAccepted = reconcilePlanetHunterReceipts(accepted, {
      acceptedSubjects: new Set(),
      queuedSubjects: new Set(),
      now: at + 10_000,
    })
    expect(planetHunterReceipt(stillAccepted, 'late-sub')?.status).toBe('accepted')
  })
})

describe('practice curve', () => {
  it('is deterministic, simulated and never creates a real receipt', () => {
    const curve = syntheticLightcurve(TRAINING_TESS_CANDIDATE.id)
    expect(curve.length).toBeGreaterThan(100)
    expect(syntheticLightcurve(TRAINING_TESS_CANDIDATE.id)).toEqual(curve)
    expect(syntheticLightcurve('another-seed')[20]).not.toEqual(curve[20])
    const minimum = curve.reduce((lowest, point) => point.y < lowest.y ? point : lowest, curve[0])
    expect(minimum.y).toBeLessThan(0.9995)
    const saved = recordPlanetHunterClassification(hunter(), TRAINING_TESS_CANDIDATE.id, 'not_planet', [], 1)
    expect(isPracticeSubjectId(TRAINING_TESS_CANDIDATE.id)).toBe(true)
    expect(isPracticeSubjectId(VISUAL_TESS_CANDIDATE.id)).toBe(false)
    // No real receipt exists for a practice subject.
    expect(planetHunterReceipt({ researchRecords: {} }, TRAINING_TESS_CANDIDATE.id)).toBeNull()
    expect(saved.player.tessClassifications?.[TRAINING_TESS_CANDIDATE.id].verdict).toBe('not_planet')
  })
})
