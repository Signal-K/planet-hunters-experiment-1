'use client'

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ROCKET_MODELS, rocketPadLevel } from '@/lib/data'
import { agencyTier } from '@/lib/agency/construction-translation'
import { agencyRocket, rocketPrice, rocketUnlocked } from '@/lib/rockets'
import { rocketConfigForModel, rocketResearchId } from '@/lib/data/rockets'
import { nextRocketResearch } from '@/lib/research/rocket-research'
import { formatCurrency } from '@/lib/format'
import { BUILDER_SLOTS, asLoadout, installSlot, partEffectLabel, partIdForSlot } from '@/lib/launchpad/rocketBuilder'
import { workshopParts, workshopPartPrice } from '@/lib/launchpad/workshop'
import { shipCustomizerBuildCheck } from '@/lib/systems/EconomySystem'
import { PASSPORT_GOAL, weeklyRocketPart } from '@/lib/data/weeklyRocketParts'
import { weekKey } from '@/lib/research/paths'
import { activeVehicleFor, vehicleReadiness, WORKSHOP_SOCKETS } from '@/lib/launchpad/vehicle'
import { consumeWorkshopStation } from '@/lib/mission-board-nav'
import type { RocketModel } from '@/lib/data'
import type { BuilderSlot } from '@/lib/launchpad/rocketBuilder'
import type { useGame } from '@/game-context'
import { useTakeOnSite } from '@/components/game/TakeOnSiteProvider'
import WorkshopRoomCanvas from './WorkshopRoomCanvas'
import styles from './AgencyWorkshopScreen.module.css'
import { WorkshopFlightRequirements } from './WorkshopFlightRequirements'

type Game = ReturnType<typeof useGame>
const ASSET = '/art/scenes/launchpad/'
const STATION_ART: Record<string, string> = {
  engine: `${ASSET}launchpad-icon-engine.png`,
  'fuel-tank': `${ASSET}launchpad-icon-fuel-tank.png`,
  'cargo-hold': `${ASSET}launchpad-icon-cargo-hold.png`,
  'mining-laser': `${ASSET}launchpad-icon-mining-laser.png`,
  booster: `${ASSET}launchpad-icon-booster.png`,
  lander: '/game/assets/rockets/parts/lander-module-t1_icon.png',
}
const SHORT_STATION_NAME: Record<string, string> = { engine: 'Engine', 'fuel-tank': 'Fuel', 'cargo-hold': 'Cargo', 'mining-laser': 'Laser', booster: 'Booster', lander: 'Lander' }
const STATIONS: Array<{ slot: BuilderSlot }> = BUILDER_SLOTS.map(slot => ({ slot }))
/** Hotspots sit around the drawn rocket in room coordinates (room frame applies in portrait). */
const HOTSPOT_POSITION: Record<string, { x: number; y: number }> = {
  'mining-laser': { x: 0.77, y: 0.33 },
  'cargo-hold': { x: 0.77, y: 0.52 },
  engine: { x: 0.77, y: 0.8 },
  'fuel-tank': { x: 0.61, y: 0.44 },
  booster: { x: 0.91, y: 0.7 },
  lander: { x: 0.91, y: 0.44 },
}

