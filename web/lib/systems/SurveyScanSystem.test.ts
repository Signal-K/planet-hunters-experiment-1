import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, normalizeAndRepair, mergeRemoteState } from '@/lib/game-state'
import type { GameState } from '@/lib/game-types'
import { applyStartScan, applyCaptureScan, applyAimScan, missionNeedsScan, locationScanned, surveyScanned, scanSignal, scanSectorTarget, scanAimDistance, applyResolveScan, scanProgress, SCAN_AIM_TOLERANCE_DEGREES, SCAN_START_AIM, applyScanFollowUpBonus, followUpProject, scanAsksFollowUp, FOLLOW_UP_BONUS_FRAGMENTS, flybyComplete } from './SurveyScanSystem'

const state = (player: object) => ({ player } as unknown as GameState)

it('requires three aimed manual captures; waiting alone never charts a location', () => {
  const start = 1000
  let scanning = applyStartScan(state({ explorationUnlocked: true, planetScanSatelliteLaunchedAt: 1, researchXP: 0 }), 'mercury', start)
  expect(scanning.player.activeScan?.aim).toBe(SCAN_START_AIM)
  expect(scanSectorTarget(3)).toBe(scanSectorTarget(0))
  expect(scanSignal(scanning.player, start + 240_000).ready).toBe(false)
  expect(applyResolveScan(scanning, start + 240_000)).toBe(scanning)
  expect(applyCaptureScan(scanning, 'mars', start + 2000)).toBe(scanning)
  expect(applyCaptureScan(scanning, 'mercury', start + 5000)).toBe(scanning)
  for (const reading of [0, 1, 2]) {
    const aimed = applyAimScan(scanning, 'mercury', scanSectorTarget(reading))
    const at = start + 2000 * (reading + 1)
    expect(scanSignal(aimed.player, at).ready).toBe(true)
    scanning = applyCaptureScan(aimed, 'mercury', at)
  }
  expect(scanProgress(scanning.player, start)).toBe(1)
  const done = applyResolveScan(scanning, start + 8000)
  expect(done.player.activeScan).toBeNull()
  expect(done.player.chartedBodies?.mercury).toBeDefined()
  expect(done.player.chartedBodies?.mars).toBeUndefined()
  expect(applyResolveScan(done, start + 240_000)).toBe(done)
  expect(applyStartScan(done, 'mercury', start + 240_000)).toBe(done)
})

it('captures only when the player aims the dish at the lit sector, whatever the clock says', () => {
  const start = 1000
  const scanning = applyStartScan(state({ explorationUnlocked: true, planetScanSatelliteLaunchedAt: 1, researchXP: 0 }), 'mercury', start)
  const aimedAway = applyAimScan(scanning, 'mercury', 200)
  expect(scanSignal(aimedAway.player, start).ready).toBe(false)
  expect(applyCaptureScan(aimedAway, 'mercury', start)).toBe(aimedAway)
  const aimed = applyAimScan(aimedAway, 'mercury', 60 + SCAN_AIM_TOLERANCE_DEGREES - 1)
  expect(scanAimDistance(aimed.player.activeScan?.aim, 0)).toBe(SCAN_AIM_TOLERANCE_DEGREES - 1)
  expect(scanSignal(aimed.player, start + 9999).ready).toBe(true)
  const captured = applyCaptureScan(aimed, 'mercury', start + 9999)
  expect(captured.player.activeScan?.readings).toBe(1)
  // The next sector is 120 degrees away, so the same aim is no longer aligned.
  expect(scanSignal(captured.player, start + 99_999).ready).toBe(false)
  expect(applyCaptureScan(captured, 'mercury', start + 99_999)).toBe(captured)
})

it('gates every mission family on the chosen body for new and established players', () => {
  const player = { explorationUnlocked: true, chartedBodies: {}, probes: {} }
  const missions = [
    {}, { payload: { type: 'rover' as const, name: 'Rover', cargoCost: 0 } },
    { payload: { type: 'satellite' as const, name: 'Imager', cargoCost: 0 } },
    { payload: { type: 'deep-space-survey' as const, name: 'Scope', cargoCost: 0 } },
    { customPlan: { id: 'self-plan-test', targetId: 'mars', work: 'deliver' as const, mineral: 'iron', amount: 1, createdAt: 1 } },
  ]
  for (const mission of missions) {
    expect(missionNeedsScan(player, mission, 'mars')).toBe(true)
    expect(missionNeedsScan({ ...player, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } } }, mission, 'mars')).toBe(false)
    expect(missionNeedsScan(player, mission, 'earth')).toBe(false)
    expect(missionNeedsScan(player, mission, 'leonids-shower-field')).toBe(false)
  }
  expect(missionNeedsScan(player, { payload: { type: 'satellite', name: 'Probe', cargoCost: 0, instrumentId: 'survey-probe' } }, 'mars')).toBe(false)
  expect(missionNeedsScan(player, { payload: { type: 'satellite', name: 'Scanning satellite', cargoCost: 0, instrumentId: 'planet-scan-satellite' } }, 'mars')).toBe(false)
  expect(missionNeedsScan({ ...player, explorationUnlocked: false }, {}, 'mars')).toBe(true)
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
  const scanning = applyCaptureScan(applyAimScan(applyStartScan(base, 'mars', 1000), 'mars', scanSectorTarget(0)), 'mars', 3667)
  const reloaded = normalizeAndRepair(JSON.parse(JSON.stringify(scanning)))
  expect(reloaded.player.activeScan?.readings).toBe(1)
  const stale = { ...base, player: { ...base.player, activeScan: { targetId: 'mars', startedAt: 1000, readings: 0 } } }
  expect(mergeRemoteState(reloaded, stale).player.activeScan?.readings).toBe(1)
  const complete = applyResolveScan({ ...reloaded, player: { ...reloaded.player, activeScan: { targetId: 'mars', startedAt: 1000, readings: 3 } } }, 15000)
  const merged = mergeRemoteState(complete, stale)
  expect(locationScanned(merged.player, 'mars')).toBe(true)
  expect(merged.player.activeScan).toBeNull()
  expect(missionNeedsScan({ ...base.player, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } } }, { deliveryTargetId: 'vesta' }, 'mars')).toBe(true)
})

