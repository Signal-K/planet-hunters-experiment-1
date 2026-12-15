// First-run progression follows exploration: deploy an imaging satellite,
// chart the Moon, and complete a Moon flyby before opening the outer system,
// asteroid belt, and special events. Legacy training fields remain readable
// so older saves keep their earned progression.

import { SELF_DIRECTED_START_MISSIONS_DONE } from '@/lib/data/mission-generator'
import { isTrainingComplete, type FlightPlanProgress, type TrainingTryId } from './FlightPlanSystem'

/** The structure whose placement completes the Storage stage. Kept here (not
 *  imported from EconomySystem) so EconomySystem can depend on this module. */
export type AgencyTrainingStage = TrainingTryId | 'launchpad' | 'extraction' | 'transport' | 'storage' | 'free-ops'

export const AGENCY_TRAINING_STAGES: readonly AgencyTrainingStage[] = ['mining', 'part', 'free-ops']

const AGENCY_TRAINING_LABELS: Record<AgencyTrainingStage, string> = {
  mining: 'Mining try',
  scan: 'Planet scan try',
  part: 'Agency rocket',
  launchpad: 'Place Launchpad',
  extraction: 'Extraction',
  transport: 'Transport',
  storage: 'Build Storage Silo',
  'free-ops': 'Exploration',
}

/** Missions completed before the Transport lesson (the two-stop mine-and-haul
 *  job, KES-313) starts: Extraction is the single mission before it. */
export const TRANSPORT_LESSON_MISSIONS_DONE = 1

/** Missions that put a player in Exploration under the pre-SSL-332 onboarding
 *  (M1, M2 Prospector, M3). Those saves keep Exploration without a silo. */
export const LEGACY_SELF_DIRECTED_MISSIONS_DONE = 3

export interface AgencyTrainingPlayer {
  placed?: string[]
  missionsDone: number
  flightPlan?: FlightPlanProgress
  completedMissions?: Array<{ id: string; targetId?: string }>
}

function finiteMissionsDone(player: AgencyTrainingPlayer): number {
  return Number.isFinite(player.missionsDone) ? player.missionsDone : 0
}

function flightPlanStarted(plan: AgencyTrainingPlayer['flightPlan']): boolean {
  if (!plan) return false
  if (plan.activeSince || plan.replayTry) return true
  const completed = plan.completed
  return !!(completed?.mining || completed?.scan || completed?.part)
}

/** Exploration opens after the first close pass at any body, so a player who
 * charts the Moon or an inner planet first is not dead-ended at the surface
 * gate. Old training saves keep their earlier three-mission unlock. A
 * launchpad alone is only the starting equipment and does not expose the
 * whole solar system. */
export function explorationUnlockedByProgression(player: AgencyTrainingPlayer): boolean {
  const completedFirstFlyby = player.completedMissions?.some(record => record.id.startsWith('flyby-')) ?? false
  const completedMoonExpedition = player.completedMissions?.some(record => record.targetId === 'moon' && record.id !== 'story-planet-scan-satellite-launch') ?? false
  // Mission count is the durable boundary for pre-SSL-332 saves. A flight
  // plan added later must not make a veteran account replay onboarding.
  return completedFirstFlyby || completedMoonExpedition || isTrainingComplete(player.flightPlan) || finiteMissionsDone(player) >= LEGACY_SELF_DIRECTED_MISSIONS_DONE
}

/** The optional training track is done (or the save predates it). */
function trainingFinished(player: AgencyTrainingPlayer): boolean {
  if (isTrainingComplete(player.flightPlan)) return true
  if (flightPlanStarted(player.flightPlan)) return false
  return finiteMissionsDone(player) >= LEGACY_SELF_DIRECTED_MISSIONS_DONE
}

/** True after both guided missions, until the Surface Silo is placed.
 *  The hub Build button opens the build screen. Placing the silo does not
 *  unlock Exploration. */
export function awaitingStorageSilo(player: AgencyTrainingPlayer): boolean {
  if ((player.placed ?? []).includes('surface-silo')) return false
  return finiteMissionsDone(player) >= SELF_DIRECTED_START_MISSIONS_DONE
}

/** The training stage the player is currently on (the first incomplete one). */
export function agencyTrainingStage(player: AgencyTrainingPlayer): AgencyTrainingStage {
  if (trainingFinished(player)) return 'free-ops'
  if (!player.flightPlan?.completed?.mining) return 'mining'
  return 'part'
}

export interface AgencyTrainingStep {
  stage: AgencyTrainingStage
  label: string
  status: 'done' | 'current' | 'upcoming'
}

/** The whole track with per-stage status, for a progress rail. */
export function agencyTrainingTrack(player: AgencyTrainingPlayer): AgencyTrainingStep[] {
  const currentIndex = AGENCY_TRAINING_STAGES.indexOf(agencyTrainingStage(player))
  return AGENCY_TRAINING_STAGES.map((stage, index) => ({
    stage,
    label: AGENCY_TRAINING_LABELS[stage],
    status: index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'upcoming',
  }))
}

/** `popup` value that reopens the training track and Exploration activities
 *  from the menu (the replayable review of training). */
export const AGENCY_TRAINING_POPUP = 'agency-training'

export type SelfDirectedActivityId = 'client-work' | 'space-telescope' | 'transport'

export interface SelfDirectedActivity {
  id: SelfDirectedActivityId
  label: string
  body: string
  cta: string
  /** Where the activity opens. The telescope starts at the Launchpad (where
   *  its launch lives) until one is in orbit. */
  screen: 'missions' | 'launchpad' | 'instrument-hub'
}

export interface SelfDirectedActivityPlayer {
  refineryBuilt?: boolean
  transitSatelliteLaunchedAt?: number | null
}

/** The three activities Exploration offers immediately, in display order. */
export function selfDirectedActivities(player: SelfDirectedActivityPlayer): SelfDirectedActivity[] {
  return [
    {
      id: 'client-work',
      label: 'Client work',
      body: 'Take a paid contract: mine a client’s order and deliver it.',
      cta: 'Open contracts',
      screen: 'missions',
    },
    {
      id: 'transport',
      label: 'Transport work',
      body: 'Take a two-stop client haul when your program needs a change of pace.',
      cta: 'Open contracts',
      screen: 'missions',
    },
  ]
}
