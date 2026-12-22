'use client'

import { defaultSpec, type MissionState, type StructureType, type SyncAdapter } from '@takeon/engine'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Target } from '@/lib/data'
import { useGame } from '@/game-context'
import TakeOnMount, { type TakeOnMountHandle } from '@/components/takeon/TakeOnMount'
import styles from './PlayerOutpostField.module.css'
import { takeonBodyForTarget } from '@/lib/takeon/bodies'
import { glassFusionLocked, outpostConstruction } from '@/lib/takeon/moonConstruction'
import { readSolarFieldIdentity } from '@/lib/takeon/solarFieldIdentity'
import { SolarFieldSync } from '@/lib/takeon/SolarFieldSync'
import { pbLandnam } from '@/lib/pb-landnam'
import { commitFirstOutpostGate, FIRST_OUTPOST_CLIENT_GRANT, foundationBuildEnabled, habitatConstructionStep, outpostMiningFailureHint } from '@/lib/progression/playerOutpost'
import { formatCurrency } from '@/lib/format'
import { reconcileOutpostStatus } from '@/lib/takeon/outpost-status'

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
  const controlsRef = useRef<HTMLDivElement>(null)
  const [moreControls, setMoreControls] = useState(false)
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

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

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

  const updateMoreControls = useCallback(() => {
    const dock = controlsRef.current
    if (dock) setMoreControls(dock.scrollHeight - dock.scrollTop - dock.clientHeight > 4)
  }, [])

  useEffect(() => {
    updateMoreControls()
    window.addEventListener('resize', updateMoreControls)
    return () => window.removeEventListener('resize', updateMoreControls)
  }, [authenticatedField, procedureOpen, state, status, updateMoreControls])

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
    if (!ref.current?.build(type)) setStatus(`Could not place ${label}. Move to a clear tile in front of the rover, then retry.`)
    else setStatus(`${label} placed · Saving…`)
    window.setTimeout(syncState, 200)
  }
  const craft = (recipe: string, label: string) => {
    if (recipe === 'glass' && fusionLocked) {
      setStatus(`Keep ${powerSilica} silica for the solar array before fusing more glass.`)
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
  const stageSteps = [
    { id: 'refine', label: requireDeliveredParts ? 'Glass' : 'Refine', state: glassDone ? 'done' : fusionLocked ? 'hold' : 'active', value: glassDone ? (glassUnits > 0 ? `${glassUnits} ready` : 'done') : fusionLocked ? `keep ${powerSilica} Si` : 'ready' },
    { id: 'frame', label: 'Frame', state: hasFrame || habitatReady ? 'done' : foundationEnabled ? 'active' : 'wait', value: hasFrame || habitatReady ? 'placed' : foundationEnabled ? 'place' : 'wait' },
    { id: 'habitat', label: 'Habitat', state: habitatReady ? 'done' : habitatSelected || habitatStep === 'choose-habitat' || habitatStep === 'completing-habitat' ? 'active' : 'wait', value: habitatReady ? 'complete' : habitatPowered ? `${Math.round(frameProgress * 100)}%` : habitatConfirmed ? 'selected' : hasFrame ? 'choose' : 'wait' },
    { id: 'solar', label: 'Solar', state: habitatPowered ? 'done' : hasPower || habitatSelected || habitatStep === 'power-habitat' || habitatStep === 'completing-habitat' ? 'active' : 'wait', value: habitatPowered ? 'powering' : hasPower ? 'not powering' : 'required' },
  ]
  const proceduralCopy = requireDeliveredParts
    ? 'Construction parts are stored in this landing site. Fuse 1 glass from 2 silica, place the habitat foundation, choose Habitat, then place the solar array with the remaining 2 silica and 2 iron plates to power it. Move the rover if the tile in front is blocked. The field saves construction progress as you work.'
    : 'This is the same saved landing site and rover. Drill local resource tiles, refine materials when needed, place the habitat foundation, choose Habitat, then power it. The TakeOn field saves construction progress as you work.'

  const framePin = liveStructures.find(item => item.type === 'habitat-frame' || item.type === 'habitat')
  const solarPin = liveStructures.find(item => item.type === 'solar-array')
  const mapPoints = framePin && liveRover ? [liveRover, framePin, ...(solarPin ? [solarPin] : [])] : null
  const left = mapPoints ? Math.min(...mapPoints.map(p => p.x)) - 2 : 0
  const top = mapPoints ? Math.min(...mapPoints.map(p => p.y)) - 2 : 0
  const scale = mapPoints ? Math.max(5, Math.max(...mapPoints.map(p => p.x)) - left + 2, Math.max(...mapPoints.map(p => p.y)) - top + 2) : 5
  const point = (p: { x: number; y: number }) => ({ x: 8 + ((p.x-left)/scale)*80, y: 5 + ((p.y-top)/scale)*55 })
  return <section className={`game-screen ${styles.field}`} data-testid="player-outpost-field" aria-label={`${target.name} outpost construction`}>
    <header className={styles.header}>
      <div className={styles.heading}>
        <small className={styles.eyebrow}><i className="inst-lamp" data-state={saving ? 'active' : 'on'} aria-hidden="true" /> SURFACE · {target.name.toUpperCase()}</small>
        <h2 className={styles.title}>Outpost construction</h2>
      </div>
      <button type="button" onClick={requestLeave} disabled={leaving} aria-busy={leaving || undefined} className={`ln-btn ln-btn--ghost ${styles.backButton}`}>{leaving ? 'Saving, then leaving…' : fromDestination ? `Back to ${target.name}` : 'Back to mining'}</button>
    </header>
    {!authenticatedField ? <div role="status" className={styles.notice}><h3>Connect your account to build an outpost</h3><p>This field must be saved to your signed-in Landnam account before it can unlock client contracts.</p><button type="button" className="ln-btn ln-btn--primary" onClick={onBack}>{fromDestination ? `Back to ${target.name}` : 'Back to mining'}</button></div> : <>
    <div className={styles.fieldWrap}>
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
      {mapPoints && framePin && liveRover && <div className={styles.miniMap} aria-label="Outpost minimap">
        <svg viewBox="0 0 96 64" role="img" aria-label="Relative positions of rover, outpost and solar">
          <path d="M8 21h80M8 38h80M8 54h80M32 5v53M60 5v53" stroke="#6d95ae" strokeOpacity=".24" fill="none" />
          {solarPin && <circle cx={point(solarPin).x} cy={point(solarPin).y} r="3" fill="#91a7ff" />}
          <rect x={point(framePin).x-3} y={point(framePin).y-3} width="6" height="6" fill="#f4d987" />
          <circle cx={point(liveRover).x} cy={point(liveRover).y} r="4.3" stroke="#7ef0f0" fill="none" strokeWidth="1.5" />
        </svg>
        <span><b>○</b> Rover <b>■</b> Outpost{solarPin && <> <b>●</b> Solar</>}</span>
      </div>}
    </div>
    <div ref={controlsRef} onScroll={updateMoreControls} className={`inst-dock ${styles.controls}`}>
      <div className={styles.dockTop}>
        <div className={styles.statusReadout}>
          <span className={styles.readoutLabel}><i className="inst-lamp" data-state={saving ? 'active' : 'on'} aria-hidden="true" /> FIELD STATUS</span>
          <p aria-live="polite" role="status" className={styles.status}>{status}</p>
        </div>
        <div className={styles.cargoReadout} role="group" aria-live="polite" aria-label="Rover cargo" data-testid="outpost-cargo">
          <span className={styles.readoutLabel}>Rover cargo</span>
          <div className={styles.cargoCells}>
            {cargoEntries.length > 0 ? cargoEntries.map(([resource, amount]) => <span key={resource} className={styles.cargoCell}><span>{resource.replace(/-/g, ' ')}</span><b>{amount}</b></span>) : <span className={styles.cargoEmpty}>Empty</span>}
          </div>
        </div>
        <ol className={`inst-steps ${styles.stages}`} aria-label="Construction stages">
          {stageSteps.map(stage => <li key={stage.id} className={`inst-step ${styles.stage}`} data-state={stage.state === 'done' ? 'done' : stage.state === 'active' ? 'active' : 'todo'}>
            <span>{stage.label}</span>
            <small>{stage.value}</small>
          </li>)}
        </ol>
        <button ref={procedureButtonRef} type="button" className={`ln-btn ln-btn--secondary ${styles.procedureButton}`} aria-haspopup="dialog" aria-expanded={procedureOpen} onClick={() => setProcedureOpen(true)}>Procedure</button>
      </div>
      {habitatReady && marked.current && <div data-testid="outpost-built" className={styles.built}>
        <i className="inst-lamp" data-state="done" aria-hidden="true" /> Outpost built · Clients open
        <span className={styles.builtGrant}>Grant {formatCurrency(FIRST_OUTPOST_CLIENT_GRANT, { compact: true })}</span>
      </div>}
      <div className={styles.consoleRow}>
        <div className={`${styles.bank} ${styles.driveBank}`}>
          <span className={styles.bankLabel}>Drive</span>
          <div className={styles.driveCluster}>
            <div role="group" aria-label="Move rover" className={styles.movePad}>
              <button type="button" aria-label="Move rover up" data-dir="up" className={`ln-btn ln-btn--secondary ${styles.padKey}`} onClick={() => ref.current?.move(3)}>↑</button>
              <button type="button" aria-label="Move rover left" data-dir="left" className={`ln-btn ln-btn--secondary ${styles.padKey}`} onClick={() => ref.current?.move(2)}>←</button>
              <span className={styles.padHub} aria-hidden="true" />
              <button type="button" aria-label="Move rover right" data-dir="right" className={`ln-btn ln-btn--secondary ${styles.padKey}`} onClick={() => ref.current?.move(0)}>→</button>
              <button type="button" aria-label="Move rover down" data-dir="down" className={`ln-btn ln-btn--secondary ${styles.padKey}`} onClick={() => ref.current?.move(1)}>↓</button>
            </div>
            <div className={styles.bankKeys}>
              {!fromDestination && !requireDeliveredParts && <button type="button" className="ln-btn ln-btn--primary" data-testid="outpost-drill" onClick={() => { if (!ref.current?.mine()) { const rover = ref.current?.rover(); const cargo = ref.current?.currentState()?.rover.cargo; setStatus(outpostMiningFailureHint(rover && { used: rover.cargoUsed, capacity: rover.cargoCapacity, silica: cargo?.silica ?? 0 })) } }}>Drill</button>}
              {!fromDestination && !requireDeliveredParts && !hasCache && <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-build-cache" disabled={saving} onClick={() => build('cache', 'cargo cache')}>Build cache · 2 stone</button>}
              {!fromDestination && !requireDeliveredParts && hasCache && <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-deposit-cargo" disabled={saving || (ref.current?.rover()?.cargoUsed ?? 0) === 0} onClick={() => void depositCargo()}>Store cargo</button>}
              <button type="button" className="ln-btn ln-btn--ghost" onClick={() => ref.current?.toggleView()}>Change view</button>
            </div>
          </div>
        </div>
        <div className={`${styles.bank} ${styles.fabricateBank}`}>
          <span className={styles.bankLabel}>Fabricate</span>
          <div className={styles.bankKeys}>
            {!requireDeliveredParts && <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-refine-plate" disabled={saving} onClick={() => craft('iron-plate', 'iron plate')}>Refine iron plate</button>}
            <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-refine-glass" disabled={saving || fusionLocked} onClick={() => craft('glass', 'glass')}>Fuse glass</button>
          </div>
        </div>
        <div className={`${styles.bank} ${styles.bankWide}`}>
          <span className={styles.bankLabel}>Assemble</span>
          <div className={styles.bankKeys}>
            <button type="button" className="ln-btn ln-btn--primary" data-testid="outpost-build-foundation" disabled={saving || !foundationEnabled || hasFrame || habitatReady} onClick={() => build('habitat-frame', 'habitat foundation')}>{habitatReady ? 'Habitat complete' : hasFrame ? 'Foundation placed' : requireDeliveredParts && !partsDelivered ? 'Await parts delivery' : requireDeliveredParts && !deliveredFrameMaterialsReady ? 'Prepare materials' : 'Place foundation'}</button>
            {habitatStep === 'choose-habitat' && <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-choose-habitat" aria-pressed={habitatSelected} disabled={saving} onClick={() => { setHabitatSelected(true); setStatus(hasPower ? 'Habitat selected · completing' : 'Habitat selected · place solar power') }}>Choose Habitat</button>}
            {habitatStep !== 'complete' && <button type="button" className="ln-btn ln-btn--secondary" data-testid="outpost-build-power" disabled={saving || habitatStep === 'foundation' || habitatStep === 'choose-habitat' || habitatStep === 'completing-habitat'} onClick={() => hasPower && !habitatPowered ? void recoverSolar() : build('solar-array', 'solar array')}>{habitatStep === 'completing-habitat' ? `Powering habitat · ${Math.round(frameProgress * 100)}%` : hasPower && !habitatPowered ? 'Resume power' : habitatStep === 'power-habitat' ? 'Power Habitat' : 'Foundation first'}</button>}
            {habitatReady && !marked.current && <button type="button" className="ln-btn ln-btn--primary" data-testid="outpost-verify-save" disabled={saving} onClick={syncState}>Verify habitat</button>}
          </div>
        </div>
      </div>
      {moreControls && <span className={styles.scrollCue} aria-hidden="true">Scroll ↓</span>}
    </div>
    </>}
    {authenticatedField && procedureOpen && <div className={styles.procedureBackdrop} onClick={closeProcedure}>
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
    </div>}
  </section>
}
