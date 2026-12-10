import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, normalizeAndRepair, mergeRemoteState } from '@/lib/game-state'
import type { GameState } from '@/lib/game-types'
import { applyStartScan, applyCancelScan, applyCaptureScan, missionNeedsScan, locationScanned, scanSignal, applyResolveScan, scanProgress, SURVEY_SCAN_DURATION_MS, applyScanFollowUpBonus, followUpProject, scanAsksFollowUp, FOLLOW_UP_BONUS_FRAGMENTS } from './SurveyScanSystem'

const state = (player: object) => ({ player } as unknown as GameState)

it('runs a Moon chart asynchronously from a chosen orbit and pays only once', () => {
  const start = 1000
  const scanning = applyStartScan(state({ explorationUnlocked: true, planetScanSatelliteLaunchedAt: 1, researchXP: 0 }), 'moon', start, 'equatorial')
  expect(SURVEY_SCAN_DURATION_MS).toBe(16_000)
  expect(scanning.player.activeScan?.orbitPlane).toBe('equatorial')
  expect(applyResolveScan(scanning, start + SURVEY_SCAN_DURATION_MS - 1)).toBe(scanning)
  expect(scanProgress(scanning.player, start + SURVEY_SCAN_DURATION_MS / 2)).toBe(0.5)
  expect(applyCaptureScan(scanning, 'moon', start + 2000)).toBe(scanning)
  const done = applyResolveScan(scanning, start + SURVEY_SCAN_DURATION_MS)
  expect(done.player.activeScan).toBeNull()
  expect(done.player.chartedBodies?.moon?.landmarkId).toBe('moon-mare-quietum')
  const polar = applyResolveScan(applyStartScan(state({ explorationUnlocked: true, planetScanSatelliteLaunchedAt: 1 }), 'moon', start, 'polar'), start + SURVEY_SCAN_DURATION_MS)
  expect(polar.player.chartedBodies?.moon?.landmarkId).toBe('moon-lantern-ridge')
  const awarded = done.player.researchXP
  const duplicate = applyResolveScan({ ...done, player: { ...done.player, activeScan: { targetId: 'moon', startedAt: start, readings: 0, orbitPlane: 'equatorial' } } }, start + 20_000)
  expect(duplicate.player.researchXP).toBe(awarded)
  expect(done.player.chartedBodies?.mars).toBeUndefined()
  expect(applyResolveScan(done, start + 240_000)).toBe(done)
  expect(applyStartScan(done, 'moon', start + 240_000)).toBe(done)
})

it('keeps the chosen orbit and timer across reload, and supports abort then retry', () => {
  const base = { ...structuredClone(DEFAULT_STATE), player: { ...structuredClone(DEFAULT_STATE.player), planetScanSatelliteLaunchedAt: 1 } }
  const started = applyStartScan(base, 'moon', 1000, 'equatorial')
  const restored = normalizeAndRepair(JSON.parse(JSON.stringify(started)))
  expect(restored.player.activeScan?.orbitPlane).toBe('equatorial')
  expect(applyResolveScan(restored, 1000 + SURVEY_SCAN_DURATION_MS - 1)).toBe(restored)
  const aborted = applyCancelScan(restored, 4000)
  expect(aborted.player.activeScan).toBeNull()
  expect(aborted.player.scanCancelledAt).toBe(4000)
  const retry = applyStartScan(aborted, 'moon', 5000, 'polar')
  expect(retry.player.activeScan?.orbitPlane).toBe('polar')
  expect(retry.player.activeScan?.startedAt).toBe(5000)
})

