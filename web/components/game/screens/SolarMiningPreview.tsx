'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { defaultSpec, LocalSync, type MissionState } from '@takeon/engine'
import type { Target } from '@/lib/data'
import type { MissionZone } from '@/lib/data/mission-zone'
import TakeOnMount, { type TakeOnMountHandle, type TakeOnRoverPose, type TakeOnSaveState } from '@/components/takeon/TakeOnMount'
import { takeonBodyForTarget } from '@/lib/takeon/bodies'
import { mineralFromSolarResource } from '@/lib/takeon/solarMining'
import { SolarFieldSync, solarFieldId } from '@/lib/takeon/SolarFieldSync'
import SolarFieldConflictRecovery from '@/components/game/SolarFieldConflictRecovery'
import { GuestSolarFieldSync } from '@/lib/takeon/GuestSolarFieldSync'
import PlayerOutpostField from './PlayerOutpostField'
import RoverHud, { type HudAction, type HudStep } from '@/components/game/hud/RoverHud'
import FieldMinimap, { fieldMapKindForStructure, type FieldMapPoint } from '@/components/game/hud/FieldMinimap'
import { blockedMoveMessage, holdResourceItems, holdUnits } from '@/lib/rover/roverHud'
import styles from './SolarMiningPreview.module.css'

/** Isolated fixture storage; never reads or writes the player's local Takeon saves. */
function fixtureStorage(): Storage {
  const prefix = 'landnam-solar-mining-fixture-v2:'
  return {
    get length() { return 0 }, clear() {}, key() { return null },
    getItem(key) { return localStorage.getItem(prefix + key) },
    setItem(key, value) { localStorage.setItem(prefix + key, value) },
    removeItem(key) { localStorage.removeItem(prefix + key) },
  }
}

const wait = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))

