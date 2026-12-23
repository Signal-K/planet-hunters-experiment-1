import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, mergeRemoteState, normalizeState } from './game-state'
import { planetHuntersReceiptId } from './planet-hunters'
import { researchWeekKey } from './research/weekly'

const AT = Date.parse('2026-12-22T09:00:00Z')

describe('research receipts in saves', () => {
  it('normalizes saved receipts and drops malformed entries without touching legacy classifications', () => {
    const save = normalizeState({
      player: {
        tessClassifications: { 'legacy-subject': { subjectId: 'legacy-subject', verdict: 'planet', ranges: [], submittedAt: 1 } },
        researchRecords: {
          [planetHuntersReceiptId('sub-1')]: {
            receiptId: planetHuntersReceiptId('sub-1'), missionId: 'planet-hunters', missionVersion: 1, track: 'science',
            completedAt: AT, weekKey: researchWeekKey(AT), status: 'accepted', subjectId: 'sub-1', verdict: 'planet',
          },
          broken: { receiptId: 'broken', missionId: 'planet-hunters', track: 'nonsense', status: 'pending', completedAt: AT, missionVersion: 1 },
        },
      },
    } as never)
    expect(Object.keys(save.player.researchRecords ?? {})).toEqual([planetHuntersReceiptId('sub-1')])
    expect(save.player.tessClassifications?.['legacy-subject'].verdict).toBe('planet')
  })

  it('merges receipts monotonically across devices: accepted beats a stale pending copy', () => {
    const receiptId = planetHuntersReceiptId('sub-1')
    const base = {
      receiptId, missionId: 'planet-hunters', missionVersion: 1, track: 'science' as const,
      completedAt: AT, weekKey: researchWeekKey(AT), subjectId: 'sub-1', verdict: 'planet',
    }
    const local = {
      ...DEFAULT_STATE,
      player: {
        ...DEFAULT_STATE.player,
        tessClassifications: { 'sub-1': { subjectId: 'sub-1', verdict: 'planet' as const, ranges: [], submittedAt: AT } },
        researchRecords: { [receiptId]: { ...base, status: 'accepted' as const, resolvedAt: AT + 1000 } },
      },
    }
    const remote = {
      ...DEFAULT_STATE,
      player: {
        ...DEFAULT_STATE.player,
        researchRecords: { [receiptId]: { ...base, status: 'pending' as const } },
        researchStamps: { '2026-12-22': ['classification' as const] },
      },
    }
    const merged = mergeRemoteState(local, remote)
    expect(merged.player.researchRecords?.[receiptId].status).toBe('accepted')
    expect(merged.player.researchRecords?.[receiptId].resolvedAt).toBe(AT + 1000)
    expect(merged.player.tessClassifications?.['sub-1'].verdict).toBe('planet')
  })
})
