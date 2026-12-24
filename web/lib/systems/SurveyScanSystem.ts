import { grantLedgerCounters } from '@/lib/sync/ledger'
import { scanResearchGrantId } from '@/lib/systems/MissionCompletionSystem'
// Survey scans (SSL-512): Exploration deploys a dedicated orbital satellite to
// chart a body. The player separates the payload, then aims and transmits three
// readings. The body is charted and pays research XP. Pure over GameState, like
// the other systems.

import type { GameState, Player } from '@/lib/game-types'
import type { Mission } from '@/lib/data/types'
import type { Target } from '@/lib/data'
import { applyGainResearchXP } from './ProgressionSystem'

export const SCAN_READINGS = 3
/** Degrees either side of the sector centre that still count as aimed. */
export const SCAN_AIM_TOLERANCE_DEGREES = 18
/** Dish bearing when a scan starts, away from the first sector. */
export const SCAN_START_AIM = 250
export const FOLLOW_UP_BONUS_FRAGMENTS = 1

const SCAN_FIRST_SECTOR = 60
const SCAN_SECTOR_STEP = 120
const SCAN_COOLDOWN_MS = 1200

/** Bearing of the lit sector for the next reading, in degrees. */
export function scanSectorTarget(readings: number): number {
  return (SCAN_FIRST_SECTOR + readings * SCAN_SECTOR_STEP) % 360
}

function normalizeAim(aim: number): number {
  return ((aim % 360) + 360) % 360
}

function scanBearing(aim: number | undefined): number {
  return typeof aim === 'number' && Number.isFinite(aim) ? normalizeAim(aim) : SCAN_START_AIM
}

/** Degrees from the dish to the lit sector for this reading. */
export function scanAimDistance(aim: number | undefined, readings: number): number {
  return Math.abs(((scanBearing(aim) - scanSectorTarget(readings) + 540) % 360) - 180)
}

export type FollowUpProject = 'tess' | 'asteroid' | 'saturn'

export type ScanPlayer = Pick<Player, 'explorationUnlocked' | 'planetScanSatelliteLaunchedAt' | 'activeScan' | 'chartedBodies' | 'probes'>

/**
 * A survey-satellite scan or existing personal probe data charts a body.
 * A flyby is a later close pass and does not chart. A chart unlocks surface work.
 */
export function locationScanned(player: Pick<Player, 'chartedBodies' | 'probes'>, targetId: string): boolean {
  return targetId === 'earth' || (targetId.startsWith('earth-orbit-') || targetId.endsWith('-shower-field')) || !!player.chartedBodies?.[targetId]
    || Object.keys(player.probes?.[targetId]?.readings ?? {}).length > 0
}

/**
 * Only a real survey scan pays the scan rewards (research XP and the manual
 * follow-up). Older saves may hold a flyby chart with 0 XP; it is still not a scan.
 */
export function surveyScanned(player: Pick<Player, 'chartedBodies' | 'probes'>, targetId: string): boolean {
  if ((player.chartedBodies?.[targetId]?.researchXpAwarded ?? 0) > 0) return true
  if (Object.keys(player.probes?.[targetId]?.readings ?? {}).length > 0) return true
  return targetId === 'earth' || targetId.startsWith('earth-orbit-') || targetId.endsWith('-shower-field')
}

/** Deployment is the prerequisite itself; training and the Earth programme bootstrap the fleet. */
export function missionNeedsScan(player: Pick<Player, 'explorationUnlocked' | 'chartedBodies' | 'probes'>, mission: Pick<Mission, 'payload' | 'customPlan' | 'deliveryTargetId'> & { id?: string }, targetId: string): boolean {
  // The scanning satellite charts a body first. The flyby is a close pass
  // after the chart, so an uncharted destination must block it.
  if (mission.id?.startsWith('flyby-')) return [targetId, mission.deliveryTargetId].some(id => !!id && !locationScanned(player, id))
  if (mission.customPlan?.work === 'survey' || mission.payload?.instrumentId === 'survey-probe') return false
  // This mission is the way an uncharted body gets its first scan. Requiring
  // chart data here creates a circular prerequisite that blocks the launch.
  if (mission.payload?.instrumentId === 'planet-scan-satellite') return false
  return [targetId, mission.deliveryTargetId].some(id => !!id && !locationScanned(player, id))
}

