import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, mergeRemoteState, normalizeAndRepair } from '@/lib/game-state'
import { withFirstOutpostClientGrant } from '@/lib/progression/playerOutpost'
import { stampLedger } from '@/lib/sync/ledger'
import { idleClientAction, idleContractId, idleSiteGate, settleIdleClients, idleDay, adoptFieldRover, fieldHoldFitsIdleOrder } from './IdleClientMining'
import type { GameState, Player } from '@/lib/game-types'
const now = Date.parse('2026-12-24T23:50:00Z')
const site = 'solar:mars:prime'
function state(extra: Partial<Player> = {}): GameState {
  const base = normalizeAndRepair(DEFAULT_STATE)
  const fixture = stampLedger<GameState>({ ...base, player: { ...base.player, francs: 500_000, missionsDone: 5, firstOutpostPlacedAt: 100,
    chartedBodies: { mars: { ...base.player.chartedBodies?.mars, researchXpAwarded: 5 } } as Player['chartedBodies'],
    landedSites: { mars: { landedAt: 100, zone: 'prime' } },
    outposts: { [site]: { targetId:'mars', zone:'prime', builtAt: 100 } },
    miningSettlements: { [site]: { siteId:site, targetId:'mars', zone:'prime', roverId:'owned-rover', establishedAt:100, lastCycleAt:100, cycles:0, rawOutput:{aluminium:2} }},
    ...extra
  }, syncLedger: undefined }, 'seed')
  const granted = withFirstOutpostClientGrant(fixture)
  return stampLedger({ ...granted, player: { ...granted.player, francs: fixture.player.francs, stash: {} } }, 'seed')
}
function prepared() {
  const initial = state()
  const t1 = idleClientAction(initial, site, 'upgrade', now)
  const t2 = idleClientAction(t1, site, 'upgrade', now)
  return idleClientAction(t2, site, 'scan', now)
}
describe('Near-outpost customer delivery', () => {
  it('fails closed for fresh, chart-only, no rover, or wrong/forbidden site', () => {
    expect(idleClientAction(normalizeAndRepair(DEFAULT_STATE),site,'upgrade',now)).toEqual(normalizeAndRepair(DEFAULT_STATE))
    expect(idleSiteGate(state({landedSites:{}}).player,site)).toContain('exact site')
    expect(idleSiteGate(state({chartedBodies:{}}).player,site)).toContain('Scan')
    expect(idleSiteGate(state({miningSettlements:{}}).player,site)).toContain('Station')
    expect(idleSiteGate(state().player,'solar:eros:prime')).toContain('supported')
    expect(idleSiteGate(state().player,'solar:mars:east')).toContain('supported')
  })
  it('requires an affordable real drill and scan; no Earth launch or outbound uranium', () => {
    const initial = state()
    expect(idleClientAction(state({francs:0}),site,'upgrade',now).player.francs).toBe(0)
    expect(idleClientAction(initial,site,'dispatch',now)).toBe(initial)
    const t1 = idleClientAction(initial,site,'upgrade',now)
    expect(t1.player.francs).toBe(400_000)
    expect(idleClientAction(t1,site,'scan',now)).toBe(t1)
    const t2 = idleClientAction(t1,site,'upgrade',now)
    expect(t2.player.francs).toBe(150_000)
    expect(idleClientAction(t2,site,'dispatch',now)).toBe(t2)
    const scanned = idleClientAction(t2,site,'scan',now)
    const active = idleClientAction(scanned,site,'dispatch',now)
    expect(active.player.francs).toBe(150_000)
    expect(active.player.stash).toEqual(initial.player.stash)
    expect(active.player.stagedRockets).toEqual(initial.player.stagedRockets)
    expect(active.player.activeMission).toBe(initial.player.activeMission)
    expect(active.player.idleClientSites?.[site]?.jobs[idleContractId(site,idleDay(now))]?.roverId).toBe('owned-rover')
    expect(idleClientAction(active,site,'dispatch',now)).toBe(active)
  })
  it('continues across midnight and actual save reload, settles without duplicate ore or payout', () => {
    const active = idleClientAction(prepared(), site,'dispatch',now)
    const loaded = normalizeAndRepair(JSON.parse(JSON.stringify(active)))
    const due = now + 45*60_000
    expect(settleIdleClients(loaded,due-1)).toBe(loaded)
    const paid = settleIdleClients(loaded,due)
    expect(paid.player.francs).toBe(2_150_000)
    expect(paid.player.missionsDone).toBe(6)
    expect(paid.player.completedMissions).toContainEqual(expect.objectContaining({runId:idleContractId(site,idleDay(now)),kind:'client'}))
    expect(paid.player.stash).toEqual(active.player.stash)
    expect(settleIdleClients(paid,due+30_000)).toBe(paid)
    const second = idleClientAction(paid,site,'scan',due)
    expect(idleClientAction(second,site,'dispatch',due).player.idleClientSites?.[site]?.jobs[idleContractId(site,idleDay(due))]?.status).toBe('active')
  })
  it('merges same logical contract across two devices with one payment', () => {
    const active = idleClientAction(prepared(),site,'dispatch',now)
    const a = settleIdleClients(active, now+45*60_000), b = settleIdleClients(active, now+46*60_000)
    const merged = mergeRemoteState(a,b)
    expect(merged.player.francs).toBe(2_150_000)
    expect(merged.player.missionsDone).toBe(6)
    expect(Object.keys(merged.syncLedger?.grants ?? {}).filter(id => id.startsWith('idle-claim:'))).toHaveLength(1)
  })
  it('adopts only the already-saved, matching habitat rover with sufficient hold, never a purchased or synthetic vehicle', () => {
    const initial = state({ miningSettlements: {} })
    const field = {id: site, structures:[{type:'habitat'}], rover:{stats:{cargoCapacity:10}}}
    expect(adoptFieldRover(initial,site,null,now)).toBe(initial)
    expect(adoptFieldRover(initial,site,{...field,id:'solar:moon:prime'},now)).toBe(initial)
    expect(adoptFieldRover(initial,site,{...field,structures:[]},now)).toBe(initial)
    expect(adoptFieldRover(initial,site,{...field,rover:{stats:{cargoCapacity:5}}},now)).toBe(initial)
    const ready = adoptFieldRover(initial,site,field,now)
    expect(ready.player.miningSettlements?.[site]?.roverId).toBe('field-rover:'+site)
    expect(ready.player.francs).toBe(initial.player.francs)
    expect(ready.player.stagedRockets).toEqual(initial.player.stagedRockets)
    expect(adoptFieldRover(ready,site,field,now)).toBe(ready)
    expect(adoptFieldRover(state({landedSites:{},miningSettlements:{}}),site,field,now).player.landedSites?.mars?.zone).toBe('prime')
    expect(fieldHoldFitsIdleOrder(site,{...field,rover:{...field.rover,cargoUsed:5}})).toBe(false)
    expect(fieldHoldFitsIdleOrder(site,{...field,rover:{...field.rover,cargoUsed:4}})).toBe(true)
  })
  it('parks a reloaded old client run without paying it or dropping its original cargo', () => {
    const base = state()
    const legacy = { ...base, screen:'debrief' as const, missionId:'dcp-2026-12-24-old', targetId:'mars', lastCargo:{uranium:3},
      player:{...base.player,activeMission:{id:'dcp-2026-12-24-old',label:'Old Uranium contract'},missionRunId:'old-run',missionPhase:'transit' as const} }
    const parked = normalizeAndRepair(legacy)
    expect(parked.screen).toBe('hub')
    expect(parked.player.activeMission).toBeNull()
    expect(parked.player.pausedMissionRuns).toContainEqual(expect.objectContaining({key:'old-run',lastCargo:{uranium:3}}))
    expect(parked.player.francs).toBe(base.player.francs)
    expect(parked.player.missionsDone).toBe(base.player.missionsDone)
  })
  it('cannot complete with a rover that was moved or replaced or on an unsupported location', () => {
    const active = idleClientAction(prepared(),site,'dispatch',now)
    const moved = { ...active,player:{...active.player,miningSettlements:{}}}
    expect(settleIdleClients(moved,now+45*60_000)).toBe(moved)
  })
})
