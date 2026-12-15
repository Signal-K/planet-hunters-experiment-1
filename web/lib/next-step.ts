import { isInnerSystemBody } from '@/lib/inner-system'
import type { Player, Screen } from '@/lib/game-types'
import { missionResumeScreen } from '@/lib/mission-resume'
import { TARGETS } from '@/lib/data'
import { rocketResearchId } from '@/lib/data/rockets'
import { ROCKET_RESEARCH_XP } from '@/lib/research/rocket-research'
import { orbiterComplete, surfaceLandingComplete } from '@/lib/mission-order'
import { flybyComplete } from '@/lib/systems/SurveyScanSystem'
import { supportsSolarField } from '@/lib/takeon/solarField'

/**
 * The one thing the player should do next. The Base shows this line so a
 * returning player never has to work out where the last mission left them.
 *
 * Order follows the location rule (chart -> flyby -> orbit -> surface) for every body
 * the player has charted, Moon first, then client work and research.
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
}

type NextStepPlayer = Pick<Player,
  'activeMission' | 'missionPhase' | 'activeScan' | 'planetScanSatelliteLaunchedAt'
  | 'chartedBodies' | 'probes' | 'completedMissions' | 'missionsDone'
  | 'explorationUnlocked' | 'researchXP' | 'unlockedBlueprints' | 'landedSites' | 'firstOutpostPlacedAt'>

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

/** Bodies the player has charted, with the opening destination first. */
function chartedBodies(player: NextStepPlayer): string[] {
  const ids = Object.keys(player.chartedBodies ?? {}).filter(id => isInnerSystemBody(id) && charted(player, id))
  for (const id of Object.keys(player.probes ?? {})) if (isInnerSystemBody(id) && charted(player, id) && !ids.includes(id)) ids.push(id)
  return ids.sort((a, b) => (a === OPENING_BODY_ID ? -1 : b === OPENING_BODY_ID ? 1 : 0))
}

export function nextStep(player: NextStepPlayer): NextStep {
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

  if (player.activeScan && isInnerSystemBody(player.activeScan.targetId)) {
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
  if (landed && !player.firstOutpostPlacedAt) return {
    id: 'outpost',
    eyebrow: 'STEP 5 · OUTPOST',
    title: `Start an outpost at ${placeName(landed)}`,
    detail: 'Open the destination to see available construction deliveries and site actions.',
    cta: 'View landing site',
    screen: 'missions',
    targetId: landed,
  }

  const openLanding = bodies.find(id => id !== 'venus' && orbiterComplete(player, id) && supportsSolarField(id) && !surfaceLandingComplete(player, id))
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

  if (!player.planetScanSatelliteLaunchedAt) {
    return {
      id: 'launch-scanner',
      eyebrow: 'STEP 1 · CHART',
      title: `Chart ${OPENING_BODY_NAME}`,
      detail: 'Fly the scanning satellite, separate it from the spent stage, aim its dish and send three readings to Earth. That unlocks missions at the body.',
      cta: 'Launch the scanner',
      screen: 'missions',
      targetId: OPENING_BODY_ID,
    }
  }

  if (bodies.length === 0) {
    return {
      id: 'chart',
      eyebrow: 'STEP 1 · CHART',
      title: `Scan ${OPENING_BODY_NAME}`,
      detail: 'The satellite is in orbit. Separate it, aim at the lit sector and transmit three readings to chart the body and earn research XP.',
      cta: 'Capture readings',
      screen: 'missions',
      targetId: OPENING_BODY_ID,
    }
  }

  if ((player.researchXP ?? 0) >= SURVEYOR_RESEARCH_XP && !player.unlockedBlueprints?.includes(rocketResearchId('surveyor'))) {
    return {
      id: 'research',
      eyebrow: 'RESEARCH READY',
      title: 'Spend your research XP',
      detail: `${player.researchXP} XP saved. Research the Surveyor hull in the Workshop to reach farther bodies sooner.`,
      cta: 'Open the Workshop',
      screen: 'hangar',
    }
  }


  if (player.firstOutpostPlacedAt) {
    return {
      id: 'client-job',
      eyebrow: 'CLIENT WORK',
      title: 'Take your first client job',
      detail: 'Clients pay francs for ore and cargo. A paid job turns a haul into an income.',
      cta: 'Open the board',
      screen: 'missions',
    }
  }

  return {
    id: 'next-body',
    eyebrow: 'NEXT',
    title: 'Choose the next body',
    detail: 'Chart a new location or spend research XP in the Workshop.',
    cta: 'Open the map',
    screen: 'missions',
  }
}
