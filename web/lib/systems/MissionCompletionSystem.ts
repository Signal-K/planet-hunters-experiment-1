import type { Mission } from '@/lib/data'
import type { GameState } from '@/lib/game-types'
import { applyGainResearchXP } from './ProgressionSystem'

/** One successful flyby is the same-sized first science step as an orbital scan. */
export const FLYBY_RESEARCH_XP = 12

/** Resolve the reward shown at debrief and applied to the Research XP balance. */
export function missionResearchXPReward(mission: Pick<Mission, 'id' | 'programReward'> | null | undefined): number {
  const authored = mission?.programReward?.researchXP ?? 0
  const amount = mission?.id.startsWith('flyby-') ? Math.max(FLYBY_RESEARCH_XP, authored) : authored
  return Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0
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

  const amount = record.failed ? 0 : missionResearchXPReward(mission)
  const completedMissions = (state.player.completedMissions ?? []).map(item =>
    item.runId === runId ? { ...item, researchXpAwarded: amount } : item,
  )
  const recorded: GameState = { ...state, player: { ...state.player, completedMissions } }
  return applyGainResearchXP(recorded, amount)
}