/**
 * A body is opened for surface work in this order: chart it with the scanning
 * satellite, fly by it, then land. The close pass maps the ground for the
 * lander and rover (Liam, 12 Dec 2026).
 */
export function flybyComplete(player: Pick<Player, 'completedMissions'>, targetId: string | undefined): boolean {
  if (!targetId) return false
  return (player.completedMissions ?? []).some(record => !record.failed && record.id.startsWith('flyby-') && (
    record.targetId === targetId
    // Older completion rows stored the stable generated mission id but no
    // targetId. Accept only the exact per-target id when recovering them.
    || (!record.targetId && record.id === `flyby-${targetId}`)
  ))
}

export function scanProgress(player: Pick<Player, 'activeScan'>, _now: number): number {
  return Math.min(1, (player.activeScan?.readings ?? 0) / SCAN_READINGS)
}

/**
 * The dish bearing drives the scene and the capture check. The player aims the
 * satellite, so alignment is their action, not a timer. A save without a
 * bearing starts at 0 degrees and must be aimed before it can capture.
 */
export function scanSignal(player: Pick<Player, 'activeScan'>, now: number) {
  const scan = player.activeScan
  const readings = Math.min(SCAN_READINGS, Math.max(0, scan?.readings ?? 0))
  const bearing = scanBearing(scan?.aim)
  const target = scanSectorTarget(readings)
  const distance = scanAimDistance(scan?.aim, readings)
  return { bearing, target, distance, readings, ready: !!scan && readings < SCAN_READINGS && distance <= SCAN_AIM_TOLERANCE_DEGREES && now - (scan.lastReadingAt ?? -Infinity) >= SCAN_COOLDOWN_MS }
}

/** Point the dish. Only the active scan can be aimed, and only between readings. */
export function applyAimScan(state: GameState, targetId: string, aim: number): GameState {
  const scan = state.player.activeScan
  if (!scan || scan.targetId !== targetId || (scan.readings ?? 0) >= SCAN_READINGS || !Number.isFinite(aim)) return state
  const normalized = normalizeAim(aim)
  if (scan.aim === normalized) return state
  return { ...state, player: { ...state.player, activeScan: { ...scan, aim: normalized } } }
}

export function applyCaptureScan(state: GameState, targetId: string, now: number): GameState {
  const scan = state.player.activeScan
  if (!scan || scan.targetId !== targetId || !scanSignal(state.player, now).ready) return state
  return { ...state, player: { ...state.player, activeScan: { ...scan, readings: (scan.readings ?? 0) + 1, lastReadingAt: now } } }
}

export function applyStartScan(state: GameState, targetId: string, now: number = Date.now()): GameState {
  const player = state.player
  if (!scanInstrumentLaunched(player) || player.activeScan || surveyScanned(player, targetId)) return state
  return { ...state, player: { ...player, activeScan: { targetId, startedAt: now, readings: 0, aim: SCAN_START_AIM } } }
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
  if ((state.player.chartedBodies?.[scan.targetId]?.researchXpAwarded ?? 0) > 0) {
    return { ...state, player: { ...state.player, activeScan: null } }
  }
  const charted = {
    ...state.player.chartedBodies,
    [scan.targetId]: { chartedAt: now, researchXpAwarded: SURVEY_SCAN_RESEARCH_XP },
  }
  return grantLedgerCounters({ ...state, player: { ...state.player, activeScan: null, chartedBodies: charted } }, scanResearchGrantId(scan.targetId), { researchXP: SURVEY_SCAN_RESEARCH_XP })
}

const SURVEY_SCAN_RESEARCH_XP = 12

/** SSL-803: a finished scan sometimes asks the player to confirm it by hand in an instrument. */
const FOLLOW_UP_ONE_IN = 3

const FOLLOW_UP_BONUS_XP = 10

/** Planet and moon scans require the dedicated survey satellite in orbit. */
export function scanInstrumentLaunched(player: ScanPlayer): boolean {
  return !!player.planetScanSatelliteLaunchedAt
}
