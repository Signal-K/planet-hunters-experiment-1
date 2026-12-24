import type { Catalog } from '@/lib/catalog'
import type { Mission } from '@/lib/data/types'
import type { Player } from '@/lib/game-types'
import { releaseRouteAllowed, RELEASE_REGION_LOCK, isInnerSystemBody } from '@/lib/inner-system'
import { flybyComplete, locationScanned, surveyScanned } from '@/lib/systems/SurveyScanSystem'

/** The order for one location. A body is charted, flown by, orbited, then landed on. */
export const LOCATION_ORDER = ['chart', 'flyby', 'orbiter', 'surface'] as const
export type LocationStage = typeof LOCATION_ORDER[number]

export interface LocationGate {
  blockedAt: 'region' | 'chart' | 'flyby' | 'orbiter' | 'visit' | 'outpost'
  line: string
}

type OrderPlayer = Pick<Player, 'chartedBodies' | 'probes' | 'completedMissions' | 'explorationUnlocked' | 'landedSites' | 'missionsDone' | 'landingResearched' | 'firstOutpostPlacedAt' | 'outposts'>
type OrderMission = Pick<Mission, 'id' | 'payload' | 'customPlan' | 'deliveryTargetId' | 'targetId' | 'category' | 'client'> & Partial<Pick<Mission, 'tag'>>
type FlybyCatalog = Pick<Catalog, 'missions'> & { targets?: Array<Pick<Catalog['targets'][number], 'id' | 'name' | 'type'>> }

export function hasFlybyMission(catalog: FlybyCatalog, targetId: string | undefined): boolean {
  if (!targetId) return false
  if (catalog.missions.some(mission => mission.id.startsWith('flyby-') && mission.targetId === targetId)) return true
  // The runtime catalog generates one flyby per planet and asteroid. The static
  // catalog does not hold those rows, so use the target type as the fallback.
  const target = catalog.targets?.find(item => item.id === targetId)
  return !!target && (target.type === 'planet' || target.type === 'asteroid')
    && target.id !== 'earth' && !target.id.startsWith('earth-orbit-') && !target.id.endsWith('-shower-field')
}

/** A scan is the prerequisite for a chart, not work that needs a chart itself. */
function isScanMission(mission: OrderMission): boolean {
  return mission.customPlan?.work === 'survey'
    || mission.payload?.instrumentId === 'survey-probe'
    || mission.payload?.instrumentId === 'planet-scan-satellite'
}

function isOrbiterMission(mission: OrderMission): boolean {
  return !!mission.id?.startsWith('orbiter-')
}

export function orbiterComplete(player: Pick<Player, 'completedMissions'>, targetId: string | undefined): boolean {
  if (!targetId) return false
  return (player.completedMissions ?? []).some(record => record.id === `orbiter-${targetId}`
    && !record.failed && (record.targetId === targetId || !record.targetId))
}

export function surfaceLandingComplete(player: Pick<Player, 'completedMissions' | 'landedSites'> & Partial<Pick<Player, 'outposts'>>, targetId: string): boolean {
  if (Object.values(player.outposts ?? {}).some(site => site.targetId === targetId && site.builtAt > 0)) return true
  if (Number.isFinite(player.landedSites?.[targetId]?.landedAt) && (player.landedSites?.[targetId]?.landedAt ?? 0) > 0) return true
  return (player.completedMissions ?? []).some(record => !record.failed
    && /lander|landing|rover|outpost/i.test(record.id)
    && (record.targetId === targetId || (!record.targetId && record.id.endsWith(`-${targetId}`))))
}

/** Only a lander or rover uses the ground. Orbital instruments stop at the chart. */
export function isSurfaceMission(mission: OrderMission): boolean {
  return mission.id?.startsWith('lander-')
    || mission.payload?.type === 'rover'
    || mission.category === 'free-mining'
    || mission.customPlan?.work === 'mine'
    || mission.customPlan?.work === 'deliver'
}

