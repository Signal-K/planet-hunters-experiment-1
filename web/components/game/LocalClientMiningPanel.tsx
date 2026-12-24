'use client'

import { useEffect, useState } from 'react'
import type { Player } from '@/lib/game-types'
import { emptyIdleSite, IDLE_DRILL_COST, IDLE_HOLD, idleContractId, idleDay, idleOrder, idleSiteGate, type IdleAction } from '@/lib/systems/IdleClientMining'
import { formatCurrency } from '@/lib/format'
import { MINERAL_META } from '@/lib/data'
import styles from './missions/LocationPanel.module.css'

export function LocalClientMiningPanel({ siteId, player, onAction }: { siteId: string; player: Player; onAction?: (siteId: string, action: IdleAction) => Promise<void> }) {
  const order = idleOrder(siteId)
  const [now, setNow] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  if (!order) return null
  const gate = idleSiteGate(player, siteId)
  const site = player.idleClientSites?.[siteId] ?? emptyIdleSite()
  const day = idleDay(now)
  const job = Object.values(site.jobs).filter(j => j.status === 'active').sort((a,b) => a.startedAt - b.startedAt)[0]
  const completed = site.jobs[idleContractId(siteId, day)]?.status === 'returned'
  const tier = site.drillTier
  const nextCost = tier < 2 ? IDLE_DRILL_COST[tier] : 0
  const scanned = site.scanDay === day
  const mineral = MINERAL_META[order.mineral]?.name ?? order.mineral
  const act = async (action: IdleAction) => {
    if (!onAction || busy) return
    setBusy(true); setError('')
    try { await onAction(siteId, action) }
    catch(e) { setError(e instanceof Error ? e.message : 'Could not contact the site. Please try again.') }
    finally { setBusy(false) }
  }
  const jobProgress = job ? Math.max(0, Math.min(1, (now-job.startedAt)/(job.dueAt-job.startedAt))) : 0
  return <div className={styles.localClientMining} data-testid="local-client-mining" aria-label="Local client mining">
    <p><strong>Nearby client request</strong></p>
    <p>{order.client} needs <strong>{order.amount} {mineral}</strong>. Deliver locally using your stationed rover; no Earth launch.</p>
    <p>Contract reward {formatCurrency(order.francs)} · {order.duration/60_000} min · Hold {order.amount}/{IDLE_HOLD}</p>
    {gate ? <><p role="status">{gate}</p>
      {(gate.startsWith('Station a rover') || gate.startsWith('Verify your saved landing')) && <button type="button" className="ln-btn ln-btn--primary" disabled={busy || !onAction} onClick={() => void act('station')} data-testid="idle-client-adopt-rover">Use the rover already at this outpost</button>}</>
      : job ? <>
        <p role="status">{jobProgress === 1 ? 'Rover returned; confirming delivery…' : `Mining and delivering automatically · ${Math.ceil((job.dueAt-now)/60_000)} min remaining`}</p>
        <progress value={jobProgress} max={1} aria-label="Mining delivery progress"/>
        <p>You can leave the game. Your rover will finish the job.</p>
      </> : completed ? <p role="status">Delivered {order.amount} {mineral}. {formatCurrency(order.francs)} credited. A new nearby deposit opens tomorrow (UTC).</p>
      : tier < order.tier ? <>
        <p>Mining drill {tier ? `T${tier}` : 'not fitted'} · requires T{order.tier}. Your rover stays here.</p>
        <button type="button" className="ln-btn ln-btn--primary" disabled={busy || !onAction || player.francs < nextCost} onClick={() => void act('upgrade')} data-testid="idle-client-upgrade">{tier === 0 ? 'Fit T1 mining drill' : 'Upgrade to T2 drill'} · {formatCurrency(nextCost)}</button>
        {player.francs < nextCost && <p role="status">Not enough francs. Need {formatCurrency(nextCost-player.francs)} more.</p>}
      </> : !scanned ? <>
        <p>Drill T{tier} fitted. Scan the area around this outpost to locate a deposit.</p>
        <button type="button" className="ln-btn ln-btn--primary" disabled={busy || !onAction || !now} onClick={() => void act('scan')} data-testid="idle-client-scan">Scan nearby deposits</button>
      </> : <>
        <p>Deposit located: {order.amount} {mineral} · T{order.tier} drill · rover ready.</p>
        <button type="button" className="ln-btn ln-btn--primary" disabled={busy || !onAction} onClick={() => void act('dispatch')} data-testid="idle-client-dispatch">Send rover · {order.duration/60_000} min</button>
      </>}
    {busy && <p role="status">Contacting your outpost…</p>}
    {error && <p role="alert">{error}</p>}
  </div>
}
