'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Target } from '@/lib/data'
import type { MissionZone } from '@/lib/data/mission-zone'
import type { Player } from '@/lib/game-types'
import { CONSTRUCTION_PARTS_REQUIREMENTS, constructionShipments, roverDispatchVehicleLabel } from '@/lib/mission-planner'
import { pbLandnam } from '@/lib/pb-landnam'
import { moonConstruction } from '@/lib/takeon/moonConstruction'
import { activeRoverDispatch } from '@/lib/systems/RoverDispatchSystem'
import { GuestSolarFieldSync } from '@/lib/takeon/GuestSolarFieldSync'
import { SolarFieldSync, solarFieldId } from '@/lib/takeon/SolarFieldSync'
import styles from './MissionBoard.module.css'
import PlayerOutpostField from './screens/PlayerOutpostField'

const materials = { aluminium: 'Aluminium', silicon: 'Silicon', nickel: 'Nickel' } as const
type Mineral = keyof typeof materials

export function MoonConstructionPanel({ target, zone, guest, owner, receipts, player, canAct, onPlan, onLoadRover, onStartRoverDispatch }: {
  target: Target; zone: MissionZone; guest: boolean; owner?: string | null; receipts: Player['deliveryReceipts']
  player: Player; canAct: boolean; onPlan?: () => void; onLoadRover?: () => void
  onStartRoverDispatch?: (vehicleId: string) => void
}) {
  const [site, setSite] = useState<{ adapter: GuestSolarFieldSync | SolarFieldSync; stock: ReturnType<typeof moonConstruction> }>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [building, setBuilding] = useState(false)
  const [roverId, setRoverId] = useState('')
  const id = solarFieldId(target.id, zone)
  const roverJob = activeRoverDispatch(player)
  const latestRoverJob = Object.values(player.roverDispatchJobs ?? {}).sort((a, b) => b.startedAt - a.startedAt)[0]
  const loadedRovers = (player.stagedRockets ?? []).filter(vehicle => vehicle.location === 'launchpad' && vehicle.targetId === target.id && vehicle.payload?.type === 'rover')
  const roverPanel = target.id === 'moon' && <section aria-label="Rover dispatch" data-testid="rover-dispatch">
    <h4>Rover dispatch</h4>
    {roverJob ? <p role="status">Returning from {target.name} · {roverJob.zone} site · {Object.entries(roverJob.cargo).map(([mineral, amount]) => `${amount} ${materials[mineral as Mineral] ?? mineral}`).join(', ')} · due {new Date(roverJob.dueAt).toLocaleString()} · returns to Earth Base stash.</p>
      : <>{latestRoverJob?.status === 'returned' && <p role="status">Returned to Earth Base stash · {Object.entries(latestRoverJob.cargo).map(([mineral, amount]) => `${amount} ${materials[mineral as Mineral] ?? mineral}`).join(', ')}.</p>}
        <p>Load a rover in mission assembly first. A returning rover brings 2 aluminium, 2 silicon and 1 nickel to the Earth Base stash after 6 hours.</p>
        {loadedRovers.length ? <><label>Choose a loaded rover<select aria-label="Loaded Moon rover" value={roverId} onChange={event => setRoverId(event.target.value)}><option value="">Select a loaded rover</option>{loadedRovers.map((vehicle, index) => <option key={vehicle.id} value={vehicle.id}>{roverDispatchVehicleLabel(vehicle, index, loadedRovers.length)}</option>)}</select></label><button type="button" disabled={!canAct || !roverId || !onStartRoverDispatch} onClick={() => { onStartRoverDispatch?.(roverId); setRoverId('') }}>Dispatch rover to Moon · {zone} site</button></>
          : <><p role="status">No rover is loaded on a compatible Moon vehicle. Choose “Load a rover payload” to open the planner, save the plan, and prepare the rover. When it is staged, return here to dispatch it. Do not launch a mining flight.</p>{canAct && onLoadRover && <button type="button" onClick={onLoadRover}>Load a rover payload</button>}</>}
      </>}
  </section>
  useEffect(() => {
    let active = true
    setError('')
    setSite(undefined)
    async function load() {
      if (!guest && (!owner || pbLandnam.authStore.record?.id !== owner)) throw new Error('Reconnect to check site stock.')
      const adapter = guest ? new GuestSolarFieldSync() : new SolarFieldSync()
      const stock = moonConstruction(await adapter.loadMission(id), zone)
      if (active) setSite({ adapter, stock })
    }
    void load().catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not read site stock.') })
    return () => { active = false }
  }, [id, zone, guest, owner, attempt])
  if (!site) return <>{roverPanel}<p role="status">{error || 'Checking Moon site stock…'} {error && <button type="button" onClick={() => setAttempt(n => n + 1)}>Retry</button>}</p></>
  const { stock } = site
  const delivered = constructionShipments({ deliveryReceipts: receipts }, target.id, zone)
  const minerals = Object.keys(materials) as Mineral[]
  const shipmentReady = minerals.every(m => (delivered[m] ?? 0) >= CONSTRUCTION_PARTS_REQUIREMENTS[m])
  const ready = shipmentReady && minerals.every(m => stock.shortages[m] === 0)
  if (building) return createPortal(<PlayerOutpostField target={target} siteId={id} adapter={site.adapter} localOnly={guest} requireDeliveredParts
    partsDelivered={shipmentReady} fromDestination onBack={() => { setBuilding(false); setSite(undefined); setAttempt(n => n + 1) }} />, document.body)
  return <section className={styles.locationProgression} aria-label="Moon construction stock" data-testid="moon-construction-stock">
    <h3>Moon · {zone} construction site</h3>
    {roverPanel}
    {stock.habitat ? <p>Habitat built at this site.</p> : stock.frame ? <><p>Foundation placed. {stock.hasPower ? 'Site power installed.' : 'Solar array materials needed to power the habitat.'}</p>
      {!stock.hasPower && <ul>{stock.power.map(p => <li key={p.resource}>{p.resource} · {p.available}/{p.required} · {p.short} more needed</li>)}</ul>}</> : <>
      <p>Construction shipments</p>
      <ul>{minerals.map(m => <li key={m}>{materials[m]} · {delivered[m] ?? 0}/{CONSTRUCTION_PARTS_REQUIREMENTS[m]} delivered · {Math.max(0, CONSTRUCTION_PARTS_REQUIREMENTS[m] - (delivered[m] ?? 0))} more needed</li>)}</ul>
      <p>Habitat foundation · stock / recipe</p>
      <ul>
        <li>Iron plate · {stock.plates}/{stock.cost['iron-plate']} · {stock.shortages.aluminium} more aluminium needed</li>
        <li>Glass · {stock.glass}/{stock.cost.glass} · {stock.silica} silica on site · {stock.silicaPerGlass} silica makes 1 glass · {stock.shortages.silicon} more silicon needed</li>
        <li>Titanium · {stock.titanium}/{stock.cost.titanium} · {stock.shortages.nickel} more nickel needed</li>
      </ul>
    </>}
    {canAct && (stock.habitat || stock.frame || ready
      ? <button type="button" onClick={() => setBuilding(true)}>{stock.habitat ? 'Open built habitat' : stock.frame ? 'Continue construction' : 'Open site construction'}</button>
      : onPlan && <button type="button" data-testid="location-next-parts" onClick={onPlan}>Plan construction-parts delivery</button>)}
  </section>
}
