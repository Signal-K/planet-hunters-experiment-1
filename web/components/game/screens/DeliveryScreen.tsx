'use client'

import ScreenFrame from '@/components/layout/frame/ScreenFrame'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useHelp } from '@/components/ui/useHelp'
import { defaultSpec, type ResourceKey, type StructureType } from '@takeon/engine'
import type { MineralMeta, Mission, Target } from '@/lib/data'
import type { RocketTravelSceneParameters } from '@/lib/game-scenes'
import { deliveryUnloadProgress } from '@/lib/systems/DeliverySystem'
import { manifestMatchesPlan, planCargoManifest } from '@/lib/mission-planner'
import { LANDNAM_TO_TAKEON_MINERAL } from '@/lib/takeon/minerals'
import { SolarFieldSync } from '@/lib/takeon/SolarFieldSync'
import { GuestSolarFieldSync } from '@/lib/takeon/GuestSolarFieldSync'
import PlayerOutpostField from './PlayerOutpostField'
import { formatCurrency, formatCountdown } from '@/lib/format'
import { SceneMeter, SceneMeterHead, SceneNote, ScenePrimary, SceneRow, SceneRows, SceneVignette } from '@/components/game/hud/SceneChrome'
import PostLandingHud, { HudActions, HudHeader, HudPanel, HudSteps, type HudStep } from '@/components/game/hud/PostLandingHud'
import FieldMinimap, { fieldMapKindForStructure, type FieldMapPoint } from '@/components/game/hud/FieldMinimap'
import TakeOnMount, { type TakeOnMountHandle } from '@/components/takeon/TakeOnMount'
import { takeonBodyForTarget } from '@/lib/takeon/bodies'
import { captureGameEvent } from '@/lib/posthog'
import styles from './DeliveryScreen.module.css'

interface DeliveryScreenProps {
  scene: RocketTravelSceneParameters
  target: Target
  mission: Mission
  cargo: Record<string, number>
  minerals: Record<string, MineralMeta>
  startedAt?: number
  onBack: () => void
  onComplete: () => void
  clientName?: string
  /** Render an interactive Takeon dropoff scene instead of the animated
   * timer — used for the M3 tutorial delivery leg only. */
  useTakeonDropoff?: boolean
  solarSiteId?: string
  stageGuestMode?: boolean
  runId?: string
  solarPartsComplete?: boolean
  ownerId?: string
  storedCargo?: Record<string, number>
  onPartsStored: (id: string, cargo: Record<string, number>) => void
  rocketImageSrc?: string
}

