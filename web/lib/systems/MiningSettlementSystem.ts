import { isInnerSystemBody } from '@/lib/inner-system'
// Mining settlements: a rover stationed at a built outpost mines a steady
// supply. In the early game each production cycle auto-converts the raw ore
// into building supplies for the Surface Silo; off-world refineries (a later
// feature) will take the raw output instead. See
// notes/decisions/Rover outposts become mining settlements (2026-12-17).md.

import type { GameState, MiningSettlement, OutpostRecord, Player, StagedRocket } from '@/lib/game-types'
import { MISSION_ZONES, type MissionZone } from '@/lib/data/mission-zone'
import { grantLedgerCounters } from '@/lib/sync/ledger'

export const SETTLEMENT_CYCLE_MS = 60 * 60 * 1000
/** Raw ore one settlement mines per production cycle. */
export const SETTLEMENT_RAW_OUTPUT: Readonly<Record<string, number>> = { aluminium: 2, silicon: 2, nickel: 2 }
/** Early-game auto-conversion: every 2 raw ore become 1 building supply. */
export const SETTLEMENT_RAW_PER_SUPPLY = 2
/** Longest absence a settlement catches up on; older missed cycles are dropped. */
export const SETTLEMENT_MAX_CATCHUP_CYCLES = 24

export function settlementSupplyOutput(rawOutput: Record<string, number> = SETTLEMENT_RAW_OUTPUT): Record<string, number> {
  return Object.fromEntries(Object.entries(rawOutput).flatMap(([mineral, amount]) => {
    const supplies = Math.floor((Number.isFinite(amount) ? amount : 0) / SETTLEMENT_RAW_PER_SUPPLY)
    return supplies > 0 ? [[mineral, supplies]] : []
  }))
}

/** Building supplies delivered into the Surface Silo each cycle before refineries arrive. */
export const SETTLEMENT_BUILDING_SUPPLIES: Readonly<Record<string, number>> = settlementSupplyOutput(SETTLEMENT_RAW_OUTPUT)

export function settlementSiteId(targetId: string, zone: MissionZone): string {
  return `solar:${targetId}:${zone}`
}

export function sanitizeOutposts(raw: unknown): Record<string, OutpostRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, OutpostRecord> = {}
  for (const [siteId, value] of Object.entries(raw)) {
    const outpost = value as Partial<OutpostRecord> | undefined
    if (!outpost || typeof outpost.targetId !== 'string' || !/^[a-z0-9-]+$/.test(outpost.targetId)) continue
    if (!MISSION_ZONES.includes(outpost.zone as MissionZone)) continue
    if (settlementSiteId(outpost.targetId, outpost.zone as MissionZone) !== siteId) continue
    if (!Number.isFinite(outpost.builtAt) || (outpost.builtAt as number) <= 0) continue
    out[siteId] = { targetId: outpost.targetId, zone: outpost.zone as MissionZone, builtAt: outpost.builtAt as number }
  }
  return out
}

export function mergeOutposts(a: unknown, b: unknown): Record<string, OutpostRecord> {
  const merged = sanitizeOutposts(a)
  for (const [siteId, remote] of Object.entries(sanitizeOutposts(b))) {
    const local = merged[siteId]
    merged[siteId] = local ? { ...local, builtAt: Math.min(local.builtAt, remote.builtAt) } : remote
  }
  return merged
}

/** Old saves kept only the first-outpost timestamp; the Moon was the only outpost site then. */
export function outpostsForPlayer(raw: unknown, firstOutpostPlacedAt: unknown, landedSites: Player['landedSites']): Record<string, OutpostRecord> {
  const outposts = sanitizeOutposts(raw)
  const moon = landedSites?.moon
  if (!Object.keys(outposts).length && typeof firstOutpostPlacedAt === 'number' && Number.isFinite(firstOutpostPlacedAt) && firstOutpostPlacedAt > 0
    && moon && MISSION_ZONES.includes(moon.zone)) {
    const siteId = settlementSiteId('moon', moon.zone)
    outposts[siteId] = { targetId: 'moon', zone: moon.zone, builtAt: firstOutpostPlacedAt }
  }
  return outposts
}

