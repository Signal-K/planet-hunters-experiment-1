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

/** Legacy landings keep their existing interaction; standalone landings wait for the site shipment and its foundation stock. */
export function foundationBuildEnabled(input: { shipmentGate: boolean; shipmentRecorded: boolean; materialsReady: boolean }): boolean {
  return !input.shipmentGate || (input.shipmentRecorded && input.materialsReady)
}

/** The player chooses the habitat after the TakeOn foundation exists; power then drives the engine's completion timer. */
export function habitatConstructionStep(input: { hasFrame: boolean; selected: boolean; hasPower: boolean; complete: boolean }): HabitatConstructionStep {
  if (input.complete) return 'complete'
  if (!input.hasFrame) return 'foundation'
  if (!input.selected) return 'choose-habitat'
  return input.hasPower ? 'completing-habitat' : 'power-habitat'
}

/** Explain a refused drill when a saved rover arrives with a full hold. */
export function outpostMiningFailureHint(hold?: { used: number; capacity: number; silica?: number } | null): string {
  if (hold && hold.capacity > 0 && hold.used >= hold.capacity) {
    if ((hold.silica ?? 0) >= 2) return `Cargo hold full (${hold.used}/${hold.capacity}). Fuse glass from 2 silica to 1 glass to free space before drilling.`
    return `Cargo hold full (${hold.used}/${hold.capacity}). Free cargo space before drilling; there is not enough silica to fuse glass.`
  }
  return 'No material here. Move the rover and drill another exposed tile.'
}
