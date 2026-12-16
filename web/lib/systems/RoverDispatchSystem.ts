import type { GameState, Player, StagedRocket } from '@/lib/game-types'
import { MISSION_ZONES } from '@/lib/data/mission-zone'
import { grantLedgerCounters } from '@/lib/sync/ledger'

export const ROVER_DISPATCH_DURATION_MS = 6 * 60 * 60 * 1000
export const ROVER_DISPATCH_STARTER_CARGO = { aluminium: 2, silicon: 2, nickel: 1 } as const

export type RoverDispatchJob = NonNullable<Player['roverDispatchJobs']>[string]

export function sanitizeRoverDispatchJobs(raw: unknown): Record<string, RoverDispatchJob> {
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(Object.entries(raw).filter(([id, value]) => {
    const job = value as RoverDispatchJob
    return job && id === job.id && job.targetId === 'moon' && typeof job.roverId === 'string'
      && MISSION_ZONES.includes(job.zone)
      && Number.isFinite(job.startedAt) && Number.isFinite(job.dueAt) && job.dueAt > job.startedAt
      && ['active', 'returned'].includes(job.status) && job.cargo
      && Object.keys(job.cargo).length === Object.keys(ROVER_DISPATCH_STARTER_CARGO).length
      && Object.entries(ROVER_DISPATCH_STARTER_CARGO).every(([mineral, amount]) => job.cargo[mineral] === amount)
  }))
}

export function mergeRoverDispatchJobs(a: Player['roverDispatchJobs'], b: Player['roverDispatchJobs']): Record<string, RoverDispatchJob> {
  const left = sanitizeRoverDispatchJobs(a), right = sanitizeRoverDispatchJobs(b)
  const byId: Record<string, RoverDispatchJob> = { ...left, ...right }
  for (const [id, remote] of Object.entries(right)) if (left[id]?.status === 'returned' || remote.status === 'returned') byId[id] = { ...(left[id] ?? remote), status: 'returned' }
  const accepted: Record<string, RoverDispatchJob> = {}
  let lastDueAt = -Infinity
  for (const job of Object.values(byId).sort((x, y) => x.startedAt - y.startedAt || x.id.localeCompare(y.id))) {
    // Independent devices can start from the same stale save. Keep a single
    // non-overlapping job timeline; a concurrent loser never earns a return.
    if (job.startedAt < lastDueAt) continue
    accepted[job.id] = job
    lastDueAt = job.dueAt
  }
  return accepted
}

export function stagedRoverPayload(player: Player, vehicleId: string, targetId: string): StagedRocket | null {
  const vehicle = player.stagedRockets?.find(candidate => candidate.id === vehicleId)
  if (!vehicle || vehicle.location !== 'launchpad' || vehicle.targetId !== targetId || vehicle.payload?.type !== 'rover' || vehicle.rocket.drill !== 'cargo-module-t1') return null
  return vehicle
}

export function startRoverDispatch(player: Player, vehicleId: string, now: number): Player | null {
  const targetId = 'moon'
  const site = player.landedSites?.[targetId]
  const active = Object.values(player.roverDispatchJobs ?? {}).some(job => job.status === 'active')
  const vehicle = stagedRoverPayload(player, vehicleId, targetId)
  if (!site || !vehicle || active) return null
  const sequence = Object.keys(player.roverDispatchJobs ?? {}).length + 1
  const id = `rover-${targetId}-${site.landedAt}-${sequence}`
  if (player.roverDispatchJobs?.[id]) return null
  const job: RoverDispatchJob = {
    id, targetId, zone: site.zone, roverId: vehicle.id, startedAt: now,
    dueAt: now + ROVER_DISPATCH_DURATION_MS,
    cargo: { ...ROVER_DISPATCH_STARTER_CARGO }, status: 'active',
  }
  return {
    ...player,
    stagedRockets: player.stagedRockets?.filter(candidate => candidate.id !== vehicle.id),
    selectedStagedRocketId: player.selectedStagedRocketId === vehicle.id ? undefined : player.selectedStagedRocketId,
    pendingLaunch: player.selectedStagedRocketId === vehicle.id ? false : player.pendingLaunch,
    ...(player.selectedStagedRocketId === vehicle.id ? { pendingRocketId: undefined, pendingRocketLocation: undefined, pendingRocketSource: undefined } : {}),
    roverDispatchJobs: { ...(player.roverDispatchJobs ?? {}), [id]: job },
  }
}

export function settleRoverDispatch(state: GameState, now: number): GameState {
  const jobs = sanitizeRoverDispatchJobs(state.player.roverDispatchJobs)
  const job = Object.values(jobs).filter(candidate => candidate.status === 'active').sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))[0]
  if (!job || now < job.dueAt) return state
  const settled = { ...state, player: { ...state.player, roverDispatchJobs: { ...jobs, [job.id]: { ...job, status: 'returned' as const } } } }
  const counters = Object.fromEntries(Object.entries(job.cargo).map(([mineral, amount]) => [`stash.${mineral}`, amount]))
  return grantLedgerCounters(settled, job.id, counters)
}

export function activeRoverDispatch(player: Player): RoverDispatchJob | null {
  return Object.values(sanitizeRoverDispatchJobs(player.roverDispatchJobs)).filter(job => job.status === 'active')
    .sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))[0] ?? null
}