export function hasOutpostAtTarget(player: Pick<Player, 'outposts'>, targetId: string): boolean {
  return Object.values(sanitizeOutposts(player.outposts)).some(outpost => outpost.targetId === targetId)
}

function sanitizeRawOutput(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...SETTLEMENT_RAW_OUTPUT }
  const out: Record<string, number> = {}
  for (const [mineral, amount] of Object.entries(raw)) {
    if (/^[a-z0-9_-]+$/.test(mineral) && Number.isInteger(amount) && (amount as number) > 0) out[mineral] = amount as number
  }
  return Object.keys(out).length ? out : { ...SETTLEMENT_RAW_OUTPUT }
}

export function sanitizeMiningSettlements(raw: unknown): Record<string, MiningSettlement> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, MiningSettlement> = {}
  for (const [siteId, value] of Object.entries(raw)) {
    const settlement = value as Partial<MiningSettlement> | undefined
    if (!settlement || settlement.siteId !== siteId || typeof settlement.targetId !== 'string' || !/^[a-z0-9-]+$/.test(settlement.targetId)) continue
    if (!MISSION_ZONES.includes(settlement.zone as MissionZone)) continue
    if (settlementSiteId(settlement.targetId, settlement.zone as MissionZone) !== siteId) continue
    if (typeof settlement.roverId !== 'string' || !settlement.roverId) continue
    const establishedAt = Number.isFinite(settlement.establishedAt) && (settlement.establishedAt as number) >= 0 ? settlement.establishedAt as number : 0
    const lastCycleAt = Number.isFinite(settlement.lastCycleAt) && (settlement.lastCycleAt as number) >= establishedAt ? settlement.lastCycleAt as number : establishedAt
    const cycles = Number.isInteger(settlement.cycles) && (settlement.cycles as number) >= 0 ? settlement.cycles as number : 0
    out[siteId] = {
      siteId, targetId: settlement.targetId, zone: settlement.zone as MissionZone, roverId: settlement.roverId,
      establishedAt, lastCycleAt, cycles, rawOutput: sanitizeRawOutput(settlement.rawOutput),
    }
  }
  return out
}

export function mergeMiningSettlements(a: unknown, b: unknown): Record<string, MiningSettlement> {
  const merged = sanitizeMiningSettlements(a)
  for (const [siteId, remote] of Object.entries(sanitizeMiningSettlements(b))) {
    const local = merged[siteId]
    if (!local) { merged[siteId] = remote; continue }
    // One device may be ahead on paid cycles while an offline device caught up
    // to a later clock (and dropped cycles past its cap). Keep both maxima so
    // the next cycle index stays past every grant already paid.
    const remoteAhead = remote.cycles > local.cycles || (remote.cycles === local.cycles && remote.lastCycleAt > local.lastCycleAt)
    merged[siteId] = {
      ...(remoteAhead ? remote : local),
      establishedAt: Math.min(local.establishedAt, remote.establishedAt),
      cycles: Math.max(local.cycles, remote.cycles),
      lastCycleAt: Math.max(local.lastCycleAt, remote.lastCycleAt),
    }
  }
  return merged
}

export function activeMiningSettlement(player: Pick<Player, 'miningSettlements'>, siteId: string): MiningSettlement | null {
  return sanitizeMiningSettlements(player.miningSettlements)[siteId] ?? null
}

export function settlementNextCycleAt(settlement: MiningSettlement): number {
  return settlement.lastCycleAt + SETTLEMENT_CYCLE_MS
}

const ROVER_PAYLOAD_DRILL = 'cargo-module-t1'

/** Staged launchpad rovers that fit a rover-payload drill for this destination. */
export function eligibleOutpostRovers(player: Pick<Player, 'stagedRockets'>, targetId: string): StagedRocket[] {
  if (!isInnerSystemBody(targetId)) return []
  return (player.stagedRockets ?? []).filter(vehicle => vehicle.location === 'launchpad' && vehicle.targetId === targetId
    && vehicle.payload?.type === 'rover' && vehicle.rocket.drill === ROVER_PAYLOAD_DRILL)
}

