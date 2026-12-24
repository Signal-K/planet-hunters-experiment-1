import type { Mission, Target } from '@/lib/data'
import type { Player } from '@/lib/game-types'
import { constructionPartsDelivered } from '@/lib/mission-planner'
import { missionResearchXPForRun, outpostResearchGrantId } from '@/lib/systems/MissionCompletionSystem'
import type { SyncLedger } from '@/lib/sync/ledger'
import { missionRunIdForCompletion } from '@/lib/systems/MissionRunLifecycle'

/** A mission's category describes its purpose, not the current location of its rocket. */
export function debriefStatus({ shipDestroyed, orbitalDeployment, homeSettled, dismantled }: {
  shipDestroyed: boolean
  orbitalDeployment: boolean
  homeSettled: boolean
  dismantled: boolean
}) {
  const recycled = homeSettled || dismantled
  return {
    status: shipDestroyed ? 'Hull lost · cargo recovered'
      : orbitalDeployment ? 'Commissioned · instrument online'
      : homeSettled ? 'Returned to Earth · cargo unloaded'
      : dismantled ? 'Teardown complete · settle mission' : 'Mission complete',
    destinationLabel: homeSettled ? 'Returned from' : 'Mission destination',
    canTeardown: !shipDestroyed && !orbitalDeployment && !recycled,
  }
}

/** Exact construction-site receipt, never the account-wide first-outpost flag. */
export function debriefProgramOutcome(mission: Mission, target: Target, player: Pick<Player, 'outposts' | 'deliveryReceipts'> & Partial<Pick<Player, 'completedMissions' | 'missionsDone' | 'missionRunId' | 'missionStartedAt'>>, failed = false, ledger?: SyncLedger | null) {
  const plan = mission.customPlan
  const runId = missionRunIdForCompletion({ missionRunId: player.missionRunId, missionsDone: player.missionsDone ?? 0 }, mission.id)
  const rewardXP = missionResearchXPForRun(mission, player, runId, ledger, failed)
  if (plan?.work === 'deliver' && plan.outpostKit && plan.zone) {
    const builtSite = Object.values(player.outposts ?? {}).find(site => site.targetId === plan.targetId && site.zone === plan.zone && site.builtAt > 0)
    const built = !!builtSite
    const earnedXP = builtSite && player.missionStartedAt && builtSite.builtAt >= player.missionStartedAt ? ledger?.grants?.[outpostResearchGrantId(plan.targetId, plan.zone)]?.researchXP ?? 0 : 0
    const delivered = constructionPartsDelivered(player, plan.targetId, plan.zone)
    const name = target.id === plan.targetId ? target.name : plan.targetId
    return {
      title: built ? 'Outpost built' : delivered ? 'Outpost kit delivered' : 'Outpost delivery',
      detail: built ? `The ${plan.zone} outpost on ${name} is built and saved.`
        : delivered ? `The kit is at the ${plan.zone} site on ${name}. Construction is not complete yet.`
        : `Construction at the ${plan.zone} site on ${name} is not confirmed.`,
      rewardXP,
      earnedXP,
      built,
    }
  }
  return { title: 'Program outcome', detail: failed ? 'No successful program completion was recorded.' : mission.programReward?.outcome ?? '', rewardXP, earnedXP: 0, built: false }
}
