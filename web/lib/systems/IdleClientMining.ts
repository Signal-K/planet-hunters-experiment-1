import type { GameState, Player, CompletedMissionRecord } from '@/lib/game-types'
import { sanitizeOutposts, activeMiningSettlement, SETTLEMENT_RAW_OUTPUT } from './MiningSettlementSystem'
import { surveyScanned } from './SurveyScanSystem'
import { grantLedgerCounters, type Counters } from '@/lib/sync/ledger'

export const IDLE_DRILL_COST = [100_000, 250_000] as const
export const IDLE_HOLD = 6
const ORDERS = {
  mercury: { mineral: 'nickel', amount: 6, tier: 1, duration: 30 * 60_000, francs: 600_000, client: 'Arcturus Battery Systems' },
  moon: { mineral: 'platinum', amount: 5, tier: 1, duration: 30 * 60_000, francs: 1_000_000, client: 'Ferrum Orbital Construction' },
  mars: { mineral: 'uranium', amount: 6, tier: 2, duration: 45 * 60_000, francs: 2_000_000, client: 'Helios Propulsion Depot' },
} as const
export type IdleJob = { id: string; siteId: string; roverId: string; day: string; startedAt: number; dueAt: number; status: 'active' | 'returned' }
export type IdleSite = { drillTier: number; scanDay: string; jobs: Record<string, IdleJob> }
export type IdleSites = Record<string, IdleSite>
export type IdleAction = 'station' | 'upgrade' | 'scan' | 'dispatch'
export const idleDay = (now: number) => new Date(now).toISOString().slice(0, 10)
export const idleContractId = (siteId: string, day: string) => `idle-client:${siteId}:${day}`
export const idleDepositId = (siteId: string, day: string) => `idle-deposit:${siteId}:${day}`
const validDay = (day: unknown): day is string => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
export const emptyIdleSite = (): IdleSite => ({ drillTier: 0, scanDay: '', jobs: {} })
export function idleOrder(siteId: string) {
  const [, body] = siteId.split(':')
  return ORDERS[body as keyof typeof ORDERS] ?? null
}
export function idleSiteGate(player: Player, siteId: string): string | null {
  const outpost = sanitizeOutposts(player.outposts)[siteId]
  if (!idleOrder(siteId) || !outpost) return 'Build an outpost on a supported world first.'
  if (!surveyScanned(player, outpost.targetId)) return 'Scan this world before taking local client work.'
  if (player.landedSites?.[outpost.targetId]?.zone !== outpost.zone || !(player.landedSites?.[outpost.targetId]?.landedAt! > 0)) return 'Verify your saved landing at this exact site before taking local client work.'
  const rover = activeMiningSettlement(player, siteId)
  if (!rover || rover.targetId !== outpost.targetId || rover.zone !== outpost.zone) return 'Station a rover at this outpost first.'
  return null
}
export function sanitizeIdleSites(raw: unknown): IdleSites {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const result: IdleSites = {}
  for (const [siteId, value] of Object.entries(raw)) {
    const site = value as IdleSite
    if (!site || !/^solar:(mercury|moon|mars):(prime|east|opposite|west)$/.test(siteId)) continue
    const order = idleOrder(siteId)!
    const jobs: Record<string, IdleJob> = {}
    for (const [id, job] of Object.entries(site.jobs ?? {})) {
      if (!job || !validDay(job.day) || id !== idleContractId(siteId, job.day) || job.id !== id || job.siteId !== siteId ||
        typeof job.roverId !== 'string' || !job.roverId || !Number.isFinite(job.startedAt) || Math.abs(job.startedAt) > 8.64e15 ||
        job.dueAt !== job.startedAt + order.duration || !['active', 'returned'].includes(job.status) ||
        idleDay(job.startedAt) !== job.day) continue
      jobs[id] = job
    }
    result[siteId] = { drillTier: Math.max(0, Math.min(2, Math.floor(Number(site.drillTier) || 0))), scanDay: validDay(site.scanDay) ? site.scanDay : '', jobs }
  }
  return result
}
export function mergeIdleSites(a: unknown, b: unknown): IdleSites {
  const merged = sanitizeIdleSites(a)
  for (const [siteId, remote] of Object.entries(sanitizeIdleSites(b))) {
    const local = merged[siteId] ?? emptyIdleSite()
    const jobs = { ...local.jobs }
    for (const [id, job] of Object.entries(remote.jobs)) {
      const prior = jobs[id]
      jobs[id] = prior ? { ...(prior.startedAt <= job.startedAt ? prior : job), status: prior.status === 'returned' || job.status === 'returned' ? 'returned' : 'active' } : job
    }
    merged[siteId] = { drillTier: Math.max(local.drillTier, remote.drillTier), scanDay: [local.scanDay, remote.scanDay].sort().at(-1)!, jobs }
  }
  return merged
}
export function idleClientAction(state: GameState, siteId: string, action: IdleAction, now: number): GameState {
  if (action === 'station' || idleSiteGate(state.player, siteId) || !Number.isFinite(now)) return state
  const sites = sanitizeIdleSites(state.player.idleClientSites)
  const site = sites[siteId] ?? emptyIdleSite()
  const order = idleOrder(siteId)!
  const day = idleDay(now)
  const set = (next: IdleSite, source = state): GameState => ({ ...source, player: { ...source.player, idleClientSites: { ...sites, [siteId]: next } } })
  if (Object.values(site.jobs).some(job => job.status === 'active')) return state
  if (action === 'upgrade') {
    if (site.drillTier >= 2 || state.player.francs < IDLE_DRILL_COST[site.drillTier]) return state
    const tier = site.drillTier + 1
    return set({ ...site, drillTier: tier }, grantLedgerCounters(state, `idle-upgrade:${siteId}:${tier}`, { francs: -IDLE_DRILL_COST[site.drillTier] }))
  }
  if (site.drillTier < order.tier) return state
  if (action === 'scan') return set({ ...site, scanDay: day })
  const rover = activeMiningSettlement(state.player, siteId)!
  const id = idleContractId(siteId, day)
  if (site.scanDay !== day || site.jobs[id] || order.amount > IDLE_HOLD) return state
  return set({ ...site, jobs: { ...site.jobs, [id]: { id, siteId, roverId: rover.roverId, day, startedAt: now, dueAt: now + order.duration, status: 'active' } } })
}
function recordIdleDelivery(state: GameState, job: IdleJob): GameState {
  const order = idleOrder(job.siteId)
  if (!order || job.status !== 'returned' || !state.syncLedger?.grants?.[`idle-claim:${job.id}`] ||
    (state.player.completedMissions ?? []).some(record => record.runId === job.id)) return state
  const history = state.player.completedMissions ?? []
  if (history.length >= 100 && job.dueAt <= Math.min(...history.map(record => record.completedAt))) return state
  const record: CompletedMissionRecord = {id:job.id,runId:job.id,title:`Local delivery · ${order.amount} ${order.mineral}`,
    clientName:order.client,targetId:job.siteId.split(':')[1],completedAt:job.dueAt,kind:'client'}
  return { ...state, player: { ...state.player, completedMissions: [...(state.player.completedMissions ?? []), record].sort((a,b)=>a.completedAt-b.completedAt).slice(-100) } }
}
export function settleIdleClients(state: GameState, now: number): GameState {
  const sites = sanitizeIdleSites(state.player.idleClientSites)
  let next = state
  let changed = false
  for (const [siteId, site] of Object.entries(sites)) {
    const order = idleOrder(siteId)!
    if (idleSiteGate(state.player, siteId) || site.drillTier < order.tier || order.amount > IDLE_HOLD) continue
    for (const job of Object.values(site.jobs)) {
      if (job.status !== 'active' || now < job.dueAt || activeMiningSettlement(state.player, siteId)?.roverId !== job.roverId) continue
      // All ore goes directly to the nearby customer; don't also credit the silo.
      next = grantLedgerCounters(next, `idle-claim:${job.id}`, { francs: order.francs, missionsDone: 1 })
      site.jobs[job.id] = { ...job, status: 'returned' }
      next = recordIdleDelivery(next, site.jobs[job.id])
      changed = true
    }
  }
  return changed ? { ...next, player: { ...next.player, idleClientSites: sites } } : state
}
export function applyIdleClientServer(state: GameState, siteId: string, site: IdleSite, grants: Record<string, Counters>): GameState {
  let next = state
  for (const [id, counters] of Object.entries(grants)) next = grantLedgerCounters(next, id, counters)
  const merged = mergeIdleSites(next.player.idleClientSites, { [siteId]: site })
  for (const job of Object.values(merged[siteId]?.jobs ?? {})) next = recordIdleDelivery(next, job)
  return JSON.stringify(merged) === JSON.stringify(next.player.idleClientSites ?? {}) ? next : { ...next, player: { ...next.player, idleClientSites: merged } }
}

