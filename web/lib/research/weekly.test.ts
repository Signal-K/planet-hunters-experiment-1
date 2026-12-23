import { describe, expect, it } from 'vitest'
import {
  mergeResearchRecords,
  researchWeekBounds,
  researchWeekKey,
  sanitizeResearchRecords,
  setResearchReceiptStatus,
  upsertResearchRecord,
  weeklyResearchSummary,
  WEEKLY_QUOTA,
  type ResearchRecord,
  type WeeklyMissionDef,
} from './weekly'

/** Future catalog used to test quota math once missions are validated and open. */
function openCatalog(gameIds: string[] = ['site-survey', 'supply-traverse']): WeeklyMissionDef[] {
  const mission = (id: string, track: 'game' | 'science'): WeeklyMissionDef => ({
    id, version: 1, track, title: id, summary: '', whyItMatters: '', availability: 'available', howToStart: '',
  })
  return [
    ...gameIds.map(id => mission(id, 'game')),
    mission('planet-hunters', 'science'),
    mission('daily-minor-planet', 'science'),
  ]
}

function record(patch: Partial<ResearchRecord> & Pick<ResearchRecord, 'receiptId' | 'missionId' | 'track'>): ResearchRecord {
  const completedAt = patch.completedAt ?? Date.parse('2026-12-22T10:00:00Z')
  return {
    missionVersion: 1,
    completedAt,
    weekKey: researchWeekKey(completedAt),
    status: 'accepted',
    ...patch,
  }
}

function playerWith(records: ResearchRecord[]) {
  return { researchRecords: Object.fromEntries(records.map(item => [item.receiptId, item])) }
}

describe('weekly research calendar', () => {
  it('starts a week on Monday at 00:00 UTC', () => {
    // 21 Dec 2026 is a Monday; 20 Dec is the Sunday before it; 28 Dec is the next Monday.
    expect(researchWeekKey(Date.UTC(2026, 11, 21, 0, 0, 0))).toBe('2026-12-21')
    expect(researchWeekKey(Date.UTC(2026, 11, 20, 23, 59, 59))).toBe('2026-12-14')
    expect(researchWeekKey(Date.UTC(2026, 11, 27, 23, 59, 59))).toBe('2026-12-21')
    expect(researchWeekKey(Date.UTC(2026, 11, 28, 0, 0, 0))).toBe('2026-12-28')
    const bounds = researchWeekBounds(Date.UTC(2026, 11, 22, 12, 0, 0))
    expect(bounds).toEqual({
      week: '2026-12-21',
      startsAt: Date.UTC(2026, 11, 21, 0, 0, 0),
      endsAt: Date.UTC(2026, 11, 28, 0, 0, 0),
    })
  })
})

