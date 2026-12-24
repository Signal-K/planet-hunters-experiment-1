import type { GameState, Player } from '@/lib/game-types'
import type { MissionZone } from '@/lib/data/mission-zone'
import { ROCKET_PRICES } from '@/lib/data/economy'
import { grantLedgerCounters } from '@/lib/sync/ledger'
import { OUTPOST_RESEARCH_XP, outpostResearchGrantId } from '@/lib/systems/MissionCompletionSystem'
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
  const siteId = outpost ? settlementSiteId(outpost.targetId, outpost.zone) : null
  const newlyBuilt = !!outpost && !!siteId && !outposts[siteId]
  if (newlyBuilt && outpost && siteId) outposts[siteId] = { ...outpost, builtAt: placedAt }
  const unlocked = withFirstOutpostClientGrant({ ...state, player: { ...state.player, firstOutpostPlacedAt, outposts } })
  // Award only a newly verified site, not a historical timestamp or migrated record.
  return newlyBuilt && outpost ? grantLedgerCounters(unlocked, outpostResearchGrantId(outpost.targetId, outpost.zone), { researchXP: OUTPOST_RESEARCH_XP }) : unlocked
}

/** Standalone site landings and legacy lander/rover records both count as landed. */
export function hasFirstOutpostLanding(player: Pick<Player, 'landedSites'> & Partial<Pick<Player, 'completedMissions' | 'hasLanded'>>): boolean {
  if (Object.values(player.landedSites ?? {}).some(site => Number.isFinite(site?.landedAt) && (site.landedAt ?? 0) > 0)) return true
  if (player.hasLanded === true) return true
  return (player.completedMissions ?? []).some(record => !record.failed && /lander|landing|rover|outpost/i.test(record.id))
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