/** Adopt the actual saved rover from the built field. No purchase, shipment, or new vehicle.
 * The caller reads through the scoped guest adapter or authenticated solar-fields endpoint. */
export function adoptFieldRover(state: GameState, siteId: string, field: {
  id: string; structures: Array<{type:string}>; rover?: { stats?: { cargoCapacity?: number } }
} | null, now: number): GameState {
  const outpost = sanitizeOutposts(state.player.outposts)[siteId]
  if (!field || !outpost || !idleOrder(siteId) || field.id !== siteId || !field.structures.some(s => s.type === 'habitat') ||
    (field.rover?.stats?.cargoCapacity ?? 0) < IDLE_HOLD || !surveyScanned(state.player, outpost.targetId)) return state
  const prior = state.player.landedSites?.[outpost.targetId]
  const exactLanding = prior?.zone === outpost.zone && prior.landedAt > 0
  // A verified persisted habitat and rover are stronger evidence than a missing historic landing marker.
  const landedSites = exactLanding ? state.player.landedSites : { ...state.player.landedSites, [outpost.targetId]: {zone:outpost.zone,landedAt:outpost.builtAt} }
  if (activeMiningSettlement(state.player, siteId)) return exactLanding ? state : { ...state, player: { ...state.player, landedSites } }
  return { ...state, player: { ...state.player, landedSites, miningSettlements: { ...state.player.miningSettlements, [siteId]: {
    siteId, targetId: outpost.targetId, zone: outpost.zone, roverId: `field-rover:${siteId}`, establishedAt:now,
    lastCycleAt:now, cycles:0, rawOutput:{ ...SETTLEMENT_RAW_OUTPUT },
  } } } }
}

/** Re-read the actual field hold at dispatch. Never overwrite cargo already on the rover. */
export function fieldHoldFitsIdleOrder(siteId: string, field: {id:string; rover?: {cargoUsed?:number;stats?:{cargoCapacity?:number}}} | null): boolean {
  const total = field?.rover?.stats?.cargoCapacity
  const used = field?.rover?.cargoUsed
  const order = idleOrder(siteId)
  return !!order && field?.id === siteId && typeof total === 'number' && typeof used === 'number'
    && Number.isSafeInteger(total) && Number.isSafeInteger(used) && used >= 0 && total - used >= order.amount
}