export default function AgencyWorkshopScreen({ game, onBack }: { game: Game; onBack?: () => void }) {
  const { player } = game
  const [now, setNow] = useState(0)
  const takeon = useTakeOnSite()
  // The Workshop starts on the hull that is already assembled for this job, not on the best blueprint.
  const [selectedRocketId, setSelectedRocketId] = useState(() => activeVehicleFor(player)?.rocketId ?? agencyRocket(player).id)
  const [selectedSlotId, setSelectedSlotId] = useState(() => consumeWorkshopStation() ?? 'cargo-hold')
  const [partIndex, setPartIndex] = useState(0)
  const [fitMessage, setFitMessage] = useState('')
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const dragStart = useRef<{ x: number; y: number; pointerId: number } | null>(null)
  const bayRef = useRef<HTMLElement>(null)
  useEffect(() => setNow(Date.now()), [])
  useEffect(() => { takeon.setView('workshop') }, [takeon.setView])

  const padLevel = agencyTier(player, 'launch')
  const rockets = ROCKET_MODELS.filter(model => !model.locked)
  const selectedRocket = rockets.find(model => model.id === selectedRocketId) ?? rockets[0]
  const isReady = (model: RocketModel) => rocketUnlocked(model, player) && rocketPadLevel(model) <= padLevel
  const slots = useMemo(() => STATIONS.map(station => ({ ...station, parts: workshopParts(station.slot, player) })), [player])
  const sockets = WORKSHOP_SOCKETS[selectedRocket.id]
  const selectedStation = slots.find(station => station.slot.id === selectedSlotId) ?? slots[2]
  const installed = asLoadout(player.shipCustomizerParts)
  // The site mirrors the bench: hull and parts update in place, never a new site.
  useEffect(() => {
    takeon.syncVehicle(selectedRocket.id, asLoadout(player.shipCustomizerParts))
  }, [selectedRocket.id, player.shipCustomizerParts, takeon.syncVehicle])
  const installedId = partIdForSlot(installed, selectedStation.slot)
  const fittedIndex = selectedStation.parts.findIndex(part => part.id === installedId)
  const activePartIndex = Math.min(partIndex, Math.max(0, selectedStation.parts.length - 1))
  const selectedPart = selectedStation.parts[activePartIndex]
  const canFit = !!selectedPart && selectedPart.id !== installedId
  const week = now ? weekKey(now) : ''
  const passport = week ? player.researchPassportWeeks?.[week] : undefined
  const weeklyPart = week ? weeklyRocketPart(week) : undefined
  const researchXp = Math.max(0, Math.floor(player.researchXP ?? 0))
  const researchOffer = nextRocketResearch(rockets.filter(model => rocketPadLevel(model) <= padLevel), player)
  const researchHull = () => {
    if (!researchOffer || researchXp < researchOffer.cost) return
    game.unlockBlueprint(rocketResearchId(researchOffer.model.id), 0, researchOffer.cost)
    setSelectedRocketId(researchOffer.model.id)
    setFitMessage(`${researchOffer.model.name} hull researched. Fly it when the launchpad can host it.`)
  }

  const selectStation = (id: string) => {
    setFitMessage('')
    setSelectedSlotId(id)
    setPartIndex(0)
  }
  const cyclePart = (direction: number) => {
    const count = selectedStation.parts.length
    if (count > 1) setPartIndex(index => (index + direction + count) % count)
  }
  const fitSelectedPart = () => {
    if (!selectedPart || !canFit) return
    const next = installSlot(installed, selectedStation.slot, selectedPart.id)
    const check = shipCustomizerBuildCheck(player, next)
    if (!check.ok) {
      setFitMessage(check.reason ?? 'Not enough funds or this part is locked.')
      return
    }
    const ok = game.confirmShipCustomizerBuild(next, installed)
    if (ok) takeon.setFitted(selectedStation.slot.id, selectedPart.id)
    setFitMessage(ok ? `${selectedPart.name} fitted to your rocket.` : 'Not enough funds or this part is locked.')
  }
  const removeLander = () => {
    if (selectedStation.slot.id !== 'lander' || !installed.lander) return
    const next = { ...(player.shipCustomizerParts ?? {}) }
    delete next.lander
    const check = shipCustomizerBuildCheck(player, next)
    if (!check.ok) {
      setFitMessage(check.reason ?? 'Not enough funds or this part is locked.')
      return
    }
    game.setPlayer(current => {
      const updated = { ...(current.shipCustomizerParts ?? {}) }
      delete updated.lander
      return { ...current, shipCustomizerParts: updated }
    })
    takeon.setFitted('lander', null)
    setFitMessage('Lander module removed. A surface mission will hold until one is fitted again.')
  }
  // Workshop -> pad. An existing vehicle for this job rolls out with the fit on
  // the bench now; otherwise the hull is bought and staged. The same readiness
  // rule as the pad is used here, so a refused fit never charges funds or cargo.
  const assembleAndRollOut = () => {
    const mission = game.mission
    const target = game.target
    if (!mission || !target || !game.missionId || !game.targetId) {
      setFitMessage('Choose a mission on the board first.')
      return
    }
    if (!rocketUnlocked(selectedRocket, player)) {
      setFitMessage(researchOffer ? `Research this hull for ${researchOffer.cost} XP, or fly ${selectedRocket.missionsRequired} missions to open it.` : 'This hull is not unlocked in the bay yet.')
      return
    }
    if (rocketPadLevel(selectedRocket) > padLevel) {
      setFitMessage(`${selectedRocket.name} needs launchpad level ${rocketPadLevel(selectedRocket)}.`)
      return
    }
    const staged = game.player.stagedRockets?.find(vehicle => vehicle.missionId === game.missionId && vehicle.targetId === game.targetId && vehicle.rocketId === selectedRocket.id)
    const rocket = staged?.rocket ?? rocketConfigForModel(selectedRocket)
    if (mission.payload?.type === 'rover') rocket.drill = 'cargo-module-t1'
    const readiness = vehicleReadiness({
      mission, target,
      vehicle: { rocket, loadout: installed, landerFitted: !!installed.lander },
      player: game.player, catalog: game.catalog,
    })
    if (!readiness.ok) {
      setFitMessage(readiness.problems[0] ?? 'This fit cannot fly the selected mission.')
      return
    }
    if (staged) game.onMoveStagedRocket(staged.id, { pinLoadout: true })
    else game.onPurchaseRocket(selectedRocket.id)
  }

  return <main className={styles.screen} data-screen="hangar" aria-label="Agency workshop">
    <header className={styles.hud}>
      <button type="button" className={styles.baseButton} onClick={onBack ?? game.returnFromHangar}>← Base</button>
      <div className={styles.heading}><span>Hangar 01 · Assembly bay</span><h1>Workshop</h1></div>
      <div className={styles.hudRight}>
        <span className={styles.balance}>{formatCurrency(player.francs, { compact: true })}</span>
        <span className={styles.researchXp} data-testid="workshop-research-xp" aria-label={`${researchXp} research XP`}>{researchXp} XP</span>
        <button type="button" className={styles.boardButton} onClick={() => game.goToMissions()}>Mission Board</button>
      </div>
    </header>

    <nav className={styles.rocketRail} aria-label="Rocket blueprints">
      {rockets.map(model => {
        const unlocked = rocketUnlocked(model, player)
        const ready = isReady(model)
        const status = ready ? 'Ready in bay' : unlocked ? `Needs level ${rocketPadLevel(model)} launchpad` : `${model.missionsRequired} missions to unlock`
        return <button key={model.id} type="button" className={styles.rocketOption} data-selected={model.id === selectedRocket.id} data-unlocked={unlocked} disabled={!ready} onClick={() => setSelectedRocketId(model.id)} aria-pressed={model.id === selectedRocket.id} aria-label={`${model.name}: ${status}`}>
          <img src={model.img} alt="" />
          <span><strong>{model.name}</strong><small>{ready ? 'Ready in bay' : unlocked ? `Needs pad level ${rocketPadLevel(model)}` : `${model.missionsRequired} missions`}</small></span>
        </button>
      })}
    </nav>

    {researchOffer && <aside className={styles.researchOffer} data-testid="workshop-research-offer" aria-label="Research a bigger hull">
      <div>
        <span>RESEARCH</span>
        <strong>{researchOffer.model.name} hull</strong>
        <small>{researchOffer.cost} XP opens it now. Missions also open it after {researchOffer.model.missionsRequired}.</small>
      </div>
      <button type="button" disabled={researchXp < researchOffer.cost} onClick={researchHull}>
        {researchXp < researchOffer.cost ? `Need ${researchOffer.cost - researchXp} more XP` : `Research · ${researchOffer.cost} XP`}
      </button>
    </aside>}

    <section ref={bayRef} className={styles.bay} aria-label={`${selectedRocket.name} under assembly`}>
      <WorkshopRoomCanvas className={styles.roomCanvas} />
      <div className={styles.bayTag}><span className={styles.liveLight} /> ASSEMBLY BAY <span>·</span> LEVEL {selectedRocket.tier}</div>
      <div className={styles.shipFrame} data-hull={selectedRocket.id}>
        {sockets && slots.map(({ slot, parts }) => {
          const spot = HOTSPOT_POSITION[slot.id] ?? { x: 0.77, y: 0.5 }
          const fitted = partIdForSlot(installed, slot)
          const selected = slot.id === selectedStation.slot.id
          return <button key={slot.id} type="button" className={styles.hotspot} data-workshop-slot={slot.id} data-drop-target={!!drag && selected} style={{ '--hx': spot.x, '--hy': spot.y } as CSSProperties} data-active={selected} data-fitted={!!fitted} onClick={() => selectStation(slot.id)} aria-pressed={selected} aria-label={`${slot.label}: ${fitted ? 'fitted' : 'not fitted'}, ${parts.length} unlocked parts`}>
            <img src={STATION_ART[slot.id]} alt="" />
            <span className={styles.hotspotLabel}>{slot.label}</span>
          </button>
        })}
      </div>
      {!sockets && <p className={styles.hullNote}>Single-frame hull. Fit parts from the stations below. No modular cutaway is drawn for this model.</p>}
      <div className={styles.rocketStats} aria-label={`${selectedRocket.name} specifications`}>
        <strong>{selectedRocket.name}</strong><span>{selectedRocket.stats.cargo}U cargo</span><i /> <span>Orbit {selectedRocket.stats.maxOrbit}</span><i /> <span>Laser T{selectedRocket.stats.drillTier}</span>
      </div>
      <button type="button" className={styles.assembleButton} data-testid="workshop-assemble" onClick={assembleAndRollOut} disabled={!game.missionId || !game.targetId}>
        {!game.missionId || !game.targetId
          ? 'Choose a mission to assemble'
          : player.stagedRockets?.some(vehicle => vehicle.missionId === game.missionId && vehicle.targetId === game.targetId && vehicle.rocketId === selectedRocket.id)
            ? 'Roll out existing rocket'
            : `Build & roll out · ${formatCurrency(rocketPrice(selectedRocket, player, { payloadType: game.mission?.payload?.type }), { compact: true })}`}
      </button>
    </section>

    {drag && selectedPart && <img className={styles.dragGhost} style={{ left: drag.x, top: drag.y }} src={selectedPart.img} alt="" draggable={false} />}
    <footer className={styles.workbench}>
      <WorkshopFlightRequirements game={game}
        rocket={player.stagedRockets?.find(vehicle => vehicle.missionId === game.missionId && vehicle.targetId === game.targetId && vehicle.rocketId === selectedRocket.id)?.rocket ?? rocketConfigForModel(selectedRocket)}
        loadout={installed} slot={selectedStation.slot} candidateId={selectedPart?.id} />
      <nav className={styles.stationRail} aria-label="Part stations">
        {slots.map(({ slot, parts }) => {
          const fitted = partIdForSlot(installed, slot)
          const active = slot.id === selectedStation.slot.id
          return <button key={slot.id} type="button" className={styles.stationButton} data-active={active} onClick={() => selectStation(slot.id)} aria-pressed={active}>
            <img src={STATION_ART[slot.id]} alt="" />
            <span>{SHORT_STATION_NAME[slot.id]}</span>
            <small>
              <span className={styles.stationLong}>{fitted ? 'Fitted' : `${parts.length} unlocked`}</span>
              <span className={styles.stationShort}>{fitted ? 'Fitted' : `${parts.length} parts`}</span>
            </small>
          </button>
        })}
      </nav>

      <div className={styles.partReadout} aria-live="polite">
        <div className={styles.partFocus}>
          <div className={styles.partGlyph} data-draggable={!!sockets && canFit}
            onPointerDown={event => {
              if (!sockets || !canFit || event.button !== 0) return
              event.currentTarget.setPointerCapture(event.pointerId)
              dragStart.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId }
            }}
            onPointerMove={event => {
              const start = dragStart.current
              if (!start || start.pointerId !== event.pointerId) return
              if (drag || Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 8) {
                setDrag({ x: event.clientX, y: event.clientY })
              }
            }}
            onPointerUp={event => {
              const start = dragStart.current
              dragStart.current = null
              setDrag(null)
              if (!start || start.pointerId !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) < 8) return
              const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-workshop-slot]')
              if (hit && bayRef.current?.contains(hit) && hit.getAttribute('data-workshop-slot') === selectedStation.slot.id) fitSelectedPart()
            }}
            onLostPointerCapture={() => { dragStart.current = null; setDrag(null) }}
            onPointerCancel={() => { dragStart.current = null; setDrag(null) }}
          >
            <img src={selectedPart?.img ?? STATION_ART[selectedStation.slot.id]} alt="" draggable={false} />
          </div>
          <div className={styles.partCopy}>
            <span className={styles.partEyebrow}>{SHORT_STATION_NAME[selectedStation.slot.id].toUpperCase()}</span>
            <strong>{selectedPart?.name ?? 'No components unlocked'}</strong>
            <p>{selectedPart ? `${partEffectLabel(selectedStation.slot, selectedPart)} · ${selectedPart.description}` : 'Complete missions to open this part station.'}</p>
          </div>
          {selectedPart && <div className={styles.partState}>{activePartIndex === fittedIndex ? 'FITTED' : workshopPartPrice(selectedPart.id, player) === 0 ? 'RESEARCH' : formatCurrency(workshopPartPrice(selectedPart.id, player), { compact: true })}</div>}
        </div>
        <div className={styles.partControls}>
          <button type="button" onClick={() => cyclePart(-1)} disabled={selectedStation.parts.length < 2} aria-label="Previous unlocked part">‹</button>
          <span>{selectedStation.parts.length ? `${activePartIndex + 1} / ${selectedStation.parts.length}` : '—'}</span>
          <button type="button" onClick={() => cyclePart(1)} disabled={selectedStation.parts.length < 2} aria-label="Next unlocked part">›</button>
          {canFit && <button type="button" className={styles.fitButton} onClick={fitSelectedPart}>Fit part</button>}
          {selectedStation.slot.id === 'lander' && installed.lander && <button type="button" className={styles.removeButton} onClick={removeLander}>Remove</button>}
        </div>
        <p role="status" className={styles.fitMessage}>{fitMessage || (sockets && canFit ? 'Drag the part to its highlighted socket, or choose Fit part.' : '')}</p>
        <div className={styles.researchStrip}>
          <img src={weeklyPart?.img ?? STATION_ART.engine} alt="" />
          <div><span>COMMUNITY PART</span><strong>{weeklyPart?.name.split(' · ')[0] ?? 'Weekly research part'}</strong></div>
          <progress value={Math.min(PASSPORT_GOAL, passport?.total ?? 0)} max={PASSPORT_GOAL} aria-label="Community research progress" />
          <small>{passport ? `${passport.total}/${PASSPORT_GOAL} · your ${passport.mine}/7 days` : `0/${PASSPORT_GOAL} player-days`}</small>
        </div>
      </div>
    </footer>
  </main>
}
