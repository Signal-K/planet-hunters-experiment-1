import { pbLandnam } from '@/lib/pb-landnam'
import type { GameState } from '@/lib/game-types'
import { casUpdateGameState } from '@/lib/sync/casSave'
import { idleContractId, idleDepositId, idleDay, type IdleAction, type IdleJob, type IdleSite } from './IdleClientMining'
import type { Counters } from '@/lib/sync/ledger'

type Receipt = { id: string; francs: number; missionsDone?: number }
type ServerJob = Omit<IdleJob, 'status'> & { status: 'active' | 'claimed'; claimId?: string; receipt?: Receipt }
type View = { site: { siteId: string; drillTier: number; scanDay: string }; jobs: ServerJob[]; receipts: Receipt[]; serverTime: number }

export async function syncIdleState(state: GameState, owner: string) {
  if (pbLandnam.authStore.record?.id !== owner) throw new Error('Reconnect your account to send the rover.')
  const collection = pbLandnam.collection('game_states')
  const record = await collection.getFirstListItem(pbLandnam.filter('user = {:owner}', { owner }))
  await casUpdateGameState(collection, record.id, owner, state)
}

export async function loadIdleClientSite(siteId: string): Promise<{ site: IdleSite; grants: Record<string, Counters> }> {
  const url = '/api/idle-mining/jobs'
  const data = await pbLandnam.send<View>(url, { method: 'GET', query: { siteId }, requestKey: null })
  const receipts = [...(data.receipts ?? [])]
  const jobList = await Promise.all(data.jobs.map(async job => {
    if (job.status !== 'active' || job.dueAt > data.serverTime) return job
    const claimed = await pbLandnam.send<ServerJob>('/api/idle-mining/claim', { method: 'POST', body: { jobId: job.id }, requestKey: null })
    if (claimed.receipt) receipts.push(claimed.receipt)
    return claimed
  }))
  return {
    site: { drillTier: data.site.drillTier, scanDay: data.site.scanDay, jobs: Object.fromEntries(jobList.map(job => [job.id, { id: job.id, siteId, day: job.day, roverId: job.roverId, startedAt: job.startedAt, dueAt: job.dueAt, status: job.status === 'claimed' ? 'returned' : 'active' }])) },
    grants: Object.fromEntries(receipts.map(r => [r.id, { francs: r.francs, ...(r.missionsDone ? { missionsDone: r.missionsDone } : {}) }])),
  }
}

export async function sendIdleClientAction(state: GameState, siteId: string, action: IdleAction, owner: string) {
  if (action === 'station') throw new Error('Use the verified field rover first.')
  await syncIdleState(state, owner)
  if (action === 'dispatch') {
    const context = await pbLandnam.send<View>('/api/idle-mining/jobs', { method: 'GET', query: { siteId }, requestKey: null })
    const day = idleDay(context.serverTime)
    const roverId = state.player.miningSettlements?.[siteId]?.roverId
    await pbLandnam.send('/api/idle-mining/start', { method: 'POST', body: { siteId, roverId, contractId: idleContractId(siteId, day), depositId: idleDepositId(siteId, day) }, requestKey: null })
  } else {
    await pbLandnam.send('/api/idle-mining/prepare', { method: 'POST', body: { siteId, action, ...(action === 'upgrade' ? { tier: (state.player.idleClientSites?.[siteId]?.drillTier ?? 0) + 1 } : {}) }, requestKey: null })
  }
  return loadIdleClientSite(siteId)
}