describe('weekly research summary', () => {
  const now = Date.parse('2026-12-22T12:00:00Z')

  it('requires two distinct game studies and two distinct citizen science missions', () => {
    expect(WEEKLY_QUOTA).toEqual({ game: 2, science: 2 })
    const records = [
      record({ receiptId: 'g1', missionId: 'site-survey', track: 'game' }),
      record({ receiptId: 'g2', missionId: 'supply-traverse', track: 'game' }),
      record({ receiptId: 's1', missionId: 'planet-hunters', track: 'science', subjectId: 'sub-1' }),
      record({ receiptId: 's2', missionId: 'daily-minor-planet', track: 'science' }),
    ]
    // Today only Planet Hunters is validated and open: closed game missions and the pilot do not count.
    const current = weeklyResearchSummary(playerWith(records), now)
    expect(current.game.accepted).toBe(0)
    expect(current.science.accepted).toBe(1)
    expect(current.qualified).toBe(false)
    expect(current.fullWeekOpen).toBe(false)
    // Once all four missions are open and validated, 2+2 qualifies; only the Quicksilver rule gates the reward.
    const future = weeklyResearchSummary(playerWith(records), now, openCatalog())
    expect(future.game.accepted).toBe(2)
    expect(future.science.accepted).toBe(2)
    expect(future.qualified).toBe(true)
    expect(future.fullWeekOpen).toBe(true)
    expect(future.reward.status).toBe('blocked')
    expect(future.reward.label).toContain('gated')
    expect(future.blockers).toHaveLength(1)
    expect(future.blockers[0]).toContain('Quicksilver')
  })

  it('ignores unknown, mismatched, wrong-version and unvalidated mission receipts', () => {
    const summary = weeklyResearchSummary(playerWith([
      record({ receiptId: 'forged-g1', missionId: 'extra-game-a', track: 'game' }),
      record({ receiptId: 'forged-g2', missionId: 'extra-game-b', track: 'game' }),
      record({ receiptId: 'closed-g1', missionId: 'site-survey', track: 'game' }),
      record({ receiptId: 'closed-g2', missionId: 'supply-traverse', track: 'game' }),
      record({ receiptId: 'pilot-s', missionId: 'daily-minor-planet', track: 'science' }),
      record({ receiptId: 'wrong-version', missionId: 'planet-hunters', missionVersion: 2, track: 'science' }),
      record({ receiptId: 'wrong-track', missionId: 'planet-hunters', track: 'game' }),
      record({ receiptId: 'forged-s', missionId: 'fake-science', track: 'science' }),
      record({ receiptId: 'forged-pending', missionId: 'fake-science', track: 'science', status: 'pending' }),
      record({ receiptId: 'forged-rejected', missionId: 'fake-science', track: 'science', status: 'rejected' }),
      record({ receiptId: 'real-s', missionId: 'planet-hunters', track: 'science', subjectId: 'sub-1' }),
    ]), now)
    expect(summary.game.accepted).toBe(0)
    expect(summary.game.pending).toBe(0)
    expect(summary.science.accepted).toBe(1)
    expect(summary.science.pending).toBe(0)
    expect(summary.science.rejectedReceiptIds).toEqual([])
    expect(summary.science.missionIds).toEqual(['planet-hunters'])
    expect(summary.qualified).toBe(false)
  })

  it('does not accept 3+1, 4+0, or repetitions of the same mission', () => {
    const threeGameOneScience = weeklyResearchSummary(playerWith([
      record({ receiptId: 'g1', missionId: 'site-survey', track: 'game' }),
      record({ receiptId: 'g2', missionId: 'supply-traverse', track: 'game' }),
      record({ receiptId: 'g3', missionId: 'extra-game-study', track: 'game' }),
      record({ receiptId: 's1', missionId: 'planet-hunters', track: 'science' }),
    ]), now, openCatalog(['site-survey', 'supply-traverse', 'extra-game-study']))
    expect(threeGameOneScience.game.accepted).toBe(3)
    expect(threeGameOneScience.science.accepted).toBe(1)
    expect(threeGameOneScience.qualified).toBe(false)
    expect(threeGameOneScience.reward.status).toBe('not-qualified')

    const fourGame = weeklyResearchSummary(playerWith([
      record({ receiptId: 'g1', missionId: 'site-survey', track: 'game' }),
      record({ receiptId: 'g2', missionId: 'supply-traverse', track: 'game' }),
      record({ receiptId: 'g3', missionId: 'extra-a', track: 'game' }),
      record({ receiptId: 'g4', missionId: 'extra-b', track: 'game' }),
    ]), now, openCatalog(['site-survey', 'supply-traverse', 'extra-a', 'extra-b']))
    expect(fourGame.science.accepted).toBe(0)
    expect(fourGame.qualified).toBe(false)

    const repeated = weeklyResearchSummary(playerWith([
      record({ receiptId: 'g1', missionId: 'site-survey', track: 'game' }),
      record({ receiptId: 'g2', missionId: 'site-survey', track: 'game' }),
      record({ receiptId: 's1', missionId: 'planet-hunters', track: 'science', subjectId: 'a' }),
      record({ receiptId: 's2', missionId: 'planet-hunters', track: 'science', subjectId: 'b' }),
    ]), now, openCatalog())
    expect(repeated.game.accepted).toBe(1)
    expect(repeated.science.accepted).toBe(1)
    expect(repeated.qualified).toBe(false)
    // Replays stay in the records, they just never fill another slot.
    expect(repeated.records).toHaveLength(4)
  })

  it('separates pending confirmation and rejected receipts from accepted work', () => {
    const summary = weeklyResearchSummary(playerWith([
      record({ receiptId: 's-accepted', missionId: 'planet-hunters', track: 'science', subjectId: 'sub-1', status: 'accepted' }),
      record({ receiptId: 's-pending', missionId: 'planet-hunters', track: 'science', subjectId: 'sub-2', status: 'pending' }),
      record({ receiptId: 's-rejected', missionId: 'planet-hunters', track: 'science', subjectId: 'sub-3', status: 'rejected' }),
    ]), now)
    expect(summary.science.accepted).toBe(1)
    expect(summary.science.pendingMissionIds).toEqual([]) // same mission already accepted this week
    expect(summary.science.rejectedReceiptIds).toHaveLength(1)
    expect(summary.science.complete).toBe(false)

    const pendingOnly = weeklyResearchSummary(playerWith([
      record({ receiptId: 's-pending', missionId: 'planet-hunters', track: 'science', subjectId: 'sub-2', status: 'pending' }),
    ]), now)
    expect(pendingOnly.science.accepted).toBe(0)
    expect(pendingOnly.science.pending).toBe(1)
    expect(pendingOnly.science.pendingMissionIds).toEqual(['planet-hunters'])
    // Pending work never counts as an accepted completion, but the mission is not re-offered while it settles.
    expect(pendingOnly.science.remaining.some(mission => mission.id === 'planet-hunters')).toBe(false)

    const rejectedOnly = weeklyResearchSummary(playerWith([
      record({ receiptId: 's-rejected', missionId: 'planet-hunters', track: 'science', subjectId: 'sub-3', status: 'rejected' }),
    ]), now)
    expect(rejectedOnly.science.accepted).toBe(0)
    expect(rejectedOnly.science.pending).toBe(0)
    // A rejected observation does not block a fresh attempt with another observation.
    expect(rejectedOnly.science.remaining.some(mission => mission.id === 'planet-hunters')).toBe(true)
  })

  it('resets counters each week and keeps previous weeks in history', () => {
    const lastWeek = Date.parse('2026-12-15T10:00:00Z')
    const summary = weeklyResearchSummary(playerWith([
      record({ receiptId: 'old-game', missionId: 'site-survey', track: 'game', completedAt: lastWeek }),
      record({ receiptId: 'old-science', missionId: 'planet-hunters', track: 'science', completedAt: lastWeek }),
      record({ receiptId: 'now-science', missionId: 'planet-hunters', track: 'science', completedAt: Date.parse('2026-12-22T09:00:00Z') }),
    ]), now, openCatalog())
    expect(summary.science.accepted).toBe(1)
    expect(summary.game.accepted).toBe(0)
    expect(summary.pastWeeks).toHaveLength(1)
    expect(summary.pastWeeks[0].week).toBe('2026-12-14')
    expect(summary.pastWeeks[0].accepted).toEqual({ game: 1, science: 1 })
    expect(summary.pastWeeks[0].records.map(item => item.receiptId).sort()).toEqual(['old-game', 'old-science'])
  })

  it('labels the second science mission as a pilot and blocks the full reward honestly', () => {
    const summary = weeklyResearchSummary({}, now)
    const pilot = summary.science.catalog.find(mission => mission.id === 'daily-minor-planet')
    expect(pilot?.availability).toBe('pilot')
    expect(summary.game.catalog.filter(mission => mission.availability === 'available')).toHaveLength(0)
    expect(summary.blockers.some(line => line.includes('Daily Minor Planet is a pilot'))).toBe(true)
    expect(summary.blockers.some(line => line.includes('Site survey and supply traverse are not open yet'))).toBe(true)
  })
})

