import type { Player } from '@/lib/game-types'

/** A completed habitat marker is written only after the authenticated field save is read back. */
export function clientContractsUnlocked(player: Pick<Player, 'firstOutpostPlacedAt'>): boolean {
  return typeof player.firstOutpostPlacedAt === 'number' && Number.isFinite(player.firstOutpostPlacedAt) && player.firstOutpostPlacedAt > 0
}

/** Both durable writes must be confirmed before the player-facing board gate may open. */
export async function commitFirstOutpostGate(
  fieldSaved: () => Promise<boolean>,
  accountProgressSaved: () => Promise<boolean>,
): Promise<boolean> {
  if (!await fieldSaved()) return false
  return accountProgressSaved()
}

export type HabitatConstructionStep = 'foundation' | 'choose-habitat' | 'power-habitat' | 'completing-habitat' | 'complete'

/** The player chooses the habitat after the TakeOn foundation exists; power then drives the engine's completion timer. */
export function habitatConstructionStep(input: { hasFrame: boolean; selected: boolean; hasPower: boolean; complete: boolean }): HabitatConstructionStep {
  if (input.complete) return 'complete'
  if (!input.hasFrame) return 'foundation'
  if (!input.selected) return 'choose-habitat'
  return input.hasPower ? 'completing-habitat' : 'power-habitat'
}
