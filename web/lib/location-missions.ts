import type { Mission } from '@/lib/data/types'
import type { Player } from '@/lib/game-types'
import type { ProgramStep } from '@/lib/mission-board-view'
import { orbiterComplete } from '@/lib/mission-order'
import { probeTargetForMission } from '@/lib/probes/survey-probe'
import { SATURN_IMAGER_MISSION_ID, TRANSIT_TELESCOPE_MISSION_ID } from '@/lib/runtimeCatalog'

/** Associate existing agency flights with the body they actually fly to. */
export function agencyStepLocation(step: ProgramStep, missions: readonly Mission[]): string | null {
  const target = missions.find(mission => mission.id === step.id)?.targetId ?? probeTargetForMission(step.id)
  // These are deployment lanes around Earth, including the Saturn imager:
  // its data comes from Saturn, but its spacecraft is deployed in Earth orbit.
  if (target?.startsWith('earth-orbit-')) return 'earth'
  if (target) return target
  if (step.id === TRANSIT_TELESCOPE_MISSION_ID || step.id === SATURN_IMAGER_MISSION_ID) return 'earth'
  return null
}

export type CompletedRunKind = 'flyby' | 'orbiter' | 'lander' | 'other'

/** The object a completed run left behind, and where the board shows it. */
export interface CompletedRunObject {
  kind: 'probe' | 'site'
  label: string
  anchor: string
}

export interface LocationCompletedRun {
  key: string
  id: string
  title: string
  kind: CompletedRunKind
  kindLabel: string
  completedAt: number | null
  rewardXp: number
  outcome: string | null
  object: CompletedRunObject | null
}

export const COMPLETED_RUN_LABEL: Record<CompletedRunKind, string> = {
  flyby: 'Flyby',
  orbiter: 'Orbiter',
  lander: 'Lander',
  other: 'Program',
}

/** The board anchor for the orbital probe panel and the landing site panel. */
export const ORBITAL_PROBE_ANCHOR = 'location-orbital-probe'
export const LANDING_SITE_ANCHOR = 'location-outpost-site'

export function completedRunKind(id: string, mission?: Mission): CompletedRunKind {
  if (id.startsWith('flyby-')) return 'flyby'
  if (id.startsWith('orbiter-')) return 'orbiter'
  if (id.startsWith('lander-') || /landing|rover|outpost/i.test(id) || mission?.payload?.type === 'rover') return 'lander'
  return 'other'
}

export function formatCompletedRunDate(value: number): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Date not recorded'
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/**
 * Completed runs at one location, newest first per step, with the date, reward
 * and the object each run left behind (orbital probe or landing site).
 */
export function locationCompletedRuns(
  steps: readonly ProgramStep[],
  player: Player,
  missions: readonly Mission[],
  targetId: string,
): LocationCompletedRun[] {
  const records = (player.completedMissions ?? []).filter(record => !record.failed)
  const landing = player.landedSites?.[targetId]
  const hasLandingSite = !!landing && Number.isFinite(landing.landedAt) && landing.landedAt > 0
  const runs: LocationCompletedRun[] = []
  for (const step of steps) {
    const mission = missions.find(item => item.id === step.id)
    const kind = completedRunKind(step.id, mission)
    const matches = records
      .filter(record => record.id === step.id && (record.targetId === targetId || !record.targetId))
      .sort((a, b) => b.completedAt - a.completedAt)
    const object: CompletedRunObject | null = kind === 'orbiter'
      ? { kind: 'probe', label: 'View orbital probe', anchor: ORBITAL_PROBE_ANCHOR }
      : kind === 'lander' && hasLandingSite
        ? { kind: 'site', label: 'View landing site', anchor: LANDING_SITE_ANCHOR }
        : null
    const entries: Array<(typeof matches)[number] | null> = matches.length > 0 ? matches : [null]
    entries.forEach((record, index) => {
      runs.push({
        key: `${step.id}-${record?.runId ?? record?.completedAt ?? 'step'}-${index}`,
        id: step.id,
        title: step.title,
        kind,
        kindLabel: COMPLETED_RUN_LABEL[kind],
        completedAt: record && Number.isFinite(record.completedAt) ? record.completedAt : null,
        rewardXp: record?.researchXpAwarded ?? mission?.programReward?.researchXP ?? 0,
        outcome: mission?.programReward?.outcome ?? null,
        object,
      })
    })
  }
  return runs
}

/** The orbital insertion probe that a completed orbiter run left at the location. */
export function orbitalProbeAt(
  player: Pick<Player, 'completedMissions'>,
  missions: readonly Mission[],
  targetId: string,
): { deployedAt: number | null; rewardXp: number } | null {
  if (!orbiterComplete(player, targetId)) return null
  const id = `orbiter-${targetId}`
  const record = (player.completedMissions ?? [])
    .filter(item => !item.failed && item.id === id && (item.targetId === targetId || !item.targetId))
    .sort((a, b) => b.completedAt - a.completedAt)[0]
  const mission = missions.find(item => item.id === id)
  return {
    deployedAt: record && Number.isFinite(record.completedAt) ? record.completedAt : null,
    rewardXp: record?.researchXpAwarded ?? mission?.programReward?.researchXP ?? 0,
  }
}
