import { describe, expect, it } from 'vitest'
import { latestRadioReceipt, type RadioMeteorClassification } from './radio-meteors'
import { DEFAULT_STATE, mergeRemoteState, normalizeAndRepair } from './game-state'

const record = (subjectId: string, submittedAt: number, eventId?: string): RadioMeteorClassification => ({ subjectId, submittedAt, eventId, workflowId: '33017', imageUrl: '', filename: '', imageWidth: 949, imageHeight: 543, boxes: [] })
describe('radio contribution restoration', () => {
  it('restores the latest result for this event without relabeling legacy or another receiver', () => {
    const old = record('legacy', 50), ori = record('ori', 100, 'orionids-2026'), leo = record('leo', 10, 'leonids-2026')
    expect(latestRadioReceipt({ old, ori, leo }, 'leonids-2026')).toBe(leo)
    expect(latestRadioReceipt({ old, ori }, 'leonids-2026')).toBeNull()
  })
  it('survives save/reload and repeated receipt reads without changing fragment history', () => {
    const receipt = record('leo', Date.now(), 'leonids-2026')
    const state = normalizeAndRepair(JSON.parse(JSON.stringify({ ...DEFAULT_STATE, player: { ...DEFAULT_STATE.player, researchFragments: 17, showerFragments: { 'leonids-2026': { caught: 20, redeemed: 3 } }, radioMeteorClassifications: { leo: receipt } } })))
    const before = structuredClone(state.player)
    expect(latestRadioReceipt(state.player.radioMeteorClassifications ?? {}, 'leonids-2026')).toEqual(receipt)
    expect(latestRadioReceipt(state.player.radioMeteorClassifications ?? {}, 'leonids-2026')).toEqual(receipt)
    expect(state.player).toEqual(before)
    expect(state.player.showerFragments?.['leonids-2026']).toEqual({ caught: 20, redeemed: 3 })
  })
  it('keeps retired science records from both devices during sync', () => {
    const receipt = record('leo', 10, 'leonids-2026')
    const cell = (submittedAt: number) => ({ verdict: 'yes' as const, storm: true, submittedAt })
    const saved = normalizeAndRepair({ ...DEFAULT_STATE, player: { ...DEFAULT_STATE.player,
      radioMeteorClassifications: { leo: receipt }, saturnActiveFrameId: 'frame',
      saturnClassifications: { frame: { candidateId: 'frame', verdict: 'yes', submittedAt: 10, badgeTier: null, cells: { 0: cell(10) } } },
      moonSurveyCharts: { enceladus: { moonId: 'enceladus', frameId: 'old', completedAt: 12, tier: 'gold' } },
      transitSatelliteLevel: 3,
    } })
    const other = normalizeAndRepair({ ...DEFAULT_STATE, player: { ...DEFAULT_STATE.player,
      saturnClassifications: { frame: { candidateId: 'frame', verdict: 'yes', submittedAt: 20, badgeTier: null, cells: { 1: cell(20) } } },
    } })
    for (const merged of [mergeRemoteState(saved, other), mergeRemoteState(other, saved)]) {
      expect(merged.player.radioMeteorClassifications?.leo).toEqual(receipt)
      expect(Object.keys(merged.player.saturnClassifications?.frame.cells ?? {}).sort()).toEqual(['0', '1'])
      expect(merged.player.saturnActiveFrameId).toBe('frame')
      expect(merged.player.moonSurveyCharts?.enceladus?.frameId).toBe('old')
      expect(merged.player.transitSatelliteLevel).toBe(3)
      expect(merged.player.saturnClassifications?.frame.completedAt).toBeUndefined()
    }
  })

})