/** Station a loaded rover at the built outpost for its destination. Returns null when no rover or outpost fits. */
export function dispatchRoverToOutpost(player: Player, vehicleId: string, now: number, preferredSiteId?: string): Player | null {
  if (player.activeMission) return null
  const stored = player.stagedRockets?.find(candidate => candidate.id === vehicleId)
  const vehicle = stored ? eligibleOutpostRovers(player, stored.targetId).find(candidate => candidate.id === vehicleId) : undefined
  if (!vehicle) return null
  const targetId = vehicle.targetId
  const landedZone = player.landedSites?.[targetId]?.zone
  const outpost = Object.values(sanitizeOutposts(player.outposts))
    .filter(candidate => candidate.targetId === targetId && (!preferredSiteId || settlementSiteId(candidate.targetId, candidate.zone) === preferredSiteId))
    .sort((a, b) => Number(b.zone === landedZone) - Number(a.zone === landedZone) || a.builtAt - b.builtAt)[0]
  if (!outpost) return null
  const siteId = settlementSiteId(outpost.targetId, outpost.zone)
  const settlements = sanitizeMiningSettlements(player.miningSettlements)
  if (settlements[siteId]) return null
  const settlement: MiningSettlement = {
    siteId, targetId: outpost.targetId, zone: outpost.zone, roverId: vehicle.id,
    establishedAt: now, lastCycleAt: now, cycles: 0, rawOutput: { ...SETTLEMENT_RAW_OUTPUT },
  }
  const selected = player.selectedStagedRocketId === vehicle.id
  return {
    ...player,
    stagedRockets: player.stagedRockets?.filter(candidate => candidate.id !== vehicle.id),
    selectedStagedRocketId: selected ? undefined : player.selectedStagedRocketId,
    pendingLaunch: selected ? false : player.pendingLaunch,
    ...(selected ? { pendingRocketId: undefined, pendingRocketLocation: undefined, pendingRocketSource: undefined } : {}),
    miningSettlements: { ...settlements, [siteId]: settlement },
  }
}

/** Pay every due production cycle once via ledger grants. Safe to call repeatedly and to merge across devices. */
export function settleMiningSettlements(state: GameState, now: number): GameState {
  const settlements = sanitizeMiningSettlements(state.player.miningSettlements)
  let next = state
  let changed = false
  const updated: Record<string, MiningSettlement> = { ...settlements }
  for (const settlement of Object.values(settlements)) {
    if (!isInnerSystemBody(settlement.targetId) || settlement.roverId.startsWith('field-rover:')) continue
    const latestClientDue = Math.max(0, ...Object.values(state.player.idleClientSites?.[settlement.siteId]?.jobs ?? {}).filter(job=>job.roverId===settlement.roverId).map(job=>job.dueAt))
    if (latestClientDue > settlement.lastCycleAt) {
      updated[settlement.siteId] = { ...settlement, lastCycleAt: latestClientDue }
      changed = true
      continue
    }
    const elapsed = now - settlement.lastCycleAt
    if (elapsed < SETTLEMENT_CYCLE_MS) continue
    const totalCycles = Math.floor(elapsed / SETTLEMENT_CYCLE_MS)
    const cycles = Math.min(totalCycles, SETTLEMENT_MAX_CATCHUP_CYCLES)
    const counters = Object.fromEntries(Object.entries(settlementSupplyOutput(settlement.rawOutput)).map(([mineral, amount]) => [`stash.${mineral}`, amount]))
    for (let index = 1; index <= cycles; index++) {
      next = grantLedgerCounters(next, `settlement:${settlement.siteId}:${settlement.cycles + index}`, counters)
    }
    // An absence longer than the catch-up cap drops the missed cycles; the clock restarts at the last boundary.
    const lastCycleAt = totalCycles > SETTLEMENT_MAX_CATCHUP_CYCLES
      ? now - (elapsed % SETTLEMENT_CYCLE_MS)
      : settlement.lastCycleAt + totalCycles * SETTLEMENT_CYCLE_MS
    updated[settlement.siteId] = { ...settlement, cycles: settlement.cycles + cycles, lastCycleAt }
    changed = true
  }
  if (!changed) return state
  return { ...next, player: { ...next.player, miningSettlements: updated } }
}