export function locationStage(
  player: Pick<Player, 'chartedBodies' | 'probes' | 'completedMissions'>,
  targetId: string,
  hasFlyby: boolean,
): LocationStage {
  if (!locationScanned(player, targetId)) return 'chart'
  if (hasFlyby && !flybyComplete(player, targetId)) return 'flyby'
  if (hasFlyby && !orbiterComplete(player, targetId) && !surfaceLandingComplete(player, targetId)) return 'orbiter'
  return 'surface'
}

/**
 * The one gate for a location mission. It returns the earliest unmet step and
 * the line the player sees. Orbital survey and scanning missions have no gate.
 */
export function isLocationClientMission(mission: OrderMission): boolean {
  return !!mission.client && mission.client !== 'mission-control' && mission.tag !== 'STORY'
    && mission.payload?.type !== 'satellite' && mission.payload?.type !== 'deep-space-survey'
}

export function missionLocationGate(
  player: OrderPlayer,
  mission: OrderMission,
  targetId: string | undefined,
  hasFlyby: boolean,
  targetName = 'this location',
): LocationGate | null {
  if (!releaseRouteAllowed(targetId, mission.targetId, mission.deliveryTargetId, mission.customPlan?.targetId)) return { blockedAt: 'region', line: RELEASE_REGION_LOCK }
  if (isScanMission(mission)) return null

  const clientJob = isLocationClientMission(mission)
  if (clientJob && targetId) {
    if (!player.firstOutpostPlacedAt) return { blockedAt: 'outpost', line: 'Complete your first outpost before accepting client contracts.' }
    for (const id of [targetId, mission.deliveryTargetId]) {
      if (!id || !isInnerSystemBody(id)) continue
      if (!surveyScanned(player, id)) return { blockedAt: 'chart', line: 'Scan this exact client location first.' }
      if (!surfaceLandingComplete(player, id)) return { blockedAt: 'visit', line: 'Land at this exact client location first.' }
    }
  }

  const ids = [targetId, mission.deliveryTargetId].filter((id): id is string => !!id)
  const missing = ids.find(id => !locationScanned(player, id))
  if (missing) {
    const isDelivery = missing !== targetId
    return {
      blockedAt: 'chart',
      line: isDelivery
        ? 'Chart the delivery location with the scanning satellite first.'
        : `Chart ${targetName} with the scanning satellite first.`,
    }
  }

  if (mission.id?.startsWith('flyby-')) return null

  if (isOrbiterMission(mission)) {
    if (targetId && hasFlyby && !flybyComplete(player, targetId)) return { blockedAt: 'flyby', line: `Fly by ${targetName} first.` }
    return null
  }

  if (mission.id?.startsWith('lander-') && !player.landingResearched && player.missionsDone < 2) {
    return { blockedAt: 'orbiter', line: 'Complete the flyby and orbital insertion before launching a lander.' }
  }

  if (targetId && hasFlyby && isSurfaceMission(mission) && !flybyComplete(player, targetId)) {
    return { blockedAt: 'flyby', line: `Fly by ${targetName} first.` }
  }

  if (targetId && hasFlyby && isSurfaceMission(mission) && !orbiterComplete(player, targetId) && !surfaceLandingComplete(player, targetId)) {
    return { blockedAt: 'orbiter', line: `Deploy the orbital probe at ${targetName} first.` }
  }

  return null
}

/** The gate for a mission the player picked, with the body they chose. */
export function missionPickGate(
  player: OrderPlayer,
  catalog: FlybyCatalog,
  mission: OrderMission | null,
  targetId: string | undefined,
): LocationGate | null {
  if (!mission) return null
  if (!releaseRouteAllowed(targetId, mission.targetId, mission.deliveryTargetId, mission.customPlan?.targetId)) return { blockedAt: 'region', line: RELEASE_REGION_LOCK }
  if (!targetId) return null
  const target = catalog.targets?.find(item => item.id === targetId)
  const name = target?.name
  return missionLocationGate(player, mission, targetId, hasFlybyMission(catalog, targetId), name)
}
