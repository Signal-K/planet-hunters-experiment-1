import type { Player, Screen } from '@/lib/game-types'
import { missionResumeScreen } from '@/lib/mission-resume'
import { agencyTier } from '@/lib/agency/construction-translation'
import { ROCKET_IDS, ROCKET_MODELS, TARGETS } from '@/lib/data'
import { rocketPadLevel, rocketResearchId } from '@/lib/data/rockets'
import { ROCKET_RESEARCH_XP } from '@/lib/research/rocket-research'
import { isInnerSystemBody, releaseRouteAllowed } from '@/lib/inner-system'
import { canAgencyReachTarget } from '@/lib/rockets'
import { orbiterComplete, surfaceLandingComplete } from '@/lib/mission-order'
import { flybyComplete } from '@/lib/systems/SurveyScanSystem'
import { supportsSolarField } from '@/lib/takeon/solarField'
import {
  hasRealTessClassification,
  planetHuntersTelescopeInFlight,
  planetHuntersTelescopeOwned,
  planetHuntersUnlocked,
} from '@/lib/planet-hunters'

/**
 * The one thing the player should do next. The Base shows this line so a
 * returning player never has to work out where the last mission left them.
 *
 * Order follows the location rule (chart -> flyby -> orbit -> surface) for every
 * charted body the current agency rocket can reach, Moon first.
 */
export type NextStepId =
  | 'resume'
  | 'finish-scan'
  | 'launch-scanner'
  | 'chart'
  | 'flyby'
  | 'orbiter'
  | 'land'
  | 'outpost'
  | 'telescope'
  | 'observe'
  | 'research'
  | 'client-job'
  | 'next-body'

export interface NextStep {
  id: NextStepId
  /** Short label above the title, for example "STEP 2 · FLYBY". */
  eyebrow: string
  title: string
  detail: string
  cta: string
  screen: Screen
  targetId?: string
  /** Mission Board tab to open when the step lives on a board tab. */
  boardTab?: 'program'
}

type NextStepPlayer = Pick<Player,
  'activeMission' | 'missionPhase' | 'activeScan' | 'planetScanSatelliteLaunchedAt'
  | 'chartedBodies' | 'probes' | 'completedMissions' | 'missionsDone'
  | 'explorationUnlocked' | 'researchXP' | 'unlockedBlueprints' | 'landedSites' | 'firstOutpostPlacedAt'
  | 'clientMissions' | 'placed' | 'agencyLevels' | 'controlBuilt' | 'shipCustomizerParts' | 'communityBonus'
  | 'pausedMissionRuns' | 'transitSatelliteLaunchedAt' | 'deepSpaceTelescopeBuilt' | 'deepSpaceTelescopeLaunchedAt'
  | 'tessClassifications'>

export const OPENING_BODY_ID = 'moon'
export const OPENING_BODY_NAME = 'the Moon'
/** The Surveyor hull's research cost. The Workshop also offers it after 6 missions. */
export const SURVEYOR_RESEARCH_XP = ROCKET_RESEARCH_XP.surveyor

function placeName(id: string): string {
  if (id === OPENING_BODY_ID) return OPENING_BODY_NAME
  return TARGETS.find(target => target.id === id)?.name ?? id
}

function charted(player: NextStepPlayer, id: string): boolean {
  return !!player.chartedBodies?.[id]
    || Object.keys(player.probes?.[id]?.readings ?? {}).length > 0
}

function accessibleBody(player: NextStepPlayer, id: string): boolean {
  const target = TARGETS.find(item => item.id === id)
  if (!isInnerSystemBody(id) || !target || target.type === 'exoplanet') return false
  return canAgencyReachTarget(player, target)
}

/** Bodies that can host a lander and an outpost in the current product. */
function canHostOutpost(id: string): boolean {
  return id !== 'venus' && supportsSolarField(id)
}

