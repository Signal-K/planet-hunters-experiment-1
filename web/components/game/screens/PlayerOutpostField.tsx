'use client'

import { defaultSpec, POWER_RANGE, type MissionState, type StructureType, type SyncAdapter } from '@takeon/engine'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Target } from '@/lib/data'
import { useGame } from '@/game-context'
import TakeOnMount, { type TakeOnMountHandle } from '@/components/takeon/TakeOnMount'
import HelpButton from '@/components/ui/HelpButton'
import PostLandingHud, { HudActions, HudHeader, HudPanel, HudSteps, type HudStep } from '@/components/game/hud/PostLandingHud'
import FieldMinimap, { fieldMapKindForStructure, type FieldMapPoint } from '@/components/game/hud/FieldMinimap'
import styles from './PlayerOutpostField.module.css'
import { takeonBodyForTarget } from '@/lib/takeon/bodies'
import { glassFusionLocked, outpostCargoLabel, outpostConstruction } from '@/lib/takeon/moonConstruction'
import { readSolarFieldIdentity } from '@/lib/takeon/solarFieldIdentity'
import { SolarFieldSync } from '@/lib/takeon/SolarFieldSync'
import { pbLandnam } from '@/lib/pb-landnam'
import { commitFirstOutpostGate, FIRST_OUTPOST_CLIENT_GRANT, foundationBuildEnabled, habitatConstructionStep, outpostMiningFailureHint } from '@/lib/progression/playerOutpost'
import { formatCurrency } from '@/lib/format'
import { reconcileOutpostStatus } from '@/lib/takeon/outpost-status'

const MOVE_ARROW = { up: '↑', down: '↓', left: '←', right: '→' } as const

