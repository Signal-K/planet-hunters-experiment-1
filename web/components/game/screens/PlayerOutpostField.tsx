'use client'

import { defaultSpec, type MissionState, type StructureType } from '@takeon/engine'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Target } from '@/lib/data'
import { useGame } from '@/game-context'
import TakeOnMount, { type TakeOnMountHandle } from '@/components/takeon/TakeOnMount'
import { takeonBodyForTarget } from '@/lib/takeon/bodies'
import { LandnamSync } from '@/lib/takeon/LandnamSync'
import { pbLandnam } from '@/lib/pb-landnam'
import { commitFirstOutpostGate, habitatConstructionStep, outpostMiningFailureHint } from '@/lib/progression/playerOutpost'

const FIELD_ID = (targetId: string) => `player-outpost-${targetId}`

/** Authenticated, durable outpost construction in the ordinary post-lander field. */
export default function PlayerOutpostField({ target, onBack }: { target: Target; onBack: () => void }) {
  const game = useGame()
  const ref = useRef<TakeOnMountHandle>(null)
  const adapter = useMemo(() => new LandnamSync(), [game.authUserId])
  const rover = useMemo(() => defaultSpec(), [])
  const [state, setState] = useState<MissionState | null>(null)
  const [status, setStatus] = useState('Move the rover with the arrows. Drill nearby ground to collect TakeOn materials.')
  const [saving, setSaving] = useState(false)
  const [habitatSelected, setHabitatSelected] = useState(false)
  const verification = useRef(false)
  const marked = useRef(false)
  const fieldId = FIELD_ID(target.id)
  const habitatReady = !!state?.structures.some(structure => structure.type === 'habitat')
  const hasFrame = !!state?.structures.some(structure => structure.type === 'habitat-frame')
  const hasPower = !!state?.structures.some(structure => structure.type === 'solar-array' || structure.type === 'generator')
  const hasCache = !!state?.structures.some(structure => structure.type === 'cache')
  const habitatStep = habitatConstructionStep({ hasFrame, selected: habitatSelected, hasPower, complete: habitatReady })
  const authenticatedField = !!game.authUserId && pbLandnam.authStore.record?.id === game.authUserId

  const verifyAndPersistGate = useCallback(async (snapshot: MissionState) => {
    setState(snapshot)
    if (!snapshot.structures.some(structure => structure.type === 'habitat') || verification.current || marked.current) return
    verification.current = true
    setSaving(true)
    setStatus('Saving the completed habitat to your field…')
    try {
      const saved = await ref.current?.saveNow()
      if (!saved?.structures.some(structure => structure.type === 'habitat')) throw new Error('Completed habitat was not included in the field save')
      const committed = await commitFirstOutpostGate(
        () => adapter.hasPersistedHabitat(fieldId),
        () => game.markFirstOutpostPlaced(),
      )
      if (!committed) throw new Error('The habitat or account progress is not confirmed by PocketBase. Client contracts remain locked; reconnect and verify again.')
      marked.current = true
      setStatus('Habitat saved. Client contracts are now available on the Mission Board.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not verify the saved habitat. Reconnect and try again.')
    } finally {
      verification.current = false
      setSaving(false)
    }
  }, [adapter, fieldId, game.markFirstOutpostPlaced])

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
    if (!ref.current?.build(type)) setStatus(`Could not place ${label}. Move the rover beside a clear, level tile and check its cargo.`)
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

  return <section className="game-screen" data-testid="player-outpost-field" aria-label={`${target.name} outpost construction`} style={{ position: 'absolute', inset: 0, zIndex: 30, background: '#090e18', color: '#eef4fb', display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr) auto', padding: 12, gap: 10 }}>
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <div><small style={{ color: '#9fc8dc', letterSpacing: '.12em' }}>SURFACE · {target.name.toUpperCase()}</small><h2 style={{ margin: '4px 0' }}>Establish your first outpost</h2></div>
      <button type="button" onClick={() => void leave()} style={{ minHeight: 44 }}>Back to mining</button>
    </header>
    {!authenticatedField ? <div role="status" style={{ display: 'grid', placeContent: 'center', textAlign: 'center', padding: 24, border: '1px solid #34475b', borderRadius: 8 }}><h3>Connect your account to build an outpost</h3><p>This field must be saved to your signed-in Landnam account before it can unlock client contracts.</p><button type="button" onClick={onBack}>Back to mining</button></div> : <>
    <div style={{ position: 'relative', minHeight: 0, overflow: 'hidden', border: '1px solid #34475b', borderRadius: 8 }}>
      <TakeOnMount ref={ref} adapter={adapter} missionId={fieldId} bodyId={takeonBodyForTarget(target)} target={target} rover={rover} startView="iso"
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
    <div style={{ display: 'grid', gap: 8, background: '#111c29', border: '1px solid #34475b', borderRadius: 8, padding: 10 }}>
      <p aria-live="polite" role="status" style={{ margin: 0 }}>{status}</p>
      <p aria-live="polite" aria-label="Rover cargo" data-testid="outpost-cargo" style={{ margin: 0, color: '#b9c8d6' }}>
        Rover cargo: {Object.entries(state?.rover.cargo ?? {}).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0).map(([resource, amount]) => `${resource} ${amount}`).join(' · ') || 'empty'}
      </p>
      <div role="list" aria-label="Moon resource guide" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', color: '#c8d4df' }}>
        <span role="listitem"><i aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, marginRight: 5, background: '#8d8a86' }} />Crater highlands · iron ×2</span>
        <span role="listitem"><i aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, marginRight: 5, background: '#9aa3b4' }} />Metallic regolith · titanium ×1</span>
        <span role="listitem"><i aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, marginRight: 5, background: '#b8b6a7' }} />Silica-rich regolith · silica ×2</span>
      </div>
      <p style={{ margin: 0, color: '#b9c8d6' }}>Moon resources: drill Crater highlands for iron (2 per tile), Metallic regolith for titanium (1), and Silica-rich regolith for silica (2). Recipes use 2 iron → 1 plate and 2 silica → 1 glass. Starter foundation: 2 plates, 1 glass, 1 titanium; solar array: 2 iron, 2 silica. Place the foundation, choose Habitat, then power it; the engine completes it after about 30 powered seconds.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <div role="group" aria-label="Move rover" style={{ display: 'inline-flex', gap: 4 }}>
          <button type="button" aria-label="Move rover right" onClick={() => ref.current?.move(0)}>→</button>
          <button type="button" aria-label="Move rover down" onClick={() => ref.current?.move(1)}>↓</button>
          <button type="button" aria-label="Move rover left" onClick={() => ref.current?.move(2)}>←</button>
          <button type="button" aria-label="Move rover up" onClick={() => ref.current?.move(3)}>↑</button>
        </div>
        <button type="button" data-testid="outpost-drill" onClick={() => { if (!ref.current?.mine()) { const rover = ref.current?.rover(); const cargo = ref.current?.currentState()?.rover.cargo; setStatus(outpostMiningFailureHint(rover && { used: rover.cargoUsed, capacity: rover.cargoCapacity, silica: cargo?.silica ?? 0 })) } }}>Drill</button>
        {!hasCache && <button type="button" data-testid="outpost-build-cache" disabled={saving} onClick={() => build('cache', 'cargo cache')}>Build cargo cache · 2 stone</button>}
        {hasCache && <button type="button" data-testid="outpost-deposit-cargo" disabled={saving || (ref.current?.rover()?.cargoUsed ?? 0) === 0} onClick={() => void depositCargo()}>Store cargo in cache</button>}
        <button type="button" onClick={() => ref.current?.toggleView()}>Change view</button>
        <button type="button" data-testid="outpost-refine-plate" disabled={saving} onClick={() => craft('iron-plate', 'iron plate')}>Refine iron plate</button>
        <button type="button" data-testid="outpost-refine-glass" disabled={saving} onClick={() => craft('glass', 'glass')}>Fuse glass</button>
        <button type="button" data-testid="outpost-build-foundation" disabled={saving || hasFrame || habitatReady} onClick={() => build('habitat-frame', 'habitat foundation')}>{habitatReady ? 'Habitat complete' : hasFrame ? 'Foundation placed' : 'Place habitat foundation'}</button>
        {habitatStep === 'choose-habitat' && <button type="button" data-testid="outpost-choose-habitat" aria-pressed={habitatSelected} disabled={saving} onClick={() => { setHabitatSelected(true); setStatus(hasPower ? 'Habitat selected. The powered foundation is completing.' : 'Habitat selected. Place a solar array to power its completion.') }}>Choose Habitat</button>}
        {habitatStep !== 'complete' && <button type="button" data-testid="outpost-build-power" disabled={saving || habitatStep === 'foundation' || habitatStep === 'choose-habitat' || habitatStep === 'completing-habitat'} onClick={() => build('solar-array', 'solar array')}>{habitatStep === 'completing-habitat' ? 'Habitat completing · powered' : habitatStep === 'power-habitat' ? 'Power and complete Habitat' : 'Place foundation first'}</button>}
        {habitatReady && !marked.current && <button type="button" data-testid="outpost-verify-save" disabled={saving} onClick={syncState}>Verify saved habitat</button>}
      </div>
      {habitatReady && marked.current && <p data-testid="outpost-persisted" style={{ margin: 0, color: '#9be5c3' }}>First outpost persisted · Mission Board clients unlocked</p>}
    </div>
    </>}
  </section>
}
