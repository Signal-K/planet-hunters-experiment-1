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

/**
 * A body is charted when any completed visit mapped it: a survey scan, a flyby,
 * or existing personal probe downloads. A chart unlocks surface work.
 */
export function locationScanned(player: Pick<Player, 'chartedBodies' | 'probes'>, targetId: string): boolean {
  return targetId === 'earth' || (targetId.startsWith('earth-orbit-') || targetId.endsWith('-shower-field')) || !!player.chartedBodies?.[targetId]
    || Object.keys(player.probes?.[targetId]?.readings ?? {}).length > 0
}

/**
 * Only a real survey scan pays the scan rewards (research XP and the manual
 * follow-up). A flyby charts the body but its chart pays 0 XP, so it never
 * counts as scanned here.
 */
export function surveyScanned(player: Pick<Player, 'chartedBodies' | 'probes'>, targetId: string): boolean {
  if ((player.chartedBodies?.[targetId]?.researchXpAwarded ?? 0) > 0) return true
  if (Object.keys(player.probes?.[targetId]?.readings ?? {}).length > 0) return true
  return targetId === 'earth' || targetId.startsWith('earth-orbit-') || targetId.endsWith('-shower-field')
}

/** Deployment is the prerequisite itself; training and the Earth programme bootstrap the fleet. */
export function missionNeedsScan(player: Pick<Player, 'explorationUnlocked' | 'chartedBodies' | 'probes'>, mission: Pick<Mission, 'payload' | 'customPlan' | 'deliveryTargetId'> & { id?: string }, targetId: string): boolean {
  // A flyby is the first visit: its close pass charts the body, so an uncharted
  // destination must not block it.
  if (mission.id?.startsWith('flyby-')) return false
  if (mission.customPlan?.work === 'survey' || mission.payload?.instrumentId === 'survey-probe') return false
  // This mission is the way an uncharted body gets its first scan. Requiring
  // chart data here creates a circular prerequisite that blocks the launch.
  if (mission.payload?.instrumentId === 'planet-scan-satellite') return false
  return [targetId, mission.deliveryTargetId].some(id => !!id && !locationScanned(player, id))
}

/**
 * A body is opened for surface work in this order: fly by it, then land. The
 * close pass is the first visit and charts the ground, so it comes before any
 * lander or rover is sent down (Liam, 12 Dec 2026).
 */
export function flybyComplete(player: Pick<Player, 'completedMissions'>, targetId: string | undefined): boolean {
  if (!targetId) return false
  return (player.completedMissions ?? []).some(record => record.targetId === targetId && record.id.startsWith('flyby-'))
}

/**
 * A close pass maps the ground: a completed flyby charts the body it visited.
 * The scan still pays the research XP, so the flyby itself awards none.
 */
export function chartBodyFromFlyby(
  chartedBodies: Player['chartedBodies'],
  targetId: string | undefined,
  chartedAt: number,
): Player['chartedBodies'] {
  if (!targetId || chartedBodies?.[targetId]) return chartedBodies
  return { ...chartedBodies, [targetId]: { chartedAt, researchXpAwarded: 0 } }
}

export function scanProgress(player: Pick<Player, 'activeScan'>, _now: number): number {
  return Math.min(1, (player.activeScan?.readings ?? 0) / SCAN_READINGS)
}

/** The same orbital phase drives the scene and the capture check. No click-count shortcut. */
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
  if (!scan || scan.targetId !== targetId || !scanSignal(state.player, now).ready) return state
  return { ...state, player: { ...state.player, activeScan: { ...scan, readings: (scan.readings ?? 0) + 1, lastReadingAt: now } } }
}

export function applyStartScan(state: GameState, targetId: string, now: number = Date.now()): GameState {
  const player = state.player
  if (!scanInstrumentLaunched(player) || player.activeScan || surveyScanned(player, targetId)) return state
  return { ...state, player: { ...player, activeScan: { targetId, startedAt: now, readings: 0 } } }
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

/** Finish after three manually captured readings: chart the body, award research XP, and sometimes ask for a manual confirmation. */
export function applyResolveScan(state: GameState, now: number = Date.now(), targets?: readonly Target[]): GameState {
  const scan = state.player.activeScan
  if (!scan || (scan.readings ?? 0) < SCAN_READINGS) return state
  const charted = {
    ...state.player.chartedBodies,
    [scan.targetId]: { chartedAt: now, researchXpAwarded: SURVEY_SCAN_RESEARCH_XP },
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
