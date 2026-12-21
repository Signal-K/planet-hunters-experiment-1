'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { defaultSpec, LocalSync, type MissionState } from '@takeon/engine'
import type { Target } from '@/lib/data'
import type { MissionZone } from '@/lib/data/mission-zone'
import TakeOnMount, { type TakeOnMountHandle } from '@/components/takeon/TakeOnMount'
import { takeonBodyForTarget } from '@/lib/takeon/bodies'
import { mineralFromSolarResource } from '@/lib/takeon/solarMining'
import { SolarFieldSync, solarFieldId } from '@/lib/takeon/SolarFieldSync'
import SolarFieldConflictRecovery from '@/components/game/SolarFieldConflictRecovery'
import { GuestSolarFieldSync } from '@/lib/takeon/GuestSolarFieldSync'
import PlayerOutpostField from './PlayerOutpostField'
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
  const [mounted, setMounted] = useState(true)
  const [outpostOpen, setOutpostOpen] = useState(false)
  const [error, setError] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [drillStatus, setDrillStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [checkingReceipt, setCheckingReceipt] = useState(false)
  const completeRef = useRef(onComplete)
  completeRef.current = onComplete
  const [mountKey, setMountKey] = useState(0)
  const ready = useCallback((next: MissionState) => { setState(next) }, [])
  const receive = useCallback(() => { const next = ref.current?.currentState(); if (next) setState(next) }, [])
  const fieldReady = state !== null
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
  const cargo = Object.entries(state?.rover.cargo ?? {}).flatMap(([resource, amount]) => {
    const mineral = mineralFromSolarResource(resource)
    return mineral && amount ? [`${mineral} ${amount}`] : []
  })
  const edits = Object.keys(state?.edits ?? {}).length
  const hasHabitat = !!state?.structures.some(structure => structure.type === 'habitat')
  const pause = async () => {
    if (busy) return
    setSaving(true)
    setError('')
    try {
      const saved = await ref.current?.saveNow()
      if (!saved) throw new Error('Field not ready')
      setState(saved)
      if (persistent) onPause?.()
      else setMounted(false)
    } catch { setError('Could not save the field. Try again before leaving.') }
    finally { setSaving(false) }
  }
  const returnWithCargo = async () => {
    if (busy || !onComplete) return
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
      setMounted(false)
      setState(null)
      setMountKey(key => key + 1)
      setMounted(true)
      setError(reason instanceof Error ? `Could not return cargo: ${reason.message}. Reconnect and try again.` : 'Could not return cargo. Reconnect and try again.')
    }
    finally { setSaving(false) }
  }
  const openOutpost = async () => {
    if ((!persistent && !stageGuestMode) || busy || (!state && !error)) return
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
    } finally { setSaving(false) }
  }
  const closeOutpost = async () => {
    setOutpostOpen(false)
    setState(null)
    setMountKey(key => key + 1)
    setMounted(true)
  }
  if (outpostOpen) return <PlayerOutpostField target={target} siteId={solarFieldId(target.id, zone)} adapter={adapter} localOnly={stageGuestMode} requireDeliveredParts={requireDeliveredParts} partsDelivered={partsDelivered} onBack={() => void closeOutpost()} />
  return <div className={styles.screen} data-testid="solar-mining-preview">
    {mounted && <div className={styles.field} inert={busy}><TakeOnMount key={mountKey} ref={ref} adapter={adapter} missionId={solarFieldId(target.id, zone)} bodyId={takeonBodyForTarget(target)}
      target={target} zone={zone} rover={rover} startView="iso" requireSolarTerrain allowSolarFieldCreation solarMining
      onReady={ready} onEvent={event => {
        if (event.type === 'mined') {
          receive()
          const mineral = event.payload.resource && mineralFromSolarResource(event.payload.resource)
          setDrillStatus(mineral ? `Collected ${event.payload.amount} ${mineral}.` : 'Surface cleared. Drill again to reach ore, or explore another spot.')
        }
      }} onError={err => setError(err.message)} className={styles.field} /></div>}
    <button type="button" className={`ln-btn ln-btn--secondary ${styles.menuButton}`} aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}>MENU</button>
    {menuOpen && <div className={styles.menu}>
      <strong>{target.name} · {zone}</strong>
      <p>{cargo.length ? cargo.join(' · ') : 'Hold empty'} · {edits} terrain edits</p>
      <p>Move with arrows or tap the terrain. Drill through the surface to reach ore.</p>
      <p>Collected ore stays in the rover hold. RETURN TO SHIP loads mined ore into the ship for the trip home.</p>
      {error && <p role="alert">{error}</p>}
      {persistent && error && <SolarFieldConflictRecovery site={solarFieldId(target.id, zone)}
      onBeforeResolve={async () => { await ref.current?.stopSaving(); setMounted(false) }}
      onResolved={() => { setError(''); setState(null); setMountKey(key => key + 1); setMounted(true) }} />}
      {onComplete && <button type="button" className="ln-btn ln-btn--primary ln-btn--block" disabled={busy || !state} onClick={() => void returnWithCargo()}>RETURN TO SHIP</button>}
      <button type="button" className="ln-btn ln-btn--secondary ln-btn--block" disabled={saving || (checkingReceipt && !!state) || (!state && !persistent)} onClick={() => { if (!state && persistent) onPause?.(); else void pause() }}>
        {checkingReceipt && state ? 'CHECKING RETURN…' : saving ? 'SAVING…' : persistent ? state ? 'SAVE & RETURN TO BASE' : 'RETURN TO BASE' : 'SAVE & LEAVE'}
      </button>
      <button type="button" className="ln-btn ln-btn--ghost ln-btn--block" onClick={() => setMenuOpen(false)}>CONTINUE MINING</button>
    </div>}
    {!state && !error && !menuOpen && <p className={styles.status} role="status">Preparing landing site…</p>}
    {error && !menuOpen && <p className={styles.error} role="alert">{error}</p>}

    {!menuOpen && <div className={styles.controls}>
      {mounted ? <>
        <div className={styles.dpad} aria-label="Move rover" inert={busy}>
          <button type="button" className="ln-btn ln-btn--secondary ln-btn--icon" aria-label="Move up" onClick={() => ref.current?.move(3)}>↑</button>
          <button type="button" className="ln-btn ln-btn--secondary ln-btn--icon" aria-label="Move left" onClick={() => ref.current?.move(2)}>←</button>
          <button type="button" className="ln-btn ln-btn--secondary ln-btn--icon" aria-label="Move right" onClick={() => ref.current?.move(0)}>→</button>
          <button type="button" className="ln-btn ln-btn--secondary ln-btn--icon" aria-label="Move down" onClick={() => ref.current?.move(1)}>↓</button>
        </div>
        <button type="button" className="ln-btn ln-btn--primary" disabled={busy || !state} onClick={() => {
          if (!ref.current?.mine()) setDrillStatus('Cannot drill here. Move the rover and try another spot.')
        }}>DRILL</button>
      {(persistent || stageGuestMode) && !hasHabitat && <button type="button" className="ln-btn ln-btn--secondary" disabled={busy || (!state && !error)} onClick={() => void openOutpost()}>Open site construction</button>}

      </> : <button type="button" className="ln-btn ln-btn--primary" onClick={() => { setState(null); setMounted(true) }}>RETURN TO FIELD</button>}
    </div>}
    {drillStatus && !menuOpen && <p className={styles.status} role="status">{drillStatus}</p>}

  </div>
}