it('does not revive a cleared expired scan from the cloud, while allowing a later new scan', () => {
  const base = structuredClone(DEFAULT_STATE)
  const old = { ...base, player: { ...base.player, activeScan: { targetId: 'expired-target', startedAt: 1000, readings: 1 } } }
  const cleared = { ...base, player: { ...base.player, activeScan: null, scanCancelledAt: 2000 } }
  expect(mergeRemoteState(cleared, old).player.activeScan).toBeNull()
  const later = { ...old, player: { ...old.player, activeScan: { targetId: 'mars', startedAt: 3000, readings: 1 } } }
  expect(mergeRemoteState(cleared, later).player.activeScan?.targetId).toBe('mars')
})

it('holds a flyby until the scanning satellite charts the body', () => {
  const player = { explorationUnlocked: true, chartedBodies: {}, probes: {} }
  const flyby = { id: 'flyby-mars', payload: { type: 'deep-space-survey' as const, name: 'Flyby instruments', cargoCost: 0 } }
  expect(missionNeedsScan(player, flyby, 'mars')).toBe(true)
  expect(missionNeedsScan({ ...player, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } } }, flyby, 'mars')).toBe(false)
})

it('never counts a chart without scan XP as a survey scan', () => {
  const flyby = { chartedBodies: { mars: { chartedAt: 500, researchXpAwarded: 0 } }, probes: {} }
  expect(locationScanned(flyby, 'mars')).toBe(true)
  expect(surveyScanned(flyby, 'mars')).toBe(false)
  const scanned = { chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, probes: {} }
  expect(surveyScanned(scanned, 'mars')).toBe(true)
  expect(surveyScanned({ chartedBodies: {}, probes: { mars: { launchedAt: 1, readings: { '0,0': { readAt: 2 } } } } } as never, 'mars')).toBe(true)
  expect(surveyScanned({ chartedBodies: {} }, 'earth')).toBe(true)
})

it('still runs the survey scan on a body charted without scan XP', () => {
  const base = { ...structuredClone(DEFAULT_STATE), player: { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, planetScanSatelliteLaunchedAt: 1, chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 0 } } } }
  const started = applyStartScan(base, 'moon', 1000)
  expect(started.player.activeScan?.targetId).toBe('moon')
  expect(started.player.chartedBodies?.moon.researchXpAwarded).toBe(0)
  const done = applyResolveScan({ ...started, player: { ...started.player, activeScan: { targetId: 'moon', startedAt: 1000, readings: 3 } } }, 15000)
  expect(done.player.chartedBodies?.moon.researchXpAwarded).toBe(12)
  expect(done.player.researchXP).toBe((DEFAULT_STATE.player.researchXP ?? 0) + 12)
})

it('leaves an uncharted body for the scanning satellite, not a flyby', () => {
  const player = { explorationUnlocked: true, chartedBodies: {}, probes: {} }
  expect(missionNeedsScan(player, { id: 'flyby-mars', payload: { type: 'deep-space-survey' as const, name: 'Flyby instruments', cargoCost: 0 } }, 'mars')).toBe(true)
  expect(missionNeedsScan(player, { id: 'story-survey-scope', payload: { type: 'deep-space-survey' as const, name: 'Scope', cargoCost: 0 } }, 'mars')).toBe(true)
})

it('counts only a completed flyby at that same body', () => {
  const record = (id: string, targetId: string) => ({ id, title: id, targetId, completedAt: 1, runId: `${id}:1` })
  const player = { completedMissions: [record('flyby-mars', 'mars'), record('self-directed-bulk-run', 'mars')] }
  expect(flybyComplete(player, 'mars')).toBe(true)
  expect(flybyComplete(player, 'moon')).toBe(false)
  expect(flybyComplete(player, undefined)).toBe(false)
})

import { ledgerValues, mergeLedgers, stampLedger } from '@/lib/sync/ledger'

it('deduplicates a real completed body scan across offline devices and old completion replays', () => {
  const base = stampLedger({ ...DEFAULT_STATE, player: { ...DEFAULT_STATE.player, researchXP: 0, chartedBodies: {}, activeScan: { targetId: 'mars', startedAt: 1000, readings: 3 } } }, 'seed')
  const a = applyResolveScan(base, 2000)
  const b = applyResolveScan(base, 3000)
  expect(a.player.researchXP).toBe(12)
  expect(ledgerValues(mergeLedgers(a.syncLedger, b.syncLedger)!).researchXP).toBe(12)
  const stale = { ...a, player: { ...a.player, activeScan: base.player.activeScan } }
  expect(applyResolveScan(stale, 4000).player.researchXP).toBe(12)
})
