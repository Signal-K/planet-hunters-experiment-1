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
  SETTLEMENT_BUILDING_SUPPLIES,
  SETTLEMENT_CYCLE_MS,
  SETTLEMENT_RAW_OUTPUT,
  settlementNextCycleAt,
  settlementSupplyOutput,
} from '@/lib/systems/MiningSettlementSystem'
import styles from './MissionBoard.module.css'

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
  return <section className={styles.locationProgression} aria-label="Mining settlement" data-testid="mining-settlement">
    <h3 style={{ fontSize: 14 }}>Mining settlement</h3>
    {settlement ? <>
      <p role="status" data-testid="mining-settlement-active">Rover stationed at {target.name} · {zone} site · {settlement.cycles} production cycle{settlement.cycles === 1 ? '' : 's'} delivered{nextText ? ` · next supply in ${nextText}` : ''}.</p>
      <p>Each cycle ({Math.round(SETTLEMENT_CYCLE_MS / 60_000)} min) the settlement mines {batchText(settlement.rawOutput)} ore. Before refineries are added, it is auto-converted into building supplies for your Surface Silo: +{batchText(supplies)} each hour.</p>
      {legacyLine}
    </> : <>
      <p>Station a loaded rover at this outpost to start a mining settlement. It supplies ore continuously; in the early game each hourly cycle is auto-converted into building supplies for your Surface Silo: +{batchText(SETTLEMENT_BUILDING_SUPPLIES)} per hour.</p>
      {legacyLine}
      {loadedRovers.length ? <>
        <label>Choose a loaded rover<select aria-label={`Loaded ${target.name} rover`} value={roverId} onChange={event => setRoverId(event.target.value)}>
          <option value="">Select a loaded rover</option>
          {loadedRovers.map((vehicle, index) => <option key={vehicle.id} value={vehicle.id}>{roverDispatchVehicleLabel(vehicle, index, loadedRovers.length)}</option>)}
        </select></label>
        <button type="button" data-testid="establish-mining-settlement" disabled={!canAct || !roverId || !onStartRoverDispatch} onClick={() => { if (!roverId) return; onStartRoverDispatch?.(roverId); setRoverId('') }}>Establish mining settlement · {zone} site</button>
      </> : <>
        <p role="status">No rover is staged for {target.name}. Choose “Load a rover payload” to open the planner, select “Load a surface rover payload”, save the rover plan, and prepare the rover on the pad. Then return here to station it. Do not launch a mining flight.</p>
        {canAct && onLoadRover && <button type="button" onClick={onLoadRover}>Load a rover payload</button>}
      </>}
    </>}
  </section>
}