describe('research receipts', () => {
  const base = record({ receiptId: 'r1', missionId: 'planet-hunters', track: 'science', status: 'pending' })

  it('sanitizes invalid records, derives the week key from completedAt and drops stale pending fields', () => {
    const clean = sanitizeResearchRecords({
      r1: { ...base, weekKey: undefined },
      r2: { ...base, receiptId: 'r2', weekKey: '1999-01-04', resolvedAt: base.completedAt + 10, reason: 'stale' },
      bad: { receiptId: 'bad', missionId: '', track: 'science', status: 'pending', completedAt: 1, missionVersion: 1 },
      junk: 'nope',
    })
    expect(Object.keys(clean).sort()).toEqual(['r1', 'r2'])
    expect(clean.r1.weekKey).toBe(researchWeekKey(base.completedAt))
    expect(clean.r2.weekKey).toBe(researchWeekKey(base.completedAt))
    expect(clean.r2.resolvedAt).toBeUndefined()
    expect(clean.r2.reason).toBeUndefined()
  })

  it('keeps the acceptance timestamp when a rejected receipt later becomes accepted', () => {
    const rejected = { ...base, status: 'rejected' as const, resolvedAt: base.completedAt + 100, reason: 'Missing on server' }
    const accepted = { ...base, status: 'accepted' as const, resolvedAt: base.completedAt + 9000 }
    const merged = mergeResearchRecords({ r1: rejected }, { r1: accepted })
    expect(merged.r1.status).toBe('accepted')
    expect(merged.r1.resolvedAt).toBe(base.completedAt + 9000)
    expect(merged.r1.reason).toBeUndefined()
    // Same-status copies keep the earliest known resolution time.
    const bothAccepted = mergeResearchRecords({ r1: { ...accepted, resolvedAt: base.completedAt + 7000 } }, { r1: accepted })
    expect(bothAccepted.r1.resolvedAt).toBe(base.completedAt + 7000)
    // A stale stored week key cannot move a receipt into another week or into the past.
    const summary = weeklyResearchSummary({ researchRecords: { r1: { ...accepted, weekKey: '2020-01-06' } } }, base.completedAt + 3_600_000)
    expect(summary.science.accepted).toBe(1)
    expect(summary.pastWeeks).toHaveLength(0)
    // Rejected -> accepted through the status setter records the late acceptance time.
    const late = setResearchReceiptStatus({ researchRecords: { r1: rejected } }, 'r1', 'accepted', { at: base.completedAt + 12_000 })
    expect(late.researchRecords?.r1.status).toBe('accepted')
    expect(late.researchRecords?.r1.resolvedAt).toBe(base.completedAt + 12_000)
    expect(late.researchRecords?.r1.reason).toBeUndefined()
  })

  it('never downgrades an accepted receipt and lets accepted win a merge', () => {
    const accepted = { ...base, status: 'accepted' as const, resolvedAt: base.completedAt + 500 }
    const merged = mergeResearchRecords({ r1: accepted }, { r1: base })
    expect(merged.r1.status).toBe('accepted')
    expect(merged.r1.resolvedAt).toBe(base.completedAt + 500)
    const pending = { receiptId: 'r2', missionId: 'planet-hunters', missionVersion: 1, track: 'science' as const, completedAt: base.completedAt, weekKey: base.weekKey, status: 'pending' as const }
    const mergedAgain = mergeResearchRecords(
      { r1: accepted },
      { r1: accepted, r2: { ...pending, status: 'accepted', resolvedAt: base.completedAt + 1000 } },
    )
    expect(mergedAgain.r2.status).toBe('accepted')
    const player = setResearchReceiptStatus({ researchRecords: { r1: accepted } }, 'r1', 'rejected')
    expect(player.researchRecords?.r1.status).toBe('accepted')
  })

  it('creates one record per receipt id and keeps the first completion time', () => {
    const player = upsertResearchRecord({ researchRecords: {} as Record<string, ResearchRecord> }, base)
    const again = upsertResearchRecord(player, { ...base, completedAt: base.completedAt + 60_000, status: 'accepted', resolvedAt: base.completedAt + 90_000 })
    expect(Object.keys(again.researchRecords ?? {})).toEqual(['r1'])
    expect(again.researchRecords?.r1.status).toBe('accepted')
    expect(again.researchRecords?.r1.completedAt).toBe(base.completedAt)
  })
})
