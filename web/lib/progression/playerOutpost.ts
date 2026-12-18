import type { GameState, Player } from '@/lib/game-types'
import type { MissionZone } from '@/lib/data/mission-zone'
import { ROCKET_PRICES } from '@/lib/data/economy'
import { grantLedgerCounters } from '@/lib/sync/ledger'
import { settlementSiteId } from '@/lib/systems/MiningSettlementSystem'

/** A completed habitat marker is written only after the authenticated field save is read back. */
export function clientContractsUnlocked(player: Pick<Player, 'firstOutpostPlacedAt'>): boolean {
  return typeof player.firstOutpostPlacedAt === 'number' && Number.isFinite(player.firstOutpostPlacedAt) && player.firstOutpostPlacedAt > 0
}

/** One-time launch grant paid when the first outpost is confirmed, so the first client job's Explorer is always affordable. */
export const FIRST_OUTPOST_CLIENT_GRANT_ID = 'first-outpost-client-grant'
export const FIRST_OUTPOST_CLIENT_GRANT = ROCKET_PRICES.explorerAfterTraining

export function firstOutpostClientGrantEligible(player: Pick<Player, 'firstOutpostPlacedAt' | 'outposts'>): boolean {
  return clientContractsUnlocked(player) || Object.keys(player.outposts ?? {}).length > 0
}

/** Add the grant once through the sync ledger; the grant id also protects legacy saves and cross-device merges. */
export function withFirstOutpostClientGrant<T extends GameState>(state: T): T {
  if (!firstOutpostClientGrantEligible(state.player) || state.syncLedger?.grants?.[FIRST_OUTPOST_CLIENT_GRANT_ID]) return state
  return grantLedgerCounters(state, FIRST_OUTPOST_CLIENT_GRANT_ID, { francs: FIRST_OUTPOST_CLIENT_GRANT })
}

export interface FirstOutpostPlacement {
  targetId: string
  zone: MissionZone
}

/** Record the first outpost timestamp, its site and the launch grant in one shared step. */
export function withFirstOutpostPlaced<T extends GameState>(state: T, outpost?: FirstOutpostPlacement, placedAt = Date.now()): T {
  const firstOutpostPlacedAt = state.player.firstOutpostPlacedAt ?? placedAt
  const outposts = { ...(state.player.outposts ?? {}) }
  if (outpost) {
    const siteId = settlementSiteId(outpost.targetId, outpost.zone)
    if (!outposts[siteId]) outposts[siteId] = { ...outpost, builtAt: firstOutpostPlacedAt }
  }
  return withFirstOutpostClientGrant({ ...state, player: { ...state.player, firstOutpostPlacedAt, outposts } })
}

type FirstOutpostSupplyState = Pick<Player, 'stash' | 'firstOutpostPlacedAt' | 'firstOutpostKitGrantedAt' | 'landedSites' | 'outposts'>
  & Partial<Pick<Player, 'completedMissions' | 'hasLanded'>>

/** Standalone site landings and legacy lander/rover records both count as landed. */
export function hasFirstOutpostLanding(player: Pick<Player, 'landedSites'> & Partial<Pick<Player, 'completedMissions' | 'hasLanded'>>): boolean {
  if (Object.values(player.landedSites ?? {}).some(site => Number.isFinite(site?.landedAt) && (site.landedAt ?? 0) > 0)) return true
  if (player.hasLanded === true) return true
  return (player.completedMissions ?? []).some(record => !record.failed && /lander|landing|rover|outpost/i.test(record.id))
}

function firstOutpostSupplyEligible(player: FirstOutpostSupplyState): boolean {
  if (clientContractsUnlocked(player) || Object.keys(player.outposts ?? {}).length > 0) return false
  return hasFirstOutpostLanding(player)
}

/** Construction supplies for the first outpost, delivered from the Surface Silo after touchdown. */
export const FIRST_OUTPOST_SUPPLY_KIT = { aluminium: 4, silicon: 4, nickel: 2 } as const

/** Top the Surface Silo up to the first outpost parts kit until the first outpost is built. */
export function firstOutpostSupplyKit(player: FirstOutpostSupplyState): Record<string, number> | null {
  if (!firstOutpostSupplyEligible(player)) return null
  const stash = player.stash ?? {}
  const grant: Record<string, number> = {}
  for (const [mineral, required] of Object.entries(FIRST_OUTPOST_SUPPLY_KIT)) {
    const missing = Math.max(0, required - (stash[mineral] ?? 0))
    if (missing > 0) grant[mineral] = missing
  }
  return Object.keys(grant).length ? grant : null
}

/**
 * Grant the kit once, after a landing and before the first outpost. The saved
 * timestamp also tops up older saves that landed before the kit existed.
 */
export function withFirstOutpostSupplyKit<T extends FirstOutpostSupplyState>(player: T, grantedAt = Date.now()): T & Pick<Player, 'firstOutpostKitGrantedAt'> {
  if (!firstOutpostSupplyEligible(player) || player.firstOutpostKitGrantedAt) return player
  const kit = firstOutpostSupplyKit(player)
  const stash = { ...(player.stash ?? {}) }
  for (const [mineral, amount] of Object.entries(kit ?? {})) stash[mineral] = (stash[mineral] ?? 0) + amount
  return { ...player, stash, firstOutpostKitGrantedAt: grantedAt }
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