export default function DeliveryScreen({
  scene,
  target,
  mission,
  cargo,
  minerals,
  startedAt,
  onBack,
  onComplete,
  clientName,
  useTakeonDropoff,
  solarSiteId,
  stageGuestMode = false,
  runId,
  solarPartsComplete = false,
  ownerId, storedCargo, onPartsStored,
  rocketImageSrc,
}: DeliveryScreenProps) {
  const help = useHelp('delivery')
  const [now, setNow] = useState(0)
  const completedRef = useRef(false)
  const progress = deliveryUnloadProgress(startedAt, now)
  const progressPct = Math.round(progress * 100)
  const remainingMs = Math.max(0, 8000 - Math.max(0, now - (startedAt ?? now)))
  // SSL-482: show only the minerals the contract ordered; leftover mining
  // cargo is not part of this delivery.
  const orderedMinerals = mission.requires?.minerals ? Object.keys(mission.requires.minerals) : []
  const cargoEntries = Object.entries(cargo).filter(
    ([id, amount]) => amount > 0 && (orderedMinerals.length === 0 || orderedMinerals.includes(id)),
  )
  const cargoUnits = cargoEntries.reduce((total, [, amount]) => total + amount, 0)
  const transportFee = mission.payout.francs - Math.round(mission.payout.francs * 0.5)
  const ownDelivery = mission.customPlan?.work === 'deliver'

  useEffect(() => {
    setNow(Date.now())
  }, [])

  const rover = useMemo(() => defaultSpec(), [])
  const solarFieldAdapter = useMemo(() => stageGuestMode && solarSiteId ? new GuestSolarFieldSync() : new SolarFieldSync(), [stageGuestMode, solarSiteId])
  const takeonRef = useRef<TakeOnMountHandle>(null)
  const [takeonReady, setTakeonReady] = useState(!useTakeonDropoff)
  const takeonStarted = useRef(false)
  const [takeonError, setTakeonError] = useState(false)
  const [takeonAttempt, setTakeonAttempt] = useState(0)
  const [dumpError, setDumpError] = useState<string | null>(null)
  const [outpostOpen, setOutpostOpen] = useState(false)
  const [liveRover, setLiveRover] = useState<{ x: number; y: number } | null>(null)
  const [liveStructures, setLiveStructures] = useState<Array<{ id: string; type: StructureType; x: number; y: number }>>([])
  const seedCargo = useMemo(() => {
    const seeded: Partial<Record<ResourceKey, number>> = {}
    for (const [id, amount] of Object.entries(cargo)) {
      if (!amount) continue
      const resource = LANDNAM_TO_TAKEON_MINERAL[id]
      if (!resource) {
        // Silently dropping an unmapped mineral empties the rover's seeded
        // cargo instead of just under-counting it — if it's the player's
        // only cargo, DUMP CARGO can never bank anything and the mission
        // soft-locks (KES-231). Warn loudly so a future missing mapping is
        // caught in dev rather than reported as a stuck tutorial step.
        if (process.env.NODE_ENV !== 'production') {
          console.warn(`[DeliveryScreen] No Takeon resource mapping for mineral "${id}" — dropped ${amount}U from the seeded rover cargo.`)
        }
        continue
      }
      seeded[resource] = (seeded[resource] ?? 0) + amount
    }
    return seeded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(cargo)])
  const [dumped, setDumped] = useState(false)
  const [roverReturned, setRoverReturned] = useState(false)

  // Stable identity is load-bearing, not just perf: TakeOnMount's mount
  // effect depends on `onReady`, and this fires that exact callback. An
  // inline arrow here would get a fresh identity every render, so calling
  // it (setTakeonReady) would itself re-trigger the effect it lives in —
  // tearing down and remounting the whole Takeon scene in a tight loop.
  const handleTakeonReady = useCallback(() => { takeonStarted.current = true; setTakeonError(false); setTakeonReady(true) }, [])
  const handleTakeonError = useCallback(() => { if (!takeonStarted.current) setTakeonError(true) }, [])

  // The shared minimap reads rover and structure positions from the live field.
  // Optional calls keep test and timer mounts without a full field handle safe.
  useEffect(() => {
    if (!useTakeonDropoff || !takeonReady || outpostOpen) return
    const syncMap = () => {
      const pose = takeonRef.current?.rover?.()
      setLiveRover(pose ? { x: pose.x, y: pose.y } : null)
      const structures = takeonRef.current?.structures?.() ?? []
      setLiveStructures(structures.map(({ id, type, x, y }) => ({ id, type, x, y })))
    }
    syncMap()
    const id = window.setInterval(syncMap, 900)
    return () => window.clearInterval(id)
  }, [useTakeonDropoff, takeonReady, outpostOpen])

  const [checkedReceipt, setCheckedReceipt] = useState(!solarSiteId)
  const [receiptAttempt, setReceiptAttempt] = useState(0)
  const inFlight = useRef(false)
  const plan = mission.customPlan
  const confirmReceipt = useCallback((id: string, manifest: Record<string, number>) => {
    if (plan?.work !== 'deliver' || !manifestMatchesPlan(plan, manifest)) throw new Error('Delivery receipt does not match the flight manifest')
    onPartsStored(id, manifest)
    setDumped(true)
  }, [plan, onPartsStored])

  useEffect(() => {
    if (!solarSiteId) return
    let active = true
    async function reconcile() {
      if (!runId || !solarSiteId || !plan) throw new Error('Delivery run is not saved yet. Pause and retry.')
      let manifest
      if (solarFieldAdapter instanceof GuestSolarFieldSync) {
        manifest = await solarFieldAdapter.recoverParts(solarSiteId, runId, planCargoManifest(plan))
        if (!manifest && storedCargo) throw new Error('The stored delivery has no matching site receipt.')
      } else {
        manifest = storedCargo ?? await solarFieldAdapter.partsReceipt(solarSiteId, runId, ownerId ?? '', true)
      }
      if (!active) return
      if (manifest) { confirmReceipt(runId, manifest); setDumpError(null) }
      setCheckedReceipt(true)
    }
    void reconcile().catch(error => {
      if (active) { setCheckedReceipt(false); setDumpError(error instanceof Error ? error.message : 'Could not check delivery receipt') }
    })
    return () => { active = false }
  }, [solarSiteId, runId, ownerId, plan, storedCargo, solarFieldAdapter, confirmReceipt, receiptAttempt])

  const handleDump = useCallback(() => {
    if (!takeonReady || !checkedReceipt || dumped || inFlight.current) return
    if (solarSiteId) {
      inFlight.current = true
      void (async () => {
        try {
          const saved = await takeonRef.current?.saveNow()
          if (!saved) throw new Error('The saved landing site is not ready')
          await takeonRef.current?.stopSaving()
          if (!runId) throw new Error('Delivery run is not saved yet. Pause and retry.')
          if (solarFieldAdapter instanceof GuestSolarFieldSync) {
            await solarFieldAdapter.receiveParts(solarSiteId, runId, cargo)
            confirmReceipt(runId, cargo)
          } else {
            await solarFieldAdapter.flushSite()
            const receipt = await solarFieldAdapter.partsReceipt(solarSiteId, runId, ownerId ?? '', false)
            if (!receipt) throw new Error('Missing delivery receipt')
            confirmReceipt(runId, receipt)
          }
          setDumpError(null)
        } catch (error) {
          setDumpError(error instanceof Error ? error.message : 'Could not save construction parts at this site. Retry.')
          setTakeonReady(false)
          setCheckedReceipt(false)
          setReceiptAttempt(attempt => attempt + 1)
          setTakeonAttempt(attempt => attempt + 1)
        } finally { inFlight.current = false }
      })()
      return
    }
    const moved = takeonRef.current?.deposit() ?? 0
    // eslint-disable-next-line no-console
    console.log('[DeliveryScreen] DUMP CARGO clicked, units moved:', moved)
    if (moved > 0) {
      captureGameEvent('delivery_cargo_dumped', { units_moved: moved })
      setDumpError(null)
      setDumped(true)
    } else {
      captureGameEvent('delivery_cargo_dump_failed', { cargo_units: cargoUnits })
      setDumpError(cargoUnits > 0 ? 'PARK BESIDE THE DEPOT CACHE' : 'NO CARGO IN ROVER HOLD')
    }
  }, [cargo, cargoUnits, checkedReceipt, confirmReceipt, dumped, ownerId, runId, solarFieldAdapter, solarSiteId, takeonReady])

  // The interactive Takeon dropoff (useTakeonDropoff) doesn't use `now` at
  // all — `progress`/`remainingMs` are dead in that branch — but this timer
  // ran unconditionally, forcing a full DeliveryScreen re-render every
  // 100ms on top of Takeon's own independent render loop. That's pure
  // main-thread overhead layered onto an already jank-prone canvas scene
  // (KES-231: reported stutter on the M3 cargo-transfer step).
  useEffect(() => {
    if (useTakeonDropoff) return
    const tick = () => setNow(Date.now())
    const id = window.setInterval(tick, 100)
    const onVisible = () => { if (!document.hidden) tick() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [useTakeonDropoff])

  // The interactive tutorial dropoff does not use the elapsed unload timer.
  // Keep this effect independent of `progress`: the clock refreshes every
  // 100ms, and coupling it to the completion timeout continually cancelled the
  // 350ms hand-off to Earth transit after a successful cargo dump.
  useEffect(() => {
    if (!useTakeonDropoff || !roverReturned || completedRef.current) return
    completedRef.current = true
    const id = window.setTimeout(onComplete, 350)
    return () => window.clearTimeout(id)
  }, [useTakeonDropoff, roverReturned, onComplete])

  useEffect(() => {
    if (useTakeonDropoff || progress < 1 || completedRef.current) return
    completedRef.current = true
    const id = window.setTimeout(onComplete, 350)
    return () => window.clearTimeout(id)
  }, [useTakeonDropoff, progress, onComplete])

  const manifest = (
    <SceneRows testId="delivery-cargo-hold">
      {cargoEntries.map(([id, amount]) => {
        const mineral = minerals[id]
        return <SceneRow key={id} swatch={mineral?.color ?? '#7a879a'} label={mineral?.name ?? id} value={`${amount} U`} />
      })}
    </SceneRows>
  )
  const fee = (
    <div data-testid="delivery-service-fee">
      <SceneRow label="TRANSPORT SERVICE FEE" sub="Settles at Earth debrief" value={formatCurrency(transportFee)} />
    </div>
  )

  const mapPoints: FieldMapPoint[] = [
    ...(liveRover ? [{ id: 'rover', x: liveRover.x, y: liveRover.y, kind: 'rover' as const }] : []),
    ...liveStructures.flatMap(item => {
      const kind = fieldMapKindForStructure(item.type)
      return kind ? [{ id: item.id, x: item.x, y: item.y, kind }] : []
    }),
  ]
  const targetLabel = target.name.split(' ').pop() ?? target.name
  const deliverySteps: HudStep[] = [
    { id: 'transfer', label: 'Transfer', value: dumped ? 'Stored' : 'Unload', state: dumped ? 'done' : 'active' },
    { id: 'outpost', label: 'Outpost', value: roverReturned ? 'Rover safe' : dumped ? 'Rover return' : 'Next', state: roverReturned ? 'done' : dumped ? 'active' : 'wait' },
  ]
  const timedSteps: HudStep[] = [
    { id: 'transfer', label: 'Transfer', value: progress >= 1 ? 'Secured' : 'Unload', state: progress >= 1 ? 'done' : 'active' },
    { id: 'outpost', label: 'Outpost', value: progress >= 1 ? 'Next' : 'Wait', state: progress >= 1 ? 'active' : 'wait' },
  ]

  if (useTakeonDropoff) {
    if (solarSiteId && outpostOpen) return <PlayerOutpostField target={target} siteId={solarSiteId} adapter={solarFieldAdapter} localOnly={stageGuestMode} requireDeliveredParts partsDelivered={solarPartsComplete} onBack={() => setOutpostOpen(false)} />
    return (
      <div className={`game-screen ln-scene-delivery ${styles.screen}`} data-testid="delivery-screen">
        <ScreenFrame surface="rocket-travel" scene={scene} chrome="floating" overlay={help.layer}>
          <PostLandingHud
            topLeft={<HudHeader back="Back" onBack={onBack} title={`Cargo · ${targetLabel}`} lamp={roverReturned ? 'done' : dumped ? 'active' : 'on'} help={help.button}>
              <HudSteps steps={deliverySteps} />
            </HudHeader>}
            minimap={<FieldMinimap title="Site map" points={mapPoints} emptyLabel="Waiting for rover" />}
            bottomLeft={<HudPanel label="Cargo status">
              <div className={styles.cardHead}>
                {rocketImageSrc && <img className={styles.landedShip} src={rocketImageSrc} alt="" />}
                <SceneMeterHead kicker={roverReturned ? 'ROVER REDOCKED' : dumped ? solarSiteId ? 'PARTS STORED AT SITE' : 'MINERALS UNLOADED' : 'DRIVE TO THE BUILDING SITE'} value={roverReturned ? 'LAUNCH READY' : dumped ? 'UNLOADED' : 'MANUAL'} />
              </div>
              {dumped && solarSiteId ? <SceneNote>Ship hold empty.</SceneNote> : manifest}
              {!ownDelivery && fee}
              {dumpError && <SceneNote>{dumpError}</SceneNote>}
              {takeonError && <SceneNote>Surface unavailable. Cargo remains on the mission.</SceneNote>}
              {dumped && !roverReturned && <SceneNote>{solarSiteId && solarPartsComplete ? 'Parts stored at site.' : 'Cargo unloaded.'}</SceneNote>}
              {roverReturned && <SceneNote>Rover secured.</SceneNote>}
              <HudActions>
                {!checkedReceipt ? (
                  <ScenePrimary disabled={!dumpError} onClick={() => setReceiptAttempt(n => n + 1)}>{dumpError ? 'Retry delivery check' : 'Checking delivery receipt'}</ScenePrimary>
                ) : !dumped ? (
                  <ScenePrimary testId="delivery-dump-cargo" disabled={!takeonReady && !takeonError} onClick={takeonError ? () => { setTakeonError(false); setTakeonAttempt(attempt => attempt + 1) } : handleDump}>
                    {takeonError ? 'Retry surface' : takeonReady ? 'Dump cargo at building site' : 'Preparing rover'}
                  </ScenePrimary>
                ) : solarSiteId && solarPartsComplete && !roverReturned ? (
                  <>
                    <ScenePrimary testId="delivery-open-outpost" onClick={() => setOutpostOpen(true)}>Open site construction</ScenePrimary>
                    <button type="button" className="ln-btn ln-btn--secondary" data-testid="delivery-return-rover" disabled={roverReturned} onClick={() => setRoverReturned(true)}>Return rover to ship</button>
                  </>
                ) : (
                  <ScenePrimary testId="delivery-return-rover" disabled={roverReturned} onClick={() => setRoverReturned(true)}>
                    {roverReturned ? 'Rover redocked · launch ready' : 'Return rover to ship'}
                  </ScenePrimary>
                )}
              </HudActions>
            </HudPanel>}
          >
            <div className={styles.stage}>
              {checkedReceipt && <TakeOnMount
                readOnly={!!solarSiteId && dumped}
                key={takeonAttempt}
                ref={takeonRef}
                missionId={solarSiteId ?? `tutorial-delivery-${mission.id}`}
                bodyId={takeonBodyForTarget(target)}
                target={target}
                adapter={solarSiteId ? solarFieldAdapter : undefined}
                zone={solarSiteId ? mission.customPlan?.zone : mission.targetId === target.id ? mission.customPlan?.zone : undefined}
                requireSolarTerrain={!!solarSiteId || (mission.targetId === target.id && mission.customPlan?.zone !== undefined)}
                allowSolarFieldCreation={!!solarSiteId}
                solarMining={!!solarSiteId}
                rover={rover}
                roverName="Mule Field Rover"
                seedCargo={solarSiteId ? undefined : seedCargo}
                seedCache={!solarSiteId}
                startView="iso"
                onReady={handleTakeonReady}
                onError={handleTakeonError}
                className={styles.takeonMount}
              />}
              {!dumped && <div className={`${styles.siteLock} lock-on`} data-testid="delivery-site-lock" aria-hidden="true" />}
            </div>
            <SceneVignette />
          </PostLandingHud>
        </ScreenFrame>
      </div>
    )
  }

  return (
    <div className={`game-screen ln-scene-delivery ${styles.screen}`} data-testid="delivery-screen">
      <ScreenFrame surface="rocket-travel" scene={scene} chrome="floating" overlay={help.layer}>
        <PostLandingHud
          topLeft={<HudHeader back="Back" onBack={onBack} title={`Cargo · ${targetLabel}`} lamp={progress >= 1 ? 'done' : 'on'} help={help.button}>
            <HudSteps steps={timedSteps} />
          </HudHeader>}
          minimap={<FieldMinimap title="Site map" points={[]} emptyLabel="Transfer view" />}
          bottomLeft={<HudPanel label="Cargo status">
            <SceneMeter kicker={progress >= 1 ? 'TRANSFER VERIFIED' : 'UNLOAD IN PROGRESS'} value={progress >= 1 ? 'SECURED' : formatCountdown(remainingMs)} pct={progressPct} caption="SHIP HOLD → CONTRACT DEPOT" captionValue={`${progressPct}%`} testId="delivery-progress" />
            {manifest}
            <SceneRows><SceneRow label="HOLD REMAINING" value={`${Math.max(0, Math.round(cargoUnits * (1 - progress)))} U`} /></SceneRows>
            {fee}
          </HudPanel>}
        >
          <div className={styles.stage}>
            <TakeOnMount
              missionId={`delivery-view-${mission.id}-${target.id}`}
              bodyId={takeonBodyForTarget(target)}
              target={target}
              zone={mission.targetId === target.id ? mission.customPlan?.zone : undefined}
              startView="iso"
              readOnly
              className={styles.takeonMount}
            />
          </div>
          <SceneVignette />
        </PostLandingHud>
      </ScreenFrame>
    </div>
  )
}