/** Charted bodies the current rocket can reach, with the Moon first when it is ready. */
function chartedBodies(player: NextStepPlayer): string[] {
  const ids = [...new Set([...Object.keys(player.chartedBodies ?? {}), ...Object.keys(player.probes ?? {})])]
  return ids
    .filter(id => charted(player, id) && accessibleBody(player, id))
    .sort((a, b) => (a === OPENING_BODY_ID ? -1 : b === OPENING_BODY_ID ? 1 : 0))
}

export function nextStep(player: NextStepPlayer): NextStep {
  if (player.activeMission && !releaseRouteAllowed(player.activeMission.target?.id, player.activeMission.mission?.targetId, player.activeMission.mission?.deliveryTargetId)) return { id: 'next-body', eyebrow: 'ROUTE PAUSED', title: 'This flight is outside the release area', detail: 'Your old flight is preserved, but this release only permits inner-system travel.', cta: 'Open the map', screen: 'missions' }
  if (player.activeMission) {
    const targetName = player.activeMission.target?.name
    return {
      id: 'resume',
      eyebrow: 'IN FLIGHT',
      title: player.activeMission.label ?? 'A flight is waiting',
      detail: targetName ? `Your flight to ${targetName} is still running. Open it to carry on.` : 'Open the flight to carry on where it stopped.',
      cta: 'Resume flight',
      screen: missionResumeScreen(player),
      targetId: player.activeMission.target?.id,
    }
  }

  if (player.activeScan && accessibleBody(player, player.activeScan.targetId)) {
    const readings = Math.min(3, player.activeScan.readings ?? 0)
    return {
      id: 'finish-scan',
      eyebrow: 'SCAN IN PROGRESS',
      title: `Finish charting ${placeName(player.activeScan.targetId)}`,
      detail: `${readings} of 3 orbital readings sent to Earth. Charting opens the flyby. An orbiter comes before surface work.`,
      cta: 'Open the scan',
      screen: 'missions',
      targetId: player.activeScan.targetId,
    }
  }

  const bodies = chartedBodies(player)

  const landed = bodies.find(id => surfaceLandingComplete(player, id))
  if (landed && !player.firstOutpostPlacedAt) {
    const boardName = TARGETS.find(target => target.id === landed)?.name ?? landed
    return {
      id: 'outpost',
      eyebrow: 'STEP 5 · OUTPOST',
      title: `Start an outpost at ${placeName(landed)}`,
      detail: `Open ${placeName(landed)} and use Open site construction to place the habitat foundation and power it.`,
      cta: `Open ${boardName} missions`,
      screen: 'missions',
      targetId: landed,
    }
  }

  // First outpost -> Planet Hunters telescope -> first real observation. This
  // sits before the next-body prompts so the player never has to hunt for it.
  if (planetHuntersUnlocked(player)) {
    if (!planetHuntersTelescopeOwned(player) && !planetHuntersTelescopeInFlight(player)) {
      return {
        id: 'telescope',
        eyebrow: 'STEP 6 · TELESCOPE',
        title: 'Deploy the Planet Hunters telescope',
        detail: 'Your outpost is operating. Launch PH-1 into Earth orbit, then classify real TESS light curves from Base.',
        cta: 'Deploy telescope',
        screen: 'missions',
        boardTab: 'program',
      }
    }
    if (planetHuntersTelescopeOwned(player) && !hasRealTessClassification(player)) {
      return {
        id: 'observe',
        eyebrow: 'PLANET HUNTERS',
        title: 'Observe with the Planet Hunters telescope',
        detail: 'PH-1 is in orbit. Point it at a sky sector and review a real light curve. Your verdict is one review signal, not a confirmed planet.',
        cta: 'Open Planet Hunters',
        screen: 'tess-discovery',
      }
    }
  }

  const openLanding = bodies.find(id => canHostOutpost(id) && orbiterComplete(player, id) && !surfaceLandingComplete(player, id))
  if (openLanding) {
    return {
      id: 'land',
      eyebrow: 'STEP 4 · LAND',
      title: `Land on ${placeName(openLanding)}`,
      detail: 'Fit a lander and send it down to the surface. Plan construction deliveries after touchdown.',
      cta: 'Plan the landing',
      screen: 'missions',
      targetId: openLanding,
    }
  }

  const openOrbiter = bodies.find(id => flybyComplete(player, id) && !orbiterComplete(player, id) && !surfaceLandingComplete(player, id))
  if (openOrbiter) return {
    id: 'orbiter',
    eyebrow: 'STEP 3 · ORBIT',
    title: `Put a probe in orbit around ${placeName(openOrbiter)}`,
    detail: 'Establish a stable orbit before planning a standalone landing.',
    cta: 'Plan orbital insertion',
    screen: 'missions',
    targetId: openOrbiter,
  }

  const openFlyby = bodies.find(id => !flybyComplete(player, id))
  if (openFlyby) {
    return {
      id: 'flyby',
      eyebrow: 'STEP 2 · FLYBY',
      title: `Fly by ${placeName(openFlyby)}`,
      detail: 'The close pass maps the body and opens an orbital insertion.',
      cta: 'Plan the flyby',
      screen: 'missions',
      targetId: openFlyby,
    }
  }

  if (bodies.length > 0 && bodies.every(id => !canHostOutpost(id)) && !player.firstOutpostPlacedAt) {
    const bodyName = placeName(bodies[0])
    return {
      id: 'next-body',
      eyebrow: 'ORBIT ONLY',
      title: `${bodyName} cannot host an outpost`,
      detail: `${bodyName} is orbit-only. No lander or outpost is supported there. Open the map to chart a landing site your rocket can reach.`,
      cta: 'Open the map',
      screen: 'missions',
    }
  }

  if (!player.planetScanSatelliteLaunchedAt) {
    return {
      id: 'launch-scanner',
      eyebrow: 'STEP 1 · SCAN',
      title: 'Scan your first location',
      detail: 'Pick any location your rocket can reach. Fly the scanning satellite there, separate it from the spent stage, aim its dish and send three readings to Earth to unlock its missions.',
      cta: 'Choose a location',
      screen: 'missions',
    }
  }

  if (bodies.length === 0) {
    return {
      id: 'chart',
      eyebrow: 'STEP 1 · SCAN',
      title: 'Scan a location',
      detail: 'Choose any location your rocket can reach, aim at the lit sector and transmit three readings to chart it and earn research XP.',
      cta: 'Choose a location',
      screen: 'missions',
    }
  }

  const surveyor = ROCKET_MODELS.find(model => model.id === ROCKET_IDS.surveyor)
  const surveyorPadReady = !!surveyor && rocketPadLevel(surveyor) <= agencyTier(player, 'launch')
  if (surveyorPadReady && (player.researchXP ?? 0) >= SURVEYOR_RESEARCH_XP && !player.unlockedBlueprints?.includes(rocketResearchId('surveyor'))) {
    return {
      id: 'research',
      eyebrow: 'RESEARCH READY',
      title: 'Spend your research XP',
      detail: `${player.researchXP} XP saved. Research the Surveyor hull in the Workshop to reach farther bodies sooner.`,
      cta: 'Open the Workshop',
      screen: 'hangar',
    }
  }

  const hasClientWork = Object.values(player.clientMissions ?? {}).some(count => count > 0)
    || (player.completedMissions ?? []).some(record => !record.failed && !!record.clientName)
  if (player.firstOutpostPlacedAt && !hasClientWork) {
    return {
      id: 'client-job',
      eyebrow: 'CLIENT WORK',
      title: 'Take your first client job',
      detail: 'Clients pay francs for ore and cargo. Open the contract list to pick a job that turns a haul into income.',
      cta: 'Open the board',
      screen: 'missions',
    }
  }

  return {
    id: 'next-body',
    eyebrow: 'NEXT',
    title: 'Choose the next body',
    detail: player.firstOutpostPlacedAt
      ? 'Take another client job, chart another reachable location, or add range parts to your rocket to go farther.'
      : 'Chart another location your rocket can reach, or add range parts to your rocket to go farther.',
    cta: 'Open the map',
    screen: 'missions',
  }
}