/** Authenticated, durable outpost construction in the ordinary post-lander field. */
export default function PlayerOutpostField({ target, siteId, adapter, localOnly = false, requireDeliveredParts = false, partsDelivered = false, fromDestination = false, onBack }: { target: Target; siteId: string; adapter: SyncAdapter; localOnly?: boolean; requireDeliveredParts?: boolean; partsDelivered?: boolean; fromDestination?: boolean; onBack: () => void }) {
  const game = useGame()
  const ref = useRef<TakeOnMountHandle>(null)
  const rover = useMemo(() => defaultSpec(), [])
  const [state, setState] = useState<MissionState | null>(null)
  const [liveStructures, setLiveStructures] = useState<Array<{ id: string; type: StructureType; x: number; y: number; facing: number; powered: boolean }>>([])
  const [status, setStatus] = useState(requireDeliveredParts ? 'Fuse glass, place the foundation, then power habitat.' : 'Drill and refine, place the foundation, then power habitat.')
  const [saving, setSaving] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const savingRef = useRef(false)
  const leavingRef = useRef(false)
  const leaveQueuedRef = useRef(false)
  const mountedRef = useRef(true)
  const [procedureOpen, setProcedureOpen] = useState(false)
  const procedureButtonRef = useRef<HTMLButtonElement>(null)
  const [habitatSelected, setHabitatSelected] = useState(false)
  const [liveRover, setLiveRover] = useState<{ x: number; y: number } | null>(null)
  const verification = useRef(false)
  const marked = useRef(false)
  const fieldId = siteId
  const habitatReady = !!state?.structures.some(structure => structure.type === 'habitat')
  const hasFrame = !!state?.structures.some(structure => structure.type === 'habitat-frame')
  const hasPower = !!state?.structures.some(structure => structure.type === 'solar-array' || structure.type === 'generator')
  const habitatPowered = liveStructures.some(structure => structure.type === 'habitat-frame' && structure.powered)
  const frameProgress = state?.structures.find(structure => structure.type === 'habitat-frame')?.progress ?? 0
  const glassUnits = state?.rover.cargo.glass ?? 0
  const hasCache = !!state?.structures.some(structure => structure.type === 'cache')
  const siteZone = state && siteId.startsWith('solar:') ? readSolarFieldIdentity(state.coreSnapshot)?.zone : undefined
  const siteStock = state && siteZone ? outpostConstruction(state, siteZone) : null
  const deliveredFrameMaterialsReady = siteStock ? siteStock.prepared : (state?.rover.cargo['iron-plate'] ?? 0) >= 4 && (state?.rover.cargo.glass ?? 0) >= 2 && (state?.rover.cargo.titanium ?? 0) >= 2
  const powerSilica = siteStock?.power.find(item => item.resource === 'silica')?.required ?? 0
  const fusionLocked = requireDeliveredParts && !!state && !siteStock
    ? true
    : glassFusionLocked({
        silica: state?.rover.cargo.silica ?? 0,
        silicaPerGlass: siteStock?.silicaPerGlass ?? 2,
        powerSilica,
        hasPower,
        deliveredOnly: requireDeliveredParts,
      })
  const foundationEnabled = foundationBuildEnabled({ shipmentGate: requireDeliveredParts, shipmentRecorded: partsDelivered, materialsReady: deliveredFrameMaterialsReady })
  const habitatConfirmed = habitatSelected || (requireDeliveredParts && hasFrame && hasPower)
  const habitatStep = habitatConstructionStep({ hasFrame, selected: habitatConfirmed, hasPower: habitatPowered, complete: habitatReady })
  const authenticatedField = localOnly || (!!game.authUserId && pbLandnam.authStore.record?.id === game.authUserId)
  const habitatChoiceKey = `landnam:outpost-habitat:${fieldId}`

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => {
    if (!state) return
    try {
      if (hasFrame || habitatReady) {
        if (window.localStorage.getItem(habitatChoiceKey) === '1') setHabitatSelected(true)
      } else {
        window.localStorage.removeItem(habitatChoiceKey)
        if (habitatSelected) setHabitatSelected(false)
      }
    } catch { /* Storage is optional; keep the in-memory choice. */ }
  }, [state, hasFrame, habitatReady, habitatChoiceKey, habitatSelected])

  useEffect(() => {
    if (!habitatSelected) return
    try { window.localStorage.setItem(habitatChoiceKey, '1') } catch { /* Storage is optional. */ }
  }, [habitatSelected, habitatChoiceKey])

  const finishLeave = useCallback(async () => {
    savingRef.current = true
    if (mountedRef.current) setSaving(true)
    try {
      const field = ref.current
      if (!field || !await field.saveNow()) throw new Error('Field not ready')
      await field.stopSaving()
      if (mountedRef.current) onBack()
    } catch {
      if (!mountedRef.current) return
      leavingRef.current = false
      setLeaving(false)
      setStatus('Could not save the field. Reconnect, then retry.')
    } finally {
      savingRef.current = false
      if (mountedRef.current) setSaving(false)
    }
  }, [onBack])

  const requestLeave = useCallback(() => {
    if (leavingRef.current) return
    leavingRef.current = true
    setLeaving(true)
    setStatus('Saving the field before leaving…')
    if (savingRef.current) leaveQueuedRef.current = true
    else void finishLeave()
  }, [finishLeave])

  const verifyAndPersistGate = useCallback(async (snapshot: MissionState) => {
    setState(snapshot)
    if (leavingRef.current || !snapshot.structures.some(structure => structure.type === 'habitat') || verification.current || marked.current) return
    verification.current = true
    savingRef.current = true
    setSaving(true)
    setStatus('Saving habitat…')
    try {
      const saved = await ref.current?.saveNow()
      if (!saved?.structures.some(structure => structure.type === 'habitat')) throw new Error('Habitat missing from field save')
      let committed = false
      const outpost = { targetId: target.id, zone: readSolarFieldIdentity(snapshot.coreSnapshot)?.zone ?? 'prime' as const }
      if (localOnly) {
        const persisted = await adapter.loadMission(fieldId)
        committed = !!persisted?.structures.some(structure => structure.type === 'habitat')
          && await game.markFirstOutpostPlaced(outpost)
      } else if (adapter instanceof SolarFieldSync) {
        committed = await commitFirstOutpostGate(
          () => adapter.hasPersistedHabitat(fieldId),
          () => game.markFirstOutpostPlaced(outpost),
        )
      }
      if (!committed) throw new Error(localOnly
        ? 'Habitat not confirmed in this browser save. Save again, then retry.'
        : 'Habitat not confirmed by the server. Reconnect, then retry.')
      marked.current = true
      setStatus('Habitat saved · Clients open')
    } catch (error) {
      if (mountedRef.current && !leavingRef.current) setStatus(error instanceof Error ? error.message : 'Could not verify the habitat. Reconnect, then retry.')
    } finally {
      verification.current = false
      savingRef.current = false
      if (mountedRef.current) setSaving(false)
      if (leaveQueuedRef.current) {
        leaveQueuedRef.current = false
        if (mountedRef.current) void finishLeave()
      }
    }
  }, [adapter, fieldId, finishLeave, game.markFirstOutpostPlaced, localOnly, target.id])

  const syncState = useCallback(() => {
    setLiveStructures(ref.current?.structures() ?? [])
    setLiveRover(ref.current?.rover() ?? null)
    const current = ref.current?.currentState()
    if (current) void verifyAndPersistGate(current)
  }, [verifyAndPersistGate])

  useEffect(() => {
    const corrected = reconcileOutpostStatus({ status, glassUnits, hasFrame, hasPower, habitatPowered, habitatReady, frameProgress })
    if (corrected && corrected !== status) setStatus(corrected)
  }, [frameProgress, glassUnits, habitatPowered, habitatReady, hasFrame, hasPower, status])

  useEffect(() => {
    if (!ref.current || !state) return
    const id = window.setInterval(syncState, 900)
    return () => window.clearInterval(id)
  }, [state !== null, syncState])

  const closeProcedure = useCallback(() => {
    setProcedureOpen(false)
    procedureButtonRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!procedureOpen) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeProcedure() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeProcedure, procedureOpen])

  const recoverSolar = async () => {
    if (!ref.current || saving || leavingRef.current) return
    setSaving(true)
    try {
      const result = ref.current.recoverOutpostSolar()
      if (result.kind === 'move') {
        setStatus('Existing solar array repositioned · saving. No materials spent.')
        const saved = await ref.current.saveNow()
        if (!saved) { setStatus('Solar position not confirmed saved. Stay here and retry before leaving.'); return }
        setState(saved)
        setStatus('Solar is in range. Assembly continues when there is daylight.')
        syncState()
      } else if (result.kind === 'wait-daylight') {
        setStatus('Solar is already in range. Wait for daylight; no parts need to be moved.')
      } else if (result.kind === 'in-range' || result.kind === 'already-powered') {
        const saved = await ref.current.saveNow()
        if (!saved) { setStatus('The field has not confirmed a save. Stay here and retry.'); return }
        setState(saved); syncState()
        setStatus('Solar is in range. Give the power network a moment to update.')
      } else if (result.kind === 'no-layout') {
        setStatus('No safe tile links the array to the frame without disconnecting other parts. Nothing was moved.')
      } else {
        setStatus('Stop driving and try again. This repair requires one existing solar array and one frame.')
      }
    } catch {
      setStatus('Could not confirm the saved solar position. Stay here and retry Resume power. No materials were spent.')
    } finally { setSaving(false) }
  }

  const build = (type: StructureType, label: string) => {
    if (!ref.current?.build(type)) {
      const move = ref.current?.clearPlacementMove()
      const labelName = label.charAt(0).toUpperCase() + label.slice(1)
      setStatus(move
        ? `${labelName} needs a clear tile. Move the rover one tile ${move.label} (${MOVE_ARROW[move.label]}), then try again.`
        : `Could not place ${label}. Move to a clear tile in front of the rover, then retry.`)
    } else setStatus(`${label} placed · Saving…`)
    window.setTimeout(syncState, 200)
  }
  const craft = (recipe: string, label: string) => {
    if (recipe === 'glass' && fusionLocked) {
      const silicaName = outpostCargoLabel('silica', requireDeliveredParts).toLowerCase()
      setStatus(`Keep ${powerSilica} ${silicaName} for the solar array before fusing more glass.`)
      return
    }
    if (!ref.current?.craft(recipe)) setStatus(`Could not make ${label}. Need recipe materials and energy.`)
    else setStatus(`${label} refined.`)
    window.setTimeout(syncState, 200)
  }
  const depositCargo = async () => {
    const moved = ref.current?.deposit() ?? 0
    if (!moved) {
      setStatus(hasCache ? 'Move beside the cargo cache, then store cargo.' : 'Place a cargo cache first. It costs 2 stone.')
      return
    }
    setStatus(`Stored ${moved} units in the cache · Saving…`)
    const saved = await ref.current?.saveNow()
    if (!saved) setStatus('Cargo is in the cache, but the field did not save. Retry before leaving.')
    else setStatus(`Stored ${moved} units in the field cache.`)
  }

  const cargoEntries = Object.entries(state?.rover.cargo ?? {}).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0)
  const glassDone = hasFrame || habitatReady || glassUnits > 0
  const stageSteps: HudStep[] = [
    { id: 'refine', label: requireDeliveredParts ? 'Glass' : 'Refine', state: glassDone ? 'done' : fusionLocked ? 'hold' : 'active', value: glassDone ? (glassUnits > 0 ? `${glassUnits} ready` : 'done') : fusionLocked ? `keep ${powerSilica} Si` : 'ready' },
    { id: 'frame', label: 'Frame', state: hasFrame || habitatReady ? 'done' : foundationEnabled ? 'active' : 'wait', value: hasFrame || habitatReady ? 'placed' : foundationEnabled ? 'place' : 'wait' },
    { id: 'habitat', label: 'Habitat', state: habitatReady ? 'done' : habitatSelected || habitatStep === 'choose-habitat' || habitatStep === 'completing-habitat' ? 'active' : 'wait', value: habitatReady ? 'complete' : habitatPowered ? `${Math.round(frameProgress * 100)}%` : habitatConfirmed ? 'selected' : hasFrame ? 'choose' : 'wait' },
    { id: 'solar', label: 'Solar', state: habitatReady || habitatPowered ? 'done' : hasPower || habitatSelected || habitatStep === 'power-habitat' || habitatStep === 'completing-habitat' ? 'active' : 'wait', value: habitatReady ? 'powered' : habitatPowered ? 'powering' : hasPower ? 'not powering' : 'required' },
  ]
  const proceduralCopy = requireDeliveredParts
    ? 'Construction parts are stored in this landing site. Fuse 1 glass from 2 silicon, place the habitat foundation, choose Habitat, then place the solar array with the remaining 2 silicon and 2 aluminium to power it. Move the rover if the tile in front is blocked. The field saves construction progress as you work.'
    : 'This is the same saved landing site and rover. Drill local resource tiles, refine materials when needed, place the habitat foundation, choose Habitat, then power it. The TakeOn field saves construction progress as you work.'

  const framePin = liveStructures.find(item => item.type === 'habitat-frame' || item.type === 'habitat')
  const mapPoints: FieldMapPoint[] = [
    ...(liveRover ? [{ id: 'rover', x: liveRover.x, y: liveRover.y, kind: 'rover' as const }] : []),
    ...liveStructures.flatMap(structure => {
      const kind = fieldMapKindForStructure(structure.type)
      return kind ? [{ id: structure.id, x: structure.x, y: structure.y, kind }] : []
    }),
  ]
  const mapRange = framePin ? { x: framePin.x, y: framePin.y, radius: POWER_RANGE } : undefined
  const showFabricate = !requireDeliveredParts && !hasFrame && !habitatReady
  const showFoundation = !hasFrame && !habitatReady
  const showPower = habitatStep === 'power-habitat' || habitatStep === 'completing-habitat' || (hasPower && !habitatPowered && !habitatReady)
  const showVerify = habitatReady && !marked.current
  const hasStageActions = showFabricate || !glassDone || showFoundation || habitatStep === 'choose-habitat' || showPower || showVerify

  const targetLabel = target.name.split(' ').pop() ?? target.name

  return <section className={`game-screen ${styles.field}`} data-testid="player-outpost-field" aria-label={`${target.name} outpost construction`}>
    <PostLandingHud
      topLeft={authenticatedField ? <HudHeader
        back={leaving ? 'Saving…' : 'Back'}
        onBack={requestLeave}
        disabled={leaving}
        busy={leaving}
        backTestId="outpost-back"
        title={`Outpost · ${targetLabel}`}
        lamp={saving ? 'active' : 'on'}
        help={<HelpButton ref={procedureButtonRef} onClick={() => setProcedureOpen(true)} label="Outpost procedure" testId="outpost-procedure" />}
      >
        <HudSteps steps={stageSteps} testId="outpost-steps" />
      </HudHeader> : <HudHeader back="Back" onBack={onBack} title={`Outpost · ${targetLabel}`} lamp="off" />}
      minimap={<FieldMinimap title="Site map" points={mapPoints} range={mapRange} emptyLabel="Waiting for site" />}
      bottomLeft={!authenticatedField ? <HudPanel label="Account required" testId="outpost-account-notice">
        <div className={styles.notice} role="status">
          <h3>Connect your account to build an outpost</h3>
          <p>This field must be saved to your signed-in Landnam account before it can unlock client contracts.</p>
        </div>
      </HudPanel> : <HudPanel label="Field status">
        <p aria-live="polite" role="status" className={styles.status}><i className="inst-lamp" data-state={saving ? 'active' : 'on'} aria-hidden="true" />{status}</p>
        <div className={styles.cargoLine} role="group" aria-live="polite" aria-label="Rover cargo" data-testid="outpost-cargo">
          <span className={styles.metaLabel}>Cargo</span>
          <div className={styles.cargoCells}>
            {cargoEntries.length > 0 ? cargoEntries.map(([resource, amount]) => <span key={resource} className={styles.cargoCell}><span>{outpostCargoLabel(resource, requireDeliveredParts)}</span><b>{amount}</b></span>) : <span className={styles.cargoEmpty}>Empty</span>}
          </div>
        </div>
        {habitatReady && marked.current && <div data-testid="outpost-built" className={styles.built}>
          <i className="inst-lamp" data-state="done" aria-hidden="true" /> Outpost built · Clients open
          <span className={styles.builtGrant}>Grant {formatCurrency(FIRST_OUTPOST_CLIENT_GRANT, { compact: true })}</span>
        </div>}
        {hasStageActions && <HudActions>
          {showFabricate && <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-refine-plate" disabled={saving} onClick={() => craft('iron-plate', 'iron plate')}>Refine iron plate</button>}
          {!glassDone && <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-refine-glass" disabled={saving || fusionLocked} onClick={() => craft('glass', 'glass')}>Fuse glass</button>}
          {showFoundation && <button type="button" className="ln-btn ln-btn--primary" data-testid="outpost-build-foundation" disabled={saving || !foundationEnabled} onClick={() => build('habitat-frame', 'habitat foundation')}>{requireDeliveredParts && !partsDelivered ? 'Await parts delivery' : requireDeliveredParts && !deliveredFrameMaterialsReady ? 'Prepare materials' : 'Place foundation'}</button>}
          {habitatStep === 'choose-habitat' && <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-choose-habitat" aria-pressed={habitatSelected} disabled={saving} onClick={() => { setHabitatSelected(true); setStatus(hasPower ? 'Habitat selected · completing' : 'Habitat selected · place solar power') }}>Choose Habitat</button>}
          {showPower && <button type="button" className="ln-btn ln-btn--primary" data-testid="outpost-build-power" disabled={saving || habitatStep === 'completing-habitat'} onClick={() => hasPower && !habitatPowered ? void recoverSolar() : build('solar-array', 'solar array')}>{habitatStep === 'completing-habitat' ? `Powering habitat · ${Math.round(frameProgress * 100)}%` : hasPower && !habitatPowered ? 'Resume power' : 'Power Habitat'}</button>}
          {showVerify && <button type="button" className="ln-btn ln-btn--primary" data-testid="outpost-verify-save" disabled={saving} onClick={syncState}>Verify habitat</button>}
        </HudActions>}
        <div className={styles.driveRow}>
          <div role="group" aria-label="Move rover" className={styles.movePad}>
            <button type="button" aria-label="Move rover up" data-dir="up" className={`ln-btn ln-btn--secondary ${styles.padKey}`} onClick={() => ref.current?.move(3)}>↑</button>
            <button type="button" aria-label="Move rover left" data-dir="left" className={`ln-btn ln-btn--secondary ${styles.padKey}`} onClick={() => ref.current?.move(2)}>←</button>
            <span className={styles.padHub} aria-hidden="true" />
            <button type="button" aria-label="Move rover right" data-dir="right" className={`ln-btn ln-btn--secondary ${styles.padKey}`} onClick={() => ref.current?.move(0)}>→</button>
            <button type="button" aria-label="Move rover down" data-dir="down" className={`ln-btn ln-btn--secondary ${styles.padKey}`} onClick={() => ref.current?.move(1)}>↓</button>
          </div>
          <div className={styles.extraActions}>
            {!fromDestination && !requireDeliveredParts && <button type="button" className="ln-btn ln-btn--primary" data-testid="outpost-drill" onClick={() => { if (!ref.current?.mine()) { const rover = ref.current?.rover(); const cargo = ref.current?.currentState()?.rover.cargo; setStatus(outpostMiningFailureHint(rover && { used: rover.cargoUsed, capacity: rover.cargoCapacity, silica: cargo?.silica ?? 0 })) } }}>Drill</button>}
            {!fromDestination && !requireDeliveredParts && !hasCache && <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-build-cache" disabled={saving} onClick={() => build('cache', 'cargo cache')}>Build cache · 2 stone</button>}
            {!fromDestination && !requireDeliveredParts && hasCache && <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-deposit-cargo" disabled={saving || (ref.current?.rover()?.cargoUsed ?? 0) === 0} onClick={() => void depositCargo()}>Store cargo</button>}
            <button type="button" className="ln-btn ln-btn--secondary" onClick={() => ref.current?.toggleView()}>Change view</button>
          </div>
        </div>
      </HudPanel>}
      overlay={authenticatedField && procedureOpen ? <div className={styles.procedureBackdrop} onClick={closeProcedure}>
        <section id="outpost-procedure" className={styles.procedureSheet} role="dialog" aria-modal="true" aria-label="Outpost construction procedure" onClick={event => event.stopPropagation()}>
          <header className={styles.procedureHead}>
            <span className={styles.procedureLabel}>Outpost procedure</span>
            <button type="button" className="ln-btn ln-btn--ghost" onClick={closeProcedure} autoFocus>Close</button>
          </header>
          <div className={styles.procedureBody}>
            <p>{proceduralCopy}</p>
            {!requireDeliveredParts && target.id === 'moon' && <p>Local foundation recipe: crater highlands yield iron for 2 iron plates (4 iron total); silica-rich regolith yields 2 silica for 1 glass; metallic regolith yields titanium. These stay in this site&apos;s rover and do not count as the aluminium, silicon, and nickel shipment receipts required after a standalone touchdown.</p>}
          </div>
        </section>
      </div> : undefined}
    >
      {authenticatedField && <div className={styles.fieldWrap}>
        <TakeOnMount ref={ref} className={styles.fieldMount} adapter={adapter} missionId={fieldId} bodyId={takeonBodyForTarget(target)} target={target} rover={rover} startView="iso" requireSolarTerrain allowSolarFieldCreation
          onReady={mission => { setState(mission); void verifyAndPersistGate(mission) }}
          onEvent={event => {
            if (event.type === 'mined') { setStatus(`${event.payload.amount} ${event.payload.resource ?? 'material'} collected.`); syncState() }
            if (event.type === 'built') {
              const name = event.payload.structure.type === 'habitat-frame' ? 'Habitat foundation' : event.payload.structure.type === 'cache' ? 'Cargo cache' : 'Solar array'
              setStatus(`${name} placed · Saving…`)
              syncState()
            }
            if (event.type === 'buildFailed') setStatus(`Build refused: ${event.payload.reason}`)
            if (event.type === 'crafted') setStatus('Refined material added to rover cargo.')
            if (event.type === 'craftFailed') setStatus(`Refining refused: ${event.payload.reason}`)
          }}
          onError={error => setStatus(`Surface field unavailable: ${error.message}`)} />
      </div>}
    </PostLandingHud>
  </section>
}
