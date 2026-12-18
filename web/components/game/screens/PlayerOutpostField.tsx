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

/** Authenticated, durable outpost construction in the ordinary post-lander field. */
export default function PlayerOutpostField({ target, siteId, adapter, localOnly = false, requireDeliveredParts = false, partsDelivered = false, fromDestination = false, onBack }: { target: Target; siteId: string; adapter: SyncAdapter; localOnly?: boolean; requireDeliveredParts?: boolean; partsDelivered?: boolean; fromDestination?: boolean; onBack: () => void }) {
  const game = useGame()
  const ref = useRef<TakeOnMountHandle>(null)
  const rover = useMemo(() => defaultSpec(), [])
  const [state, setState] = useState<MissionState | null>(null)
  const [status, setStatus] = useState(requireDeliveredParts ? 'Fuse one glass from 2 silica, then place the foundation on a clear adjacent tile. Keep 2 silica for the solar array.' : 'Move the rover with the arrows. Drill nearby ground to collect TakeOn materials.')
  const [saving, setSaving] = useState(false)
  const [habitatSelected, setHabitatSelected] = useState(false)
  const verification = useRef(false)
  const marked = useRef(false)
  const fieldId = siteId
  const habitatReady = !!state?.structures.some(structure => structure.type === 'habitat')
  const hasFrame = !!state?.structures.some(structure => structure.type === 'habitat-frame')
  const hasPower = !!state?.structures.some(structure => structure.type === 'solar-array' || structure.type === 'generator')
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
  const habitatStep = habitatConstructionStep({ hasFrame, selected: habitatSelected, hasPower, complete: habitatReady })
  const authenticatedField = localOnly || (!!game.authUserId && pbLandnam.authStore.record?.id === game.authUserId)

  const verifyAndPersistGate = useCallback(async (snapshot: MissionState) => {
    setState(snapshot)
    if (!snapshot.structures.some(structure => structure.type === 'habitat') || verification.current || marked.current) return
    verification.current = true
    setSaving(true)
    setStatus('Saving the completed habitat to your field…')
    try {
      const saved = await ref.current?.saveNow()
      if (!saved?.structures.some(structure => structure.type === 'habitat')) throw new Error('Completed habitat was not included in the field save')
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
        ? 'The habitat could not be confirmed in this browser save. Client contracts remain locked; save again and retry.'
        : 'The habitat or account progress is not confirmed by PocketBase. Client contracts remain locked; reconnect and verify again.')
      marked.current = true
      setStatus(`Habitat saved. Client contracts are now open on the Mission Board, with a ${formatCurrency(FIRST_OUTPOST_CLIENT_GRANT, { compact: true })} first-client launch grant in your account.`)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not verify the saved habitat. Reconnect and try again.')
    } finally {
      verification.current = false
      setSaving(false)
    }
  }, [adapter, fieldId, game.markFirstOutpostPlaced, localOnly, target.id])

  const syncState = useCallback(() => {
    const current = ref.current?.currentState()
    if (current) void verifyAndPersistGate(current)
  }, [verifyAndPersistGate])

  useEffect(() => {
    if (!ref.current || !state) return
    const id = window.setInterval(syncState, 900)
    return () => window.clearInterval(id)
  }, [state !== null, syncState])

  const build = (type: StructureType, label: string) => {
    if (!ref.current?.build(type)) setStatus(`Could not place ${label}. Move the rover so a clear adjacent tile is in front, and check its cargo.`)
    else setStatus(`${label} placed. Saving the field…`)
    window.setTimeout(syncState, 200)
  }
  const leave = async () => {
    if (saving) return
    setSaving(true)
    try {
      const field = ref.current
      if (!field || !await field.saveNow()) throw new Error('Field not ready')
      await field.stopSaving()
      onBack()
    } catch {
      setStatus('Could not save the outpost field. Reconnect and retry before leaving.')
    } finally { setSaving(false) }
  }
  const craft = (recipe: string, label: string) => {
    if (recipe === 'glass' && fusionLocked) {
      setStatus(`Keep ${powerSilica} silica for the solar array before fusing more glass.`)
      return
    }
    if (!ref.current?.craft(recipe)) setStatus(`Could not make ${label}. The rover needs the recipe materials and sufficient energy.`)
    else setStatus(`${label} refined from rover cargo.`)
    window.setTimeout(syncState, 200)
  }
  const depositCargo = async () => {
    const moved = ref.current?.deposit() ?? 0
    if (!moved) {
      setStatus(hasCache ? 'Move beside the cargo cache, then store cargo.' : 'Place a cargo cache first; it costs the two stone aboard the rover.')
      return
    }
    setStatus(`Stored ${moved} units in the field cargo cache. Saving the field…`)
    const saved = await ref.current?.saveNow()
    if (!saved) setStatus('Cargo is in the cache, but the field save did not complete. Retry saving before leaving.')
    else setStatus(`Stored ${moved} units in the field cargo cache. They remain banked in this field; mine fresh materials for construction.`)
  }

  return <section className={`game-screen ${styles.field}`} data-testid="player-outpost-field" aria-label={`${target.name} outpost construction`}>
    <header className={styles.header}>
      <div><small className={styles.eyebrow}>SURFACE · {target.name.toUpperCase()}</small><h2 className={styles.title}>Outpost construction</h2></div>
      <button type="button" onClick={() => void leave()} className={`${styles.tap} ${styles.backButton}`}>{fromDestination ? `Back to ${target.name} site` : 'Back to mining'}</button>
    </header>
    {!authenticatedField ? <div role="status" className={styles.notice}><h3>Connect your account to build an outpost</h3><p>This field must be saved to your signed-in Landnam account before it can unlock client contracts.</p><button type="button" className={styles.tap} onClick={onBack}>{fromDestination ? `Back to ${target.name} site` : 'Back to mining'}</button></div> : <>
    <div className={styles.fieldWrap}>
      <TakeOnMount ref={ref} className={styles.fieldMount} adapter={adapter} missionId={fieldId} bodyId={takeonBodyForTarget(target)} target={target} rover={rover} startView="iso" requireSolarTerrain allowSolarFieldCreation
        onReady={mission => { setState(mission); void verifyAndPersistGate(mission) }}
        onEvent={event => {
          if (event.type === 'mined') { setStatus(`${event.payload.amount} ${event.payload.resource ?? 'surface material'} collected from the tile.`); syncState() }
          if (event.type === 'built') {
            const name = event.payload.structure.type === 'habitat-frame' ? 'Habitat foundation' : event.payload.structure.type === 'cache' ? 'Cargo cache' : 'Solar array'
            setStatus(`${name} placed. The field is saving.`)
            syncState()
          }
          if (event.type === 'buildFailed') setStatus(`Build refused: ${event.payload.reason}`)
          if (event.type === 'crafted') setStatus('Refined material added to rover cargo.')
          if (event.type === 'craftFailed') setStatus(`Refining refused: ${event.payload.reason}`)
        }}
        onError={error => setStatus(`Surface field unavailable: ${error.message}`)} />
    </div>
    <div className={styles.controls}>
      <p aria-live="polite" role="status" className={styles.status}>{status}</p>
      <p aria-live="polite" aria-label="Rover cargo" data-testid="outpost-cargo" className={styles.cargo}>
        Rover cargo: {Object.entries(state?.rover.cargo ?? {}).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0).map(([resource, amount]) => `${resource} ${amount}`).join(' · ') || 'empty'}
      </p>
      <p className={styles.hint}>{requireDeliveredParts ? 'Construction parts are stored in this landing site. Fuse 1 glass from 2 silica, place the habitat foundation, choose Habitat, then place the solar array with the remaining 2 silica and 2 iron plates to power it. Move the rover if the tile in front is blocked. The field saves construction progress as you work.' : 'This is the same saved landing site and rover. Drill local resource tiles, refine materials when needed, place the habitat foundation, choose Habitat, then power it. The TakeOn field saves construction progress as you work.'}</p>
      {!requireDeliveredParts && target.id === 'moon' && <p className={styles.hint}>Local foundation recipe: crater highlands yield iron for 2 iron plates (4 iron total); silica-rich regolith yields 2 silica for 1 glass; metallic regolith yields titanium. These stay in this site's rover and do not count as the aluminium, silicon, and nickel shipment receipts required after a standalone touchdown.</p>}
      <div className={styles.controlRow}>
        <div role="group" aria-label="Move rover" className={styles.movePad}>
          <button type="button" aria-label="Move rover right" className={styles.tap} onClick={() => ref.current?.move(0)}>→</button>
          <button type="button" aria-label="Move rover down" className={styles.tap} onClick={() => ref.current?.move(1)}>↓</button>
          <button type="button" aria-label="Move rover left" className={styles.tap} onClick={() => ref.current?.move(2)}>←</button>
          <button type="button" aria-label="Move rover up" className={styles.tap} onClick={() => ref.current?.move(3)}>↑</button>
        </div>
        {!fromDestination && !requireDeliveredParts && <button type="button" className={styles.tap} data-testid="outpost-drill" onClick={() => { if (!ref.current?.mine()) { const rover = ref.current?.rover(); const cargo = ref.current?.currentState()?.rover.cargo; setStatus(outpostMiningFailureHint(rover && { used: rover.cargoUsed, capacity: rover.cargoCapacity, silica: cargo?.silica ?? 0 })) } }}>Drill</button>}
        {!fromDestination && !requireDeliveredParts && !hasCache && <button type="button" className={styles.tap} data-testid="outpost-build-cache" disabled={saving} onClick={() => build('cache', 'cargo cache')}>Build cargo cache · 2 stone</button>}
        {!fromDestination && !requireDeliveredParts && hasCache && <button type="button" className={styles.tap} data-testid="outpost-deposit-cargo" disabled={saving || (ref.current?.rover()?.cargoUsed ?? 0) === 0} onClick={() => void depositCargo()}>Store cargo in cache</button>}
        <button type="button" className={styles.tap} onClick={() => ref.current?.toggleView()}>Change view</button>
        {!requireDeliveredParts && <button type="button" className={styles.tap} data-testid="outpost-refine-plate" disabled={saving} onClick={() => craft('iron-plate', 'iron plate')}>Refine iron plate</button>}
        <button type="button" className={styles.tap} data-testid="outpost-refine-glass" disabled={saving || fusionLocked} onClick={() => craft('glass', 'glass')}>Fuse glass</button>
        <button type="button" className={styles.tap} data-testid="outpost-build-foundation" disabled={saving || !foundationEnabled || hasFrame || habitatReady} onClick={() => build('habitat-frame', 'habitat foundation')}>{habitatReady ? 'Habitat complete' : hasFrame ? 'Foundation placed' : requireDeliveredParts && !partsDelivered ? 'Await construction parts delivery' : requireDeliveredParts && !deliveredFrameMaterialsReady ? 'Prepare delivered foundation materials' : 'Place habitat foundation'}</button>
        {habitatStep === 'choose-habitat' && <button type="button" className={styles.tap} data-testid="outpost-choose-habitat" aria-pressed={habitatSelected} disabled={saving} onClick={() => { setHabitatSelected(true); setStatus(hasPower ? 'Habitat selected. The powered foundation is completing.' : 'Habitat selected. Place a solar array to power its completion.') }}>Choose Habitat</button>}
        {habitatStep !== 'complete' && <button type="button" className={styles.tap} data-testid="outpost-build-power" disabled={saving || habitatStep === 'foundation' || habitatStep === 'choose-habitat' || habitatStep === 'completing-habitat'} onClick={() => build('solar-array', 'solar array')}>{habitatStep === 'completing-habitat' ? 'Habitat completing · powered' : habitatStep === 'power-habitat' ? 'Power and complete Habitat' : 'Place foundation first'}</button>}
        {habitatReady && !marked.current && <button type="button" className={styles.tap} data-testid="outpost-verify-save" disabled={saving} onClick={syncState}>Verify saved habitat</button>}
      </div>
      {habitatReady && marked.current && <p data-testid="outpost-built" className={styles.built}>First outpost built · Mission Board clients unlocked</p>}
    </div>
    </>}
  </section>
}
