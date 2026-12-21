'use client'

import { useEffect, useState } from 'react'
import type { Target } from '@/lib/data'
import { MINERAL_META } from '@/lib/data'
import type { MissionZone } from '@/lib/data/mission-zone'
import type { Player } from '@/lib/game-types'
import { roverDispatchVehicleLabel } from '@/lib/mission-planner'
import { activeRoverDispatch } from '@/lib/systems/RoverDispatchSystem'
import {
  activeMiningSettlement,
  eligibleOutpostRovers,
  SETTLEMENT_RAW_OUTPUT,
  settlementNextCycleAt,
  settlementSupplyOutput,
} from '@/lib/systems/MiningSettlementSystem'
import panelStyles from './missions/LocationPanel.module.css'

function batchText(batch: Record<string, number>): string {
  return Object.entries(batch).map(([mineral, amount]) => `${amount} ${(MINERAL_META[mineral]?.name ?? mineral).toLowerCase()}`).join(', ')
}

function minutesText(ms: number): string {
  return `${Math.max(1, Math.round(ms / 60_000))} min`
}

/** Station a loaded rover at a built outpost; in the early game each cycle auto-converts to building supplies. */
export function MiningSettlementPanel({ target, zone, siteId, player, canAct, onLoadRover, onStartRoverDispatch }: {
  target: Target; zone: MissionZone; siteId: string; player: Player; canAct: boolean
  onLoadRover?: () => void; onStartRoverDispatch?: (vehicleId: string) => void
}) {
  const [roverId, setRoverId] = useState('')
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const settlement = activeMiningSettlement(player, siteId)
  const legacyJob = target.id === 'moon' ? activeRoverDispatch(player) : null
  const loadedRovers = eligibleOutpostRovers(player, target.id)
  const supplies = settlementSupplyOutput(settlement?.rawOutput ?? SETTLEMENT_RAW_OUTPUT)
  const nextText = settlement && now !== null ? minutesText(Math.max(0, settlementNextCycleAt(settlement) - now)) : null
  const legacyLine = legacyJob && <p role="status">Final rover return from {target.name} · {legacyJob.zone} site · {Object.entries(legacyJob.cargo).map(([mineral, amount]) => `${amount} ${(MINERAL_META[mineral]?.name ?? mineral).toLowerCase()}`).join(', ')} · due {new Date(legacyJob.dueAt).toLocaleString()}.</p>
  return <section className={panelStyles.subpanel} aria-label="Mining settlement" data-testid="mining-settlement">
    <h3>Mining settlement</h3>
    {settlement ? <>
      <p role="status" data-testid="mining-settlement-active">Rover stationed · {settlement.cycles} cycle{settlement.cycles === 1 ? '' : 's'}{nextText ? ` · next supply in ${nextText}` : ''}</p>
      <p className={panelStyles.supplyLine}>+{batchText(supplies)} / hour</p>
      {legacyLine}
    </> : <>
      <p role="status" className={panelStyles.compactNote}>No rover staged.</p>
      {legacyLine}
      {loadedRovers.length ? <>
        <label>Loaded rover<select aria-label={`Loaded ${target.name} rover`} value={roverId} onChange={event => setRoverId(event.target.value)}>
          <option value="">Select a loaded rover</option>
          {loadedRovers.map((vehicle, index) => <option key={vehicle.id} value={vehicle.id}>{roverDispatchVehicleLabel(vehicle, index, loadedRovers.length)}</option>)}
        </select></label>
        <button type="button" className="ln-btn ln-btn--primary" data-testid="establish-mining-settlement" disabled={!canAct || !roverId || !onStartRoverDispatch} onClick={() => { if (!roverId) return; onStartRoverDispatch?.(roverId); setRoverId('') }}>Station rover · {zone} site</button>
      </> : <>
        {canAct && onLoadRover && <button type="button" className="ln-btn ln-btn--primary" onClick={onLoadRover}>Load a rover payload</button>}
      </>}
    </>}
  </section>
}
