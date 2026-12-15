import type { Player } from '@/lib/game-types'
import type { RocketModel } from '@/lib/data/types'
import { rocketUnlocked } from '@/lib/data/rockets'

/**
 * Research XP is spent here: a player can open a bigger hull before its
 * mission gate. The hull keeps its normal franc price and pad level, so this
 * buys time, not a free rocket.
 */
export const ROCKET_RESEARCH_XP: Record<string, number> = {
  prospector: 8,
  surveyor: 40,
}

type ResearchPlayer = Pick<Player, 'missionsDone' | 'unlockedBlueprints' | 'researchXP'>

/** XP cost to open this hull early, or 0 when it is already open or not offered. */
export function rocketResearchCost(
  model: Pick<RocketModel, 'id' | 'locked' | 'missionsRequired'>,
  player: Pick<ResearchPlayer, 'missionsDone' | 'unlockedBlueprints'>,
): number {
  if (model.locked) return 0
  if (rocketUnlocked(model, player)) return 0
  return ROCKET_RESEARCH_XP[model.id] ?? 0
}

/** The cheapest hull the player can research now, if any. */
export function nextRocketResearch(
  models: readonly Pick<RocketModel, 'id' | 'locked' | 'missionsRequired' | 'name'>[],
  player: ResearchPlayer,
): { model: Pick<RocketModel, 'id' | 'locked' | 'missionsRequired' | 'name'>; cost: number } | null {
  const offers = models
    .map(model => ({ model, cost: rocketResearchCost(model, player) }))
    .filter(offer => offer.cost > 0)
    .sort((a, b) => a.cost - b.cost)
  return offers[0] ?? null
}