/** Field operations for both the isolated fixture and account-backed missions. */
export default function SolarMiningPreview({ target, zone, persistent = false, stageGuestMode = false, runId, requireDeliveredParts = false, partsDelivered = false, onPause, onComplete }: {
  target: Target; zone: MissionZone; persistent?: boolean; stageGuestMode?: boolean; runId?: string; requireDeliveredParts?: boolean; partsDelivered?: boolean; onPause?: () => void; onComplete?: (cargo: Record<string, number>) => void
}) {
  const rover = useMemo(() => defaultSpec(), [])
  const adapter = useMemo(() => persistent
    ? new SolarFieldSync()
    : stageGuestMode ? new GuestSolarFieldSync()
    : new LocalSync(typeof window === 'undefined' ? undefined : fixtureStorage()), [persistent, stageGuestMode])
  const ref = useRef<TakeOnMountHandle>(null)
  const [state, setState] = useState<MissionState | null>(null)
  const [livePose, setLivePose] = useState<TakeOnRoverPose | null>(null)
  const [liveStructures, setLiveStructures] = useState<Array<{ id: string; type: string; x: number; y: number; powered: boolean }>>([])
  const [landingPoint, setLandingPoint] = useState<{ x: number; y: number } | null>(null)
  const [faced, setFaced] = useState<{ x: number; y: number } | null>(null)
  const [mounted, setMounted] = useState(true)
  const [outpostOpen, setOutpostOpen] = useState(false)
  const [error, setError] = useState('')
  const [drillStatus, setDrillStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [checkingReceipt, setCheckingReceipt] = useState(false)
  const [saveState, setSaveState] = useState<TakeOnSaveState | { status: 'idle' }>({ status: 'idle' })
  const [moveNote, setMoveNote] = useState('')
  const completeRef = useRef(onComplete)
  completeRef.current = onComplete
  const [mountKey, setMountKey] = useState(0)
  const savingRef = useRef(false)
  const checkingReceiptRef = useRef(false)
  checkingReceiptRef.current = checkingReceipt
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const syncField = useCallback(() => {
    const field = ref.current
    if (!field) return
    const current = field.currentState?.()
    if (current) setState(current)
    setLivePose(field.rover?.() ?? null)
    setLiveStructures(field.structures?.() ?? [])
    setLandingPoint(field.landingSite?.() ?? null)
    setFaced(field.facedTile?.() ?? null)
  }, [])

  const fieldReady = state !== null
  const ready = useCallback((next: MissionState) => {
    setState(next)
    const field = ref.current
    if (field) {
      setLivePose(field.rover?.() ?? null)
      setLiveStructures(field.structures?.() ?? [])
      setLandingPoint(field.landingSite?.() ?? null)
      setFaced(field.facedTile?.() ?? null)
    }
  }, [])
  const receive = useCallback(() => { syncField() }, [syncField])

  useEffect(() => {
    if (!mounted) return
    syncField()
    const id = window.setInterval(syncField, 500)
    return () => window.clearInterval(id)
  }, [mounted, mountKey, fieldReady, syncField])

  useEffect(() => {
    if (!mounted || !state) return
    const off = ref.current?.onBlocked?.(reason => {
      if (mountedRef.current) setMoveNote(blockedMoveMessage(reason))
    })
    return off
  }, [mounted, mountKey, fieldReady])

  useEffect(() => {
    if (!moveNote) return
    const id = window.setTimeout(() => setMoveNote(''), 4000)
    return () => window.clearTimeout(id)
  }, [moveNote])

  useEffect(() => {
    if (!persistent || !(adapter instanceof SolarFieldSync) || !fieldReady) return
    if (!runId) { setCheckingReceipt(false); return }
    let active = true
    setCheckingReceipt(true)
    void adapter.recoverMissionTransfer(runId).then(async cargo => {
      if (!active || cargo === null) return
      // Do not allow an old autosave to restore a hold already transferred.
      await ref.current?.stopSaving()
      if (active) completeRef.current?.(cargo)
    }).catch(() => {
      if (active) setError('Could not check for a previous return. Your field is saved; reconnect before transferring cargo.')
    }).finally(() => { if (active) setCheckingReceipt(false) })
    return () => { active = false }
  }, [adapter, fieldReady, persistent, runId])

  const busy = saving || checkingReceipt
  const used = livePose?.cargoUsed ?? state?.rover.cargoUsed ?? 0
  const capacity = livePose?.cargoCapacity ?? state?.rover.stats.cargoCapacity ?? 10
  const cargo = livePose?.cargo ?? state?.rover.cargo ?? {}
  const resourceItems = holdResourceItems(cargo, requireDeliveredParts)
  const cargoUnits = holdUnits(cargo)
  const full = capacity > 0 && used >= capacity
  const stone = cargo.stone ?? 0
  const edits = Object.keys(state?.edits ?? {}).length
  const hasHabitat = liveStructures.some(structure => structure.type === 'habitat')
    || !!state?.structures.some(structure => structure.type === 'habitat')
  const hasCache = liveStructures.some(structure => structure.type === 'cache')
    || !!state?.structures.some(structure => structure.type === 'cache')

  const handleSaveState = useCallback((next: TakeOnSaveState) => {
    if (mountedRef.current) setSaveState(next)
  }, [])

  const pause = async () => {
    if (savingRef.current || checkingReceiptRef.current) return
    if (!mounted) {
      if (persistent) onPause?.()
      return
    }
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      const saved = await ref.current?.saveNow()
      if (!saved) throw new Error('Field not ready')
      setState(saved)
      if (persistent) onPause?.()
      else setMounted(false)
    } catch { setError('Could not save the field. Try again before leaving.') }
    finally { savingRef.current = false; setSaving(false) }
  }

  const returnWithCargo = async () => {
    if (savingRef.current || checkingReceiptRef.current || !onComplete) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      const saved = await ref.current?.saveNow()
      if (!saved) throw new Error('Field not ready')
      if (persistent) {
        if (!runId || !(adapter instanceof SolarFieldSync)) throw new Error('Mission is not ready')
        await ref.current?.stopSaving()
        const minerals = await adapter.transferToMission(runId)
        onComplete(minerals)
        return
      }
      const minerals: Record<string, number> = {}
      for (const [resource, amount] of Object.entries(saved.rover.cargo)) {
        const mineral = mineralFromSolarResource(resource)
        if (mineral && typeof amount === 'number' && amount > 0) minerals[mineral] = (minerals[mineral] ?? 0) + amount
      }
      // This path exists only in the isolated stage fixture. Keep the edited
      // field but empty its hold before leaving, so a revisit cannot sell the
      // same cargo again. Live transfers use the separate receipt mechanism.
      ref.current?.emptyCargo()
      if (!await ref.current?.saveNow()) throw new Error('Field not ready')
      onComplete(minerals)
    } catch (reason) {
      setError(reason instanceof Error ? `Could not return cargo: ${reason.message}. Reconnect and try again.` : 'Could not return cargo. Reconnect and try again.')
      setMounted(false)
      setState(null)
      setMountKey(key => key + 1)
      setMounted(true)
    }
    finally { savingRef.current = false; setSaving(false) }
  }

  const openOutpost = async () => {
    if ((!persistent && !stageGuestMode) || savingRef.current || checkingReceiptRef.current || (!state && !error)) return
    savingRef.current = true
    setSaving(true)
    try {
      if (state) {
        if (!await ref.current?.saveNow()) throw new Error('Field not ready')
        await ref.current?.stopSaving()
      }
      setMounted(false)
      setOutpostOpen(true)
    } catch {
      setError('Could not save the landing site before opening outpost construction.')
    } finally { savingRef.current = false; setSaving(false) }
  }

  const closeOutpost = async () => {
    setOutpostOpen(false)
    setState(null)
    setMountKey(key => key + 1)
    setMounted(true)
  }

  const retryField = () => {
    setError('')
    setState(null)
    setMountKey(key => key + 1)
    setMounted(true)
  }

  const drill = () => {
    if (busy || savingRef.current) return
    if (!ref.current?.mine()) {
      setDrillStatus(full ? 'Cargo hold full. Store cargo in a cache or return to the ship.' : 'Cannot drill here. Move to another exposed tile and try again.')
    } else {
      setDrillStatus('Drilling…')
      window.setTimeout(syncField, 200)
    }
  }

  const buildCache = async () => {
    const field = ref.current
    if (!field || savingRef.current || checkingReceiptRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      let result = field.autoBuild('cache')
      let attempts = 0
      while ((result.status === 'moving' || result.status === 'not-ready') && attempts < 4) {
        if (result.status === 'moving') setDrillStatus(`Tile blocked — moving rover ${result.label}…`)
        await wait(460)
        attempts++
        result = field.autoBuild('cache')
      }
      if (result.status === 'placed') {
        setDrillStatus('Cargo cache placed (2 stone).')
        syncField()
        await wait(200)
        syncField()
      } else if (result.status === 'moving') {
        setDrillStatus('Still moving into position — press Build cache again when it stops.')
      } else if (result.status === 'blocked') {
        setDrillStatus(`Cache blocked: ${result.reason}`)
      } else {
        setDrillStatus('Stop driving, then build the cache.')
      }
    } finally { savingRef.current = false; setSaving(false) }
  }

  const storeCargo = async () => {
    const field = ref.current
    if (!field || savingRef.current || checkingReceiptRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      let result = field.autoDeposit()
      let attempts = 0
      while (result.status === 'moving' && attempts < 4) {
        setDrillStatus(`Moving the rover ${result.label} beside the cargo cache…`)
        await wait(460)
        attempts++
        result = field.autoDeposit()
      }
      if (result.status === 'not-ready' && attempts < 2) {
        await wait(240)
        result = field.autoDeposit()
      }
      if (result.status === 'stored') {
        setDrillStatus(`Stored ${result.moved} units in the cargo cache.`)
        const saved = await field.saveNow()
        if (!saved) { setError('Cargo is in the cache, but the field did not save. Retry save before leaving.'); return }
        setState(saved)
        syncField()
      } else if (result.status === 'moving') {
        setDrillStatus('Still moving beside the cache — press Store cargo again when it stops.')
      } else if (result.status === 'blocked') {
        setDrillStatus(result.reason)
      } else {
        setDrillStatus('Stop driving, then store cargo.')
      }
    } finally { savingRef.current = false; setSaving(false) }
  }

  const retrySave = async () => {
    const field = ref.current
    if (!field || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      const saved = await field.saveNow()
      if (!saved) throw new Error('Field not ready')
      setState(saved)
      syncField()
      setError('')
      setDrillStatus('Field saved.')
    } catch { setError('Could not save the field. Try again before leaving.') }
    finally { savingRef.current = false; setSaving(false) }
  }

  const goBack = () => {
    if (savingRef.current || checkingReceiptRef.current) return
    if (!mounted) {
      if (onPause) onPause()
      else { setError(''); setState(null); setMounted(true) }
      return
    }
    if (!state && persistent) { onPause?.(); return }
    if (!state && !error) return
    if (!state) {
      // The field never loaded; Back must leave or retry without calling save.
      if (onPause) { onPause(); return }
      setError('')
      setMountKey(key => key + 1)
      setMounted(true)
      return
    }
    void pause()
  }

  if (outpostOpen) {
    return <PlayerOutpostField
      target={target}
      siteId={solarFieldId(target.id, zone)}
      adapter={adapter}
      localOnly={stageGuestMode}
      requireDeliveredParts={requireDeliveredParts}
      partsDelivered={partsDelivered}
      onBack={() => void closeOutpost()}
    />
  }

  const actions: Array<HudAction | null> = []
  if (!mounted) {
    actions.push({ id: 'return-field', label: 'Return to field', testId: 'solar-return-field', disabled: busy, reason: busy ? 'Saving the field…' : undefined, onSelect: () => { setState(null); setMounted(true) } })
  } else if (error && !persistent && !state) {
    actions.push({ id: 'retry-field', label: 'Retry field', testId: 'solar-retry-field', onSelect: retryField })
  } else {
    const cacheAction: HudAction = hasCache
      ? { id: 'store-cargo', label: 'Store cargo', testId: 'solar-store-cargo', disabled: busy || used === 0, reason: busy ? 'Saving the field…' : used === 0 ? 'The rover hold is empty.' : undefined, onSelect: () => void storeCargo() }
      : { id: 'build-cache', label: 'Build cache · 2 stone', testId: 'solar-build-cache', disabled: busy || !state, reason: busy ? 'Saving the field…' : !state ? 'Preparing the landing site…' : stone < 2 ? 'Need 2 stone. Drill stone tiles to collect stone.' : undefined, onSelect: () => void buildCache() }
    const returnAction: HudAction | null = onComplete
      ? { id: 'return-ship', label: saving ? 'Returning…' : 'Return to ship', testId: 'solar-return-ship', disabled: busy || !state, reason: busy ? 'Saving the field…' : !state ? 'Preparing the landing site…' : undefined, onSelect: () => void returnWithCargo() }
      : null
    if (full) {
      actions.push(cacheAction, returnAction)
    } else {
      actions.push({
        id: 'drill', label: 'Drill', testId: 'solar-drill',
        disabled: busy || !state || full,
        reason: busy ? 'Saving the field…' : !state ? 'Preparing the landing site…' : undefined,
        onSelect: drill,
      })
      actions.push(returnAction)
      if (used >= capacity - 1 && capacity > 0) actions.push(cacheAction)
    }
    if (error) actions.unshift({ id: 'retry-save', label: 'Retry save', testId: 'solar-retry-save', disabled: busy, reason: busy ? 'Saving the field…' : undefined, onSelect: () => void retrySave() })
  }

  const stepList: HudStep[] = [
    { id: 'mine', label: 'Mine', value: `${used}/${capacity} U`, state: full ? 'hold' : used > 0 ? 'active' : 'active' },
    ...((persistent || stageGuestMode) ? [{ id: 'outpost', label: 'Outpost', value: hasHabitat ? 'built' : 'site', state: hasHabitat ? 'done' as const : 'active' as const }] : []),
    { id: 'return', label: 'Return', value: onComplete ? 'ship' : 'field', state: cargoUnits > 0 ? 'active' : 'wait' },
  ]

  const contextStatus = error
    ? error
    : checkingReceipt
      ? 'Checking for a previous return…'
      : saving
        ? 'Saving the field…'
        : !mounted
          ? 'Field saved. Return to field to continue.'
          : !state
            ? 'Preparing landing site…'
            : drillStatus
              ? drillStatus
              : full
                ? 'Cargo hold full. Store cargo in a cache or return to the ship.'
                : hasHabitat
                  ? 'Outpost built at this site. Return to the ship when ready.'
                  : 'Drill the tile ahead to reach ore. Move or tap the terrain to explore.'
  const summary = !mounted
    ? 'Field saved'
    : error
      ? 'Field needs attention'
      : checkingReceipt
        ? 'Checking return…'
        : saving
          ? 'Saving field…'
          : !state
            ? 'Preparing field'
            : full
              ? 'Hold full'
              : used > 0
                ? 'Mining · ore in hold'
                : 'Mining site'

  const mapPoints: FieldMapPoint[] = [
    ...(livePose ? [{ id: 'rover', x: livePose.x, y: livePose.y, kind: 'rover' as const }] : []),
    ...(landingPoint ? [{ id: 'destination', x: landingPoint.x, y: landingPoint.y, kind: 'destination' as const }] : []),
    ...liveStructures.flatMap(structure => {
      const kind = fieldMapKindForStructure(structure.type)
      return kind ? [{ id: structure.id, x: structure.x, y: structure.y, kind }] : []
    }),
  ]
  const anchor = faced ?? (livePose ? { x: livePose.x, y: livePose.y } : landingPoint)
  const targetLabel = target.name.split(' ').pop() ?? target.name
  const movementReason = !mounted
    ? 'Return to the field to drive.'
    : checkingReceipt
      ? 'Checking for a previous return…'
      : saving
        ? 'Saving the field…'
        : !state
          ? 'Preparing the landing site…'
          : undefined
  const movementDisabled = !!movementReason || !ref.current

  const helpContent = <div className={styles.menuCopy}>
    <p><strong>Mining the site</strong></p>
    <p>Move with the D-pad, arrow keys, W A S D, or tap the ground. Drill the tile ahead with Drill, E, or Space. Drill through the surface to reach ore.</p>
    <p>Collected ore stays in the rover hold. When the hold is full, build a cargo cache (2 stone) and store cargo there, or return to the ship.</p>
    <p>Return to ship loads the hold for the trip home. The field saves as you work; Back saves and returns to base.</p>
    {requireDeliveredParts && <p>Construction: the outpost kit is stored at this site. Open site construction to build the habitat.</p>}
    {partsDelivered && <p>The construction kit is delivered and ready at the outpost site.</p>}
  </div>
  const cargoMenu = <div className={styles.menuCopy}>
    <p>{used}/{capacity} units in the rover hold · {edits} terrain edits.</p>
    {resourceItems.length > 0
      ? <ul className={styles.cargoList}>{resourceItems.map(item => <li key={item.id}><span>{item.label}</span><b>{item.amount}</b></li>)}</ul>
      : <p>Hold empty</p>}
  </div>

  return <div className={styles.screen} data-testid="solar-mining-preview">
    <RoverHud
      label={`${target.name} ${zone} mining site`}
      title={`Mining · ${targetLabel}`}
      lamp={error ? 'warn' : busy ? 'active' : mounted ? 'on' : 'off'}
      steps={stepList}
      stepsTestId="solar-steps"
      status={summary}
      statusTestId="solar-status"
      save={{ state: saveState.status, testId: 'solar-save' }}
      notice={persistent && error
        ? <SolarFieldConflictRecovery
            site={solarFieldId(target.id, zone)}
            onBeforeResolve={async () => { await ref.current?.stopSaving?.(); setMounted(false) }}
            onResolved={() => { setError(''); setState(null); setMountKey(key => key + 1); setMounted(true) }}
          />
        : undefined}
      menu={{
        backLabel: saving ? 'Saving…' : 'Back',
        onBack: goBack,
        backDisabled: busy || (mounted && !state && !persistent && !error),
        backTestId: 'solar-back',
        help: helpContent,
        cargo: cargoMenu,
        onToggleView: mounted && state && !busy ? () => ref.current?.toggleView?.() : undefined,
        viewDisabledReason: 'View switching is not available while the field is busy.',
        extra: [
          ...((persistent || stageGuestMode) && !hasHabitat
            ? [{ id: 'outpost', label: 'Open site construction', onSelect: () => void openOutpost(), disabled: busy || (!state && !error), reason: busy ? 'Saving the field…' : !state && !error ? 'Preparing the landing site…' : undefined, testId: 'solar-open-outpost' }]
            : []),
          ...(onComplete
            ? [{ id: 'return-ship-menu', label: saving ? 'Saving…' : 'Return to ship', onSelect: () => void returnWithCargo(), disabled: busy || !state, reason: busy ? 'Saving the field…' : !state ? 'Preparing the landing site…' : undefined, testId: 'solar-return-ship-menu' }]
            : []),
        ],
      }}
      minimap={<FieldMinimap title="Site map" points={mapPoints} emptyLabel="Waiting for site" />}
      movement={{
        onMove: movementDisabled ? undefined : dir => {
          setMoveNote('')
          if (ref.current?.move && !ref.current.move(dir)) setMoveNote(note => note || blockedMoveMessage('busy'))
        },
        disabled: movementDisabled,
        reason: movementReason,
        note: moveNote || undefined,
      }}
      resources={{ label: 'Rover hold', items: resourceItems, used, capacity, emptyLabel: 'Empty', testId: 'solar-cargo' }}
      context={{
        anchor,
        project: (x, y) => ref.current?.tileScreenPosition?.(x, y) ?? null,
        actions,
        status: contextStatus,
        statusTestId: 'solar-context-status',
        markerTone: full || error ? 'warn' : 'target',
        ariaLabel: 'Mining actions',
      }}
    >
      {mounted && <div className={styles.field} inert={busy ? true : undefined}>
        <TakeOnMount
          key={mountKey}
          ref={ref}
          adapter={adapter}
          missionId={solarFieldId(target.id, zone)}
          bodyId={takeonBodyForTarget(target)}
          target={target}
          zone={zone}
          rover={rover}
          startView="iso"
          requireSolarTerrain
          allowSolarFieldCreation
          solarMining
          onReady={ready}
          onSaveState={handleSaveState}
          onEvent={event => {
            if (event.type === 'mined') {
              receive()
              const mineral = event.payload.resource && mineralFromSolarResource(event.payload.resource)
              setDrillStatus(mineral ? `Collected ${event.payload.amount} ${mineral}.` : 'Surface cleared. Drill again to reach ore, or explore another spot.')
            }
          }}
          onError={err => setError(err.message)}
          className={styles.fieldMount}
        />
      </div>}
    </RoverHud>
  </div>
}
