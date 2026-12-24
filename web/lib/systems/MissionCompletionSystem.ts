import type { Mission } from '@/lib/data'
import type { GameState } from '@/lib/game-types'
import { grantLedgerCounters, type SyncLedger } from '@/lib/sync/ledger'
import type { Player } from '@/lib/game-types'

/** One successful flyby is the same-sized first science step as an orbital scan. */
export const FLYBY_RESEARCH_XP = 12
export const TELESCOPE_COMMISSION_RESEARCH_XP = 12
export const OUTPOST_RESEARCH_XP = 12
export const outpostResearchGrantId = (targetId: string, zone: string) => `research:outpost:${targetId}:${zone}`
export const scanResearchGrantId = (targetId: string) => `research:scan:${targetId}`
const isTelescopeCommission = (mission: Pick<Mission, 'id'>) => mission.id === 'story-transit-telescope-launch'
const commissionGrantId = 'research:commission:planet-hunters'
export const missionResearchGrantId = (mission: Pick<Mission, 'id'>, runId: string) => isTelescopeCommission(mission) ? commissionGrantId : `research:mission:${runId}`

/** Resolve the reward shown at debrief and applied to the Research XP balance. */
export function missionResearchXPReward(mission: Pick<Mission, 'id' | 'programReward'> | null | undefined): number {
  const authored = mission?.programReward?.researchXP ?? 0
  const amount = mission?.id.startsWith('flyby-') ? Math.max(FLYBY_RESEARCH_XP, authored)
    : mission && isTelescopeCommission(mission) ? Math.max(TELESCOPE_COMMISSION_RESEARCH_XP, authored) : authored
  return Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0
}

/** Resolve what this completion can actually earn, including prior stable
 * receipts. Historic completed telescope records are never retroactively paid. */
export function missionResearchXPForRun(mission: Pick<Mission, 'id' | 'programReward'> | null | undefined, player: Pick<Player, 'completedMissions'>, runId: string | undefined, ledger?: SyncLedger | null, failed = false): number {
  if (!mission || failed) return 0
  if (runId && (ledger?.grants?.[missionResearchGrantId(mission, runId)] || (player.completedMissions ?? []).some(record => record.runId === runId && typeof record.researchXpAwarded === 'number'))) return 0
  if (isTelescopeCommission(mission) && (player.completedMissions ?? []).some(record => record.id === mission.id && !record.failed && (!runId || record.runId !== runId))) return 0
  return missionResearchXPReward(mission)
}

/**
 * Apply the science reward to an already-recorded successful completion.
 * The completion record is the durable receipt, so duplicate debrief delivery
 * and reloads cannot credit Research XP twice.
 */
export function applyMissionCompletionResearchXP(
  state: GameState,
  mission: Pick<Mission, 'id' | 'programReward'> | null | undefined,
  runId: string | undefined,
): GameState {
  if (!mission || !runId) return state
  const record = state.player.completedMissions?.find(item => item.runId === runId)
  if (!record || typeof record.researchXpAwarded === 'number') return state

  const amount = missionResearchXPForRun(mission, state.player, runId, state.syncLedger, !!record.failed)
  const completedMissions = (state.player.completedMissions ?? []).map(item =>
    item.runId === runId ? { ...item, researchXpAwarded: amount } : item,
  )
  const recorded: GameState = { ...state, player: { ...state.player, completedMissions } }
  return amount > 0 ? grantLedgerCounters(recorded, missionResearchGrantId(mission, runId), { researchXP: amount }) : recorded
}
