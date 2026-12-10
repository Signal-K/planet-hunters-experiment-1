// Survey scans (SSL-512): Exploration deploys a dedicated orbital satellite to
// chart a body. A timed scan runs, the body is charted, and the player earns
// research XP. Pure over GameState, like the other systems.

import type { GameState, Player } from '@/lib/game-types'
import type { Mission } from '@/lib/data/types'
import type { Target } from '@/lib/data'
import { applyGainResearchXP } from './ProgressionSystem'

export const SURVEY_SCAN_DURATION_MS = 16_000
export const SCAN_READINGS = 3
export const FOLLOW_UP_BONUS_FRAGMENTS = 1
export type FollowUpProject = 'tess' | 'asteroid' | 'saturn'

export type ScanPlayer = Pick<Player, 'explorationUnlocked' | 'planetScanSatelliteLaunchedAt' | 'activeScan' | 'chartedBodies' | 'probes'>

/** Existing personal probe downloads are already satellite scan evidence. */
export function locationScanned(player: Pick<Player, 'chartedBodies' | 'probes'>, targetId: string): boolean {
  return targetId === 'earth' || (targetId.startsWith('earth-orbit-') || targetId.endsWith('-shower-field')) || !!player.chartedBodies?.[targetId]
    || Object.keys(player.probes?.[targetId]?.readings ?? {}).length > 0
}

/** Deployment is the prerequisite itself; training and the Earth programme bootstrap the fleet. */
export function missionNeedsScan(player: Pick<Player, 'explorationUnlocked' | 'chartedBodies' | 'probes'>, mission: Pick<Mission, 'payload' | 'customPlan' | 'deliveryTargetId'>, targetId: string): boolean {
  // Body charting is optional exploration; it never blocks a flight or plan.
  void player; void mission; void targetId
  return false
}

export function scanProgress(player: Pick<Player, 'activeScan'>, now: number): number {
  const scan = player.activeScan
  if (scan?.targetId === 'moon') return Math.min(1, Math.max(0, now - scan.startedAt) / SURVEY_SCAN_DURATION_MS)
  return Math.min(1, (scan?.readings ?? 0) / SCAN_READINGS)
}

/** Three-reading alignment remains in place for non-Moon survey instruments. */
export function scanSignal(player: Pick<Player, 'activeScan'>, now: number) {
  const scan = player.activeScan
  const readings = Math.min(SCAN_READINGS, Math.max(0, scan?.readings ?? 0))
  const bearing = scan ? ((Math.max(0, now - scan.startedAt) % SURVEY_SCAN_DURATION_MS) / SURVEY_SCAN_DURATION_MS * 360) : 0
  const target = 60 + readings * 120
  const distance = Math.abs(((bearing - target + 540) % 360) - 180)
  return { bearing, target, readings, ready: !!scan && readings < SCAN_READINGS && distance <= 55 && now - (scan.lastReadingAt ?? -Infinity) >= 1200 }
}

export function applyCaptureScan(state: GameState, targetId: string, now: number): GameState {
  const scan = state.player.activeScan
  if (targetId === 'moon' || !scan || scan.targetId !== targetId || !scanSignal(state.player, now).ready) return state
  return { ...state, player: { ...state.player, activeScan: { ...scan, readings: (scan.readings ?? 0) + 1, lastReadingAt: now } } }
}

export function applyStartScan(state: GameState, targetId: string, now: number = Date.now(), orbitPlane?: 'polar' | 'equatorial'): GameState {
  const player = state.player
  if (!scanInstrumentLaunched(player) || locationScanned(player, targetId)) return state
  if (player.activeScan) return state
  return { ...state, player: { ...player, activeScan: { targetId, startedAt: now, readings: 0, ...(targetId === 'moon' && orbitPlane ? { orbitPlane } : {}) } } }
}

export function applyCancelScan(state: GameState, now: number = Date.now()): GameState {
  if (!state.player.activeScan) return state
  return { ...state, player: { ...state.player, activeScan: null, scanCancelledAt: now } }
}

/** Which instrument analyses a scanned body: asteroids go to the deep-space scope, Saturn's moons to the imager, worlds to the transit scope. */
export function followUpProject(target: Pick<Target, 'id' | 'type'> | undefined): FollowUpProject {
  if (target?.type === 'asteroid') return 'asteroid'
  if (target && /enceladus|titan|saturn|mimas|rhea|dione|iapetus/.test(target.id)) return 'saturn'
  return 'tess'
}

/** Deterministic, so a reload cannot re-roll it: about one scan in three asks for a confirmation. */
export function scanAsksFollowUp(targetId: string, at: number): boolean {
  let h = 0
  for (const ch of `${targetId}:${Math.floor(at / 1000)}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % FOLLOW_UP_ONE_IN === 0
}

/** The player did a manual analysis in `project`: pay the bonus for the pending confirmation, once. */
export function applyScanFollowUpBonus(state: GameState, project: FollowUpProject): GameState {
  const pending = state.player.scanFollowUp
  if (!pending || pending.project !== project) return state
  const withFragments: GameState = {
    ...state,
    player: { ...state.player, scanFollowUp: null, researchFragments: (state.player.researchFragments ?? 0) + FOLLOW_UP_BONUS_FRAGMENTS },
  }
  return applyGainResearchXP(withFragments, FOLLOW_UP_BONUS_XP)
}

/** Moon charts finish on their persisted timer; other scans keep the three manual alignments. */
export function applyResolveScan(state: GameState, now: number = Date.now(), targets?: readonly Target[]): GameState {
  const scan = state.player.activeScan
  if (!scan) return state
  if (scan.targetId === 'moon') {
    if ((scan.readings ?? 0) < SCAN_READINGS && now - scan.startedAt < SURVEY_SCAN_DURATION_MS) return state
  } else if ((scan.readings ?? 0) < SCAN_READINGS) return state
  // Existing chart records from older saves are authoritative; never pay twice.
  if (locationScanned(state.player, scan.targetId)) return { ...state, player: { ...state.player, activeScan: null } }
  const charted = {
    ...state.player.chartedBodies,
    [scan.targetId]: { chartedAt: now, researchXpAwarded: SURVEY_SCAN_RESEARCH_XP, ...(scan.targetId === 'moon' ? { landmarkId: scan.orbitPlane === 'equatorial' ? 'moon-mare-quietum' : 'moon-lantern-ridge' } : {}) },
  }
  return applyGainResearchXP({ ...state, player: { ...state.player, activeScan: null, chartedBodies: charted } }, SURVEY_SCAN_RESEARCH_XP)
}

const SURVEY_SCAN_RESEARCH_XP = 12

/** SSL-803: a finished scan sometimes asks the player to confirm it by hand in an instrument. */
const FOLLOW_UP_ONE_IN = 3

const FOLLOW_UP_BONUS_XP = 10

/** Planet and moon scans require the dedicated survey satellite in orbit. */
export function scanInstrumentLaunched(player: ScanPlayer): boolean {
  return !!player.planetScanSatelliteLaunchedAt
}