it('keeps charting optional for every mission family and established players', () => {
  const player = { explorationUnlocked: true, chartedBodies: {}, probes: {} }
  const missions = [
    {}, { payload: { type: 'rover' as const, name: 'Rover', cargoCost: 0 } },
    { payload: { type: 'satellite' as const, name: 'Imager', cargoCost: 0 } },
    { payload: { type: 'deep-space-survey' as const, name: 'Scope', cargoCost: 0 } },
    { customPlan: { id: 'self-plan-test', targetId: 'mars', work: 'deliver' as const, mineral: 'iron', amount: 1, createdAt: 1 } },
  ]
  for (const mission of missions) {
    expect(missionNeedsScan(player, mission, 'mars')).toBe(false)
    expect(missionNeedsScan({ ...player, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } } }, mission, 'mars')).toBe(false)
    expect(missionNeedsScan(player, mission, 'earth')).toBe(false)
    expect(missionNeedsScan(player, mission, 'leonids-shower-field')).toBe(false)
  }
  expect(missionNeedsScan(player, { payload: { type: 'satellite', name: 'Probe', cargoCost: 0, instrumentId: 'survey-probe' } }, 'mars')).toBe(false)
  expect(missionNeedsScan(player, { payload: { type: 'satellite', name: 'Scanning satellite', cargoCost: 0, instrumentId: 'planet-scan-satellite' } }, 'mars')).toBe(false)
  expect(missionNeedsScan({ ...player, explorationUnlocked: false }, {}, 'mars')).toBe(false)
  expect(locationScanned({ probes: { mars: { launchedAt: 1, readings: { '0,0': { readAt: 2 } } } } } as never, 'mars')).toBe(true)
})

describe('scan follow-up', () => {
  it('routes bodies to the instrument that analyses them', () => {
    expect(followUpProject({ id: 'ceres', type: 'asteroid' })).toBe('asteroid')
    expect(followUpProject({ id: 'enceladus', type: 'planet' })).toBe('saturn')
    expect(followUpProject({ id: 'mars', type: 'planet' })).toBe('tess')
  })
  it('is deterministic for the same scan', () => {
    expect(scanAsksFollowUp('mars', 5000)).toBe(scanAsksFollowUp('mars', 5000))
  })
  it('pays once, only for the matching instrument', () => {
    const s = state({ scanFollowUp: { targetId: 'mars', project: 'tess', at: 1 }, researchFragments: 2, researchXP: 0 })
    expect(applyScanFollowUpBonus(s, 'asteroid')).toBe(s)
    const paid = applyScanFollowUpBonus(s, 'tess')
    expect(paid.player.scanFollowUp).toBeNull()
    expect(paid.player.researchFragments).toBe(2 + FOLLOW_UP_BONUS_FRAGMENTS)
    expect(applyScanFollowUpBonus(paid, 'tess')).toBe(paid)
  })
})

it('preserves captured readings and completed location unlocks across save reload and stale cloud state', () => {
  const base = { ...structuredClone(DEFAULT_STATE), player: { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, planetScanSatelliteLaunchedAt: 1 } }
  const scanning = applyCaptureScan(applyStartScan(base, 'mars', 1000), 'mars', 3667)
  const reloaded = normalizeAndRepair(JSON.parse(JSON.stringify(scanning)))
  expect(reloaded.player.activeScan?.readings).toBe(1)
  const stale = { ...base, player: { ...base.player, activeScan: { targetId: 'mars', startedAt: 1000, readings: 0 } } }
  expect(mergeRemoteState(reloaded, stale).player.activeScan?.readings).toBe(1)
  const complete = applyResolveScan({ ...reloaded, player: { ...reloaded.player, activeScan: { targetId: 'mars', startedAt: 1000, readings: 3 } } }, 15000)
  const merged = mergeRemoteState(complete, stale)
  expect(locationScanned(merged.player, 'mars')).toBe(true)
  expect(merged.player.activeScan).toBeNull()
  expect(missionNeedsScan({ ...base.player, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } } }, { deliveryTargetId: 'vesta' }, 'mars')).toBe(false)
})

it('does not revive a cleared expired scan from the cloud, while allowing a later new scan', () => {
  const base = structuredClone(DEFAULT_STATE)
  const old = { ...base, player: { ...base.player, activeScan: { targetId: 'expired-target', startedAt: 1000, readings: 1 } } }
  const cleared = { ...base, player: { ...base.player, activeScan: null, scanCancelledAt: 2000 } }
  expect(mergeRemoteState(cleared, old).player.activeScan).toBeNull()
  const later = { ...old, player: { ...old.player, activeScan: { targetId: 'mars', startedAt: 3000, readings: 1 } } }
  expect(mergeRemoteState(cleared, later).player.activeScan?.targetId).toBe('mars')
})
