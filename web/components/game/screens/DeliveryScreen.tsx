'use client'

import ScreenFrame from '@/components/layout/frame/ScreenFrame'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { defaultSpec, type ResourceKey, type StructureType } from '@takeon/engine'
import type { MineralMeta, Mission, Target } from '@/lib/data'
import type { FirstOutpostPlacement } from '@/lib/progression/playerOutpost'
import type { RocketTravelSceneParameters } from '@/lib/game-scenes'
import { deliveryUnloadProgress } from '@/lib/systems/DeliverySystem'
import { manifestMatchesPlan, planCargoManifest } from '@/lib/mission-planner'
import { LANDNAM_TO_TAKEON_MINERAL } from '@/lib/takeon/minerals'
import { SolarFieldSync } from '@/lib/takeon/SolarFieldSync'
import { GuestSolarFieldSync } from '@/lib/takeon/GuestSolarFieldSync'
import { cargoUnits as countCargoUnits, holdRoom } from '@/lib/takeon/deliveryHold'
import PlayerOutpostField from './PlayerOutpostField'
import { formatCurrency, formatCountdown } from '@/lib/format'
import { SceneVignette } from '@/components/game/hud/SceneChrome'
import RoverHud, { type HudAction, type HudStep } from '@/components/game/hud/RoverHud'
import FieldMinimap, { fieldMapKindForStructure, type FieldMapPoint } from '@/components/game/hud/FieldMinimap'
import TakeOnMount, { type TakeOnMountHandle, type TakeOnRoverPose, type TakeOnSaveState } from '@/components/takeon/TakeOnMount'
import { takeonBodyForTarget } from '@/lib/takeon/bodies'
import { blockedMoveMessage, holdResourceItems } from '@/lib/rover/roverHud'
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
  /** Exact landing site has already passed the persisted habitat/account gate. */
  siteHabitatVerified?: boolean
  onConfirmPersistedHabitat?: (outpost: FirstOutpostPlacement) => Promise<boolean>
  ownerId?: string
  storedCargo?: Record<string, number>
  onPartsStored: (id: string, cargo: Record<string, number>) => void
  rocketImageSrc?: string
}

const wait = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))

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
  siteHabitatVerified = false,
  onConfirmPersistedHabitat,
  ownerId, storedCargo, onPartsStored,
  rocketImageSrc,
}: DeliveryScreenProps) {
  const [now, setNow] = useState(0)
  const completedRef = useRef(false)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete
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
  const additions = useMemo(() => {
    const mapped: Record<string, number> = {}
    for (const [id, amount] of Object.entries(cargo)) {
      if (!amount) continue
      const resource = LANDNAM_TO_TAKEON_MINERAL[id]
      if (!resource) continue
      mapped[resource] = (mapped[resource] ?? 0) + amount
    }
    return mapped
  }, [cargo])

  useEffect(() => {
    setNow(Date.now())
  }, [])

  const rover = useMemo(() => defaultSpec(), [])
  const solarFieldAdapter = useMemo(() => stageGuestMode && solarSiteId ? new GuestSolarFieldSync() : new SolarFieldSync(), [stageGuestMode, solarSiteId])
  const takeonRef = useRef<TakeOnMountHandle>(null)
  const [takeonReady, setTakeonReady] = useState(!useTakeonDropoff)
  const [takeonError, setTakeonError] = useState(false)
  const [takeonAttempt, setTakeonAttempt] = useState(0)
  const [dumpError, setDumpError] = useState<string | null>(null)
  const [recoveryHint, setRecoveryHint] = useState<string | null>(null)
  const [unloading, setUnloading] = useState(false)
  const [saveState, setSaveState] = useState<TakeOnSaveState | { status: 'idle' }>({ status: 'idle' })
  const [outpostOpen, setOutpostOpen] = useState(false)
  const [habitatBuilt, setHabitatBuilt] = useState(false)
  const [livePose, setLivePose] = useState<TakeOnRoverPose | null>(null)
  const [liveStructures, setLiveStructures] = useState<Array<{ id: string; type: StructureType; x: number; y: number }>>([])
  const [landingPoint, setLandingPoint] = useState<{ x: number; y: number } | null>(null)
  const [moveNote, setMoveNote] = useState('')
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
  const handleHabitatVerified = useCallback(() => {
    // The construction field has saved, verified the account gate, and drained
    // pending writes; do not remount it in read-only mode just to leave.
    setHabitatBuilt(true)
    setOutpostOpen(false)
  }, [])
  const closeOutpost = useCallback(() => setOutpostOpen(false), [])

  // Stable identity is load-bearing, not just perf: TakeOnMount's mount
  // effect depends on `onReady`, and this fires that exact callback. An
  // inline arrow here would get a fresh identity every render, so calling
  // it (setTakeonReady) would itself re-trigger the effect it lives in —
  // tearing down and remounting the whole Takeon scene in a tight loop.
  const handleTakeonReady = useCallback(() => { setTakeonError(false); setTakeonReady(true) }, [])
  const handleTakeonError = useCallback(() => { setTakeonError(true); setTakeonReady(false) }, [])
  const handleSaveState = useCallback((next: TakeOnSaveState) => setSaveState(next), [])

  // The shared HUD reads rover, structures and destination from the live field.
  // Optional calls keep test and timer mounts without a full field handle safe.
  useEffect(() => {
    if (!useTakeonDropoff || !takeonReady || outpostOpen) return
    const syncMap = () => {
      setLivePose(takeonRef.current?.rover?.() ?? null)
      setLandingPoint(takeonRef.current?.landingSite?.() ?? null)
      const structures = takeonRef.current?.structures?.() ?? []
      setLiveStructures(structures.map(({ id, type, x, y }) => ({ id, type, x, y })))
    }
    syncMap()
    const off = takeonRef.current?.onBlocked?.(reason => setMoveNote(blockedMoveMessage(reason)))
    const id = window.setInterval(syncMap, 600)
    return () => { window.clearInterval(id); off?.() }
  }, [useTakeonDropoff, takeonReady, outpostOpen, takeonAttempt, dumped])

  useEffect(() => {
    if (!moveNote) return
    const id = window.setTimeout(() => setMoveNote(''), 4000)
    return () => window.clearTimeout(id)
  }, [moveNote])

  const [checkedReceipt, setCheckedReceipt] = useState(!solarSiteId)
  const [receiptAttempt, setReceiptAttempt] = useState(0)
  const recoveryChecked = useRef(false)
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

  /**
   * The landing-site rover must have room for the whole kit before the site
   * accepts it. If it does not, free space in the real field: store cargo in
   * an adjacent cache (or build a 2-stone cache and drive to it), then retry.
   * Nothing is discarded, and no receipt is written until the kit fits.
   */
  const freeSiteHoldForKit = useCallback(async (): Promise<string | null> => {
    const field = takeonRef.current
    if (!field?.currentState) return null
    for (let attempt = 0; attempt < 14; attempt++) {
      const current = field.currentState()
      if (!current) return 'The landing-site rover is not ready. Retry in a moment.'
      const capacity = current.rover.stats.cargoCapacity ?? field.rover?.()?.cargoCapacity ?? 10
      const room = holdRoom({ cargo: current.rover.cargo, capacity, additions, declaredUsed: current.rover.cargoUsed })
      if (room.fits) return null
      const deposit = field.autoDeposit?.()
      if (deposit?.status === 'stored') {
        setRecoveryHint(`Stored ${deposit.moved} units in the site cache to make room for the kit.`)
        continue
      }
      if (deposit?.status === 'moving') {
        setRecoveryHint(`Moving the site rover ${deposit.label} beside the cargo cache…`)
        await wait(420)
        continue
      }
      if (deposit?.status === 'not-ready') { await wait(220); continue }
      const hasCache = (field.structures?.() ?? []).some(item => item.type === 'cache')
      if (!hasCache) {
        const build = field.autoBuild?.('cache')
        if (build?.status === 'placed') {
          setRecoveryHint('Built a cargo cache to make room for the kit.')
          await wait(260)
          continue
        }
        if (build?.status === 'moving') {
          setRecoveryHint(`Moving the site rover ${build.label} to build a cargo cache…`)
          await wait(420)
          continue
        }
        if (build?.status === 'not-ready') { await wait(220); continue }
        if (build?.status === 'blocked') {
          return `The site rover holds ${room.used}/${room.capacity} units and the kit needs ${room.overflow} more slots. Could not build a cargo cache: ${build.reason}`
        }
      }
      if (deposit?.status === 'blocked') {
        return `The site rover holds ${room.used}/${room.capacity} units and the kit needs ${room.overflow} more slots. ${deposit.reason}`
      }
      return `The site rover holds ${room.used}/${room.capacity} units and the kit needs ${room.overflow} more slots. Store site cargo in a cache, then retry.`
    }
    const current = field.currentState()
    if (!current) return 'Could not make room in the site rover hold. Retry in a moment.'
    const room = holdRoom({ cargo: current.rover.cargo, capacity: current.rover.stats.cargoCapacity ?? 10, additions, declaredUsed: current.rover.cargoUsed })
    if (room.fits) return null
    return `The site rover still holds ${room.used}/${room.capacity} units and the kit needs ${room.overflow} more slots. Store more cargo in the cache, then retry.`
  }, [additions])

  const handleDump = useCallback(() => {
    if (!takeonReady || !checkedReceipt || dumped || inFlight.current) return
    if (solarSiteId) {
      inFlight.current = true
      setUnloading(true)
      setRecoveryHint(null)
      void (async () => {
        try {
          const roomError = await freeSiteHoldForKit()
          if (roomError) {
            captureGameEvent('delivery_cargo_dump_failed', { cargo_units: cargoUnits, reason: 'hold' })
            setDumpError(roomError)
            return
          }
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
          setRecoveryHint(null)
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Could not save construction parts at this site. Retry.'
          captureGameEvent('delivery_cargo_dump_failed', { cargo_units: cargoUnits })
          if (message.includes('does not have enough room')) {
            setDumpError(`${message}. Store site cargo in a cache to make room, then retry.`)
          } else {
            setDumpError(message)
            setTakeonReady(false)
            setCheckedReceipt(false)
            setReceiptAttempt(attempt => attempt + 1)
            setTakeonAttempt(attempt => attempt + 1)
          }
        } finally { inFlight.current = false; setUnloading(false) }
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
      setDumpError(cargoUnits > 0 ? 'Park beside the depot cache, then unload.' : 'No cargo in the rover hold.')
    }
  }, [cargo, cargoUnits, checkedReceipt, confirmReceipt, dumped, freeSiteHoldForKit, ownerId, runId, solarFieldAdapter, solarSiteId, takeonReady])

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

  // An already verified site can be left without the renderer. If a browser
  // was closed between saving the habitat and verifying the account gate,
  // confirm the same saved site before returning; an unbuilt site never auto-leaves.
  useEffect(() => {
    if (!solarSiteId || !checkedReceipt || !dumped || unloading || !solarPartsComplete || siteHabitatVerified || habitatBuilt || outpostOpen || recoveryChecked.current) return
    let active = true
    async function recoverHabitat() {
      const hasHabitat = solarFieldAdapter instanceof GuestSolarFieldSync
        ? (await solarFieldAdapter.loadMission(solarSiteId!))?.structures?.some(structure => structure.type === 'habitat')
        : await solarFieldAdapter.hasPersistedHabitat(solarSiteId!)
      if (!active) return
      recoveryChecked.current = true
      if (!hasHabitat) return
      // The field write succeeded in an earlier session. Confirm the exact
      // site's account gate directly; mounting an interactive renderer is
      // unnecessary and could strand a player on a lost WebGL context.
      if (onConfirmPersistedHabitat && plan?.zone && plan.targetId === target.id) {
        const committed = await onConfirmPersistedHabitat({ targetId: target.id, zone: plan.zone })
        if (active && committed) setHabitatBuilt(true)
        else if (active) setOutpostOpen(true)
      } else {
        setOutpostOpen(true)
      }
    }
    // Construction remains accessible through Open site construction when
    // this read fails; it can retry its own verified save.
    void recoverHabitat().catch(() => { if (active) recoveryChecked.current = true })
    return () => { active = false }
  }, [solarSiteId, checkedReceipt, dumped, unloading, solarPartsComplete, siteHabitatVerified, habitatBuilt, outpostOpen, solarFieldAdapter, onConfirmPersistedHabitat, plan, target.id])

  const autoReturning = !!(solarSiteId && checkedReceipt && dumped && !unloading && !outpostOpen && (habitatBuilt || siteHabitatVerified))
  const returning = roverReturned || autoReturning

  // Arm a single handoff only after the durable receipt and verified habitat
  // are available. Do not depend on parent callback identity; a render while
  // the timer is armed must not cancel the transition permanently. Set the
  // guard only when it fires, so StrictMode's cleanup/remount is also safe.
  const readyToComplete = useTakeonDropoff ? returning : progress >= 1
  useEffect(() => {
    if (!readyToComplete || completedRef.current) return
    const id = window.setTimeout(() => {
      if (completedRef.current) return
      completedRef.current = true
      onCompleteRef.current()
    }, 350)
    return () => window.clearTimeout(id)
  }, [readyToComplete])

  const manifestRows = cargoEntries.map(([id, amount]) => {
    const mineral = minerals[id]
    return <li key={id}><span className="delivery-mineral" style={{ color: mineral?.color ?? '#9fb2c7' }} aria-hidden="true" /> <span>{mineral?.name ?? id}</span> <b>{amount} U</b></li>
  })

  const siteCargo = livePose?.cargo ?? (dumped && solarSiteId ? additions : {})
  const resourceItems = holdResourceItems(siteCargo)
  const resourceUsed = livePose?.cargoUsed ?? countCargoUnits(siteCargo)
  const resourceCapacity = livePose?.cargoCapacity ?? 10

  const mapPoints: FieldMapPoint[] = [
    ...(livePose ? [{ id: 'rover', x: livePose.x, y: livePose.y, kind: 'rover' as const }] : []),
    ...(landingPoint ? [{ id: 'destination', x: landingPoint.x, y: landingPoint.y, kind: 'destination' as const }] : []),
    ...liveStructures.flatMap(item => {
      const kind = fieldMapKindForStructure(item.type)
      return kind ? [{ id: item.id, x: item.x, y: item.y, kind }] : []
    }),
  ]
  const targetLabel = target.name.split(' ').pop() ?? target.name
  const deliverySteps: HudStep[] = [
    { id: 'transfer', label: 'Transfer', value: dumped ? 'Stored' : 'Unload', state: dumped ? 'done' : 'active' },
    { id: 'outpost', label: 'Outpost', value: roverReturned ? 'Rover safe' : dumped ? (habitatBuilt ? 'Built' : 'Next') : 'Next', state: roverReturned || habitatBuilt ? 'done' : dumped ? 'active' : 'wait' },
  ]
  const timedSteps: HudStep[] = [
    { id: 'transfer', label: 'Transfer', value: progress >= 1 ? 'Secured' : 'Unload', state: progress >= 1 ? 'done' : 'active' },
    { id: 'outpost', label: 'Outpost', value: progress >= 1 ? 'Next' : 'Wait', state: progress >= 1 ? 'active' : 'wait' },
  ]

  const helpContent = <div className={styles.menuCopy}>
    <p><strong>Hand over the cargo</strong></p>
    <p>{solarSiteId
      ? 'Unload the construction kit at the saved landing site. The kit needs 10 free units in the site rover hold. If the hold is full, the rover stores site cargo in a cache or builds a 2-stone cache first.'
      : 'Drive the landing-site rover beside the depot cache, then unload the cargo. The rover returns to the ship when the hold is empty.'}</p>
    <p>D-pad or arrow keys / W A S D move the rover. Tap the ground to drive there.</p>
  </div>
  const cargoMenu = <div className={styles.menuCopy}>
    <p><strong>Flight cargo</strong></p>
    {cargoEntries.length > 0
      ? <ul className={styles.cargoList} data-testid="delivery-cargo-hold">{manifestRows}</ul>
      : <p>{dumped ? 'Ship hold empty.' : 'Empty flight hold.'}</p>}
    {solarSiteId && <p>Site rover hold: {resourceUsed}/{resourceCapacity} units{resourceItems.length > 0 ? ` (${resourceItems.map(item => `${item.label} ${item.amount}`).join(', ')})` : ' (empty)'}.</p>}
    {!useTakeonDropoff && <p>Hold remaining: {Math.max(0, Math.round(cargoUnits * (1 - progress)))} U.</p>}
    {!ownDelivery && <p data-testid="delivery-service-fee">Transport service fee: {formatCurrency(transportFee)} (settles at Earth debrief).</p>}
  </div>

  if (useTakeonDropoff) {
    if (solarSiteId && outpostOpen) return <PlayerOutpostField target={target} siteId={solarSiteId} adapter={solarFieldAdapter} localOnly={stageGuestMode} requireDeliveredParts partsDelivered={solarPartsComplete} onBack={closeOutpost} onHabitatVerified={handleHabitatVerified} />
    if (returning) {
      // The saved rover is secured. No new canvas boot, stale minimap or
      // second action is needed to begin the existing Earth-return leg.
      return <div className={`game-screen ln-scene-delivery ${styles.screen} ${styles.returning}`} data-testid="delivery-auto-return" role="status" aria-live="polite">
        <span>Rover secured</span>
        <strong>{autoReturning ? 'Outpost saved' : 'Cargo saved'}</strong>
        <span>Returning to the ship · Preparing Earth transit…</span>
      </div>
    }
    const movementReason = unloading
      ? (recoveryHint ?? 'Unloading cargo…')
      : !checkedReceipt
        ? 'Checking the delivery receipt…'
        : takeonError
          ? 'Surface unavailable — retry the surface first.'
          : !takeonReady
            ? 'Preparing the rover and landing site…'
            : solarSiteId && dumped
              ? 'Cargo stored — the site rover is locked while the site is saved.'
              : undefined
    const movementDisabled = !!movementReason || !takeonRef.current
    const actions: Array<HudAction | null> = []
    if (!checkedReceipt) {
      if (dumpError) actions.push({ id: 'retry-check', label: 'Retry delivery check', testId: 'delivery-retry-check', onSelect: () => setReceiptAttempt(n => n + 1) })
    } else if (!dumped) {
      if (takeonError) {
        actions.push({ id: 'retry-surface', label: 'Retry surface', testId: 'delivery-retry-surface', onSelect: () => { setTakeonError(false); setTakeonAttempt(attempt => attempt + 1) } })
      } else {
        actions.push({
          id: 'dump', label: unloading ? 'Unloading cargo…' : dumpError ? 'Retry unload cargo' : takeonReady ? (solarSiteId ? 'Unload kit at building site' : 'Dump cargo at building site') : 'Preparing rover',
          testId: 'delivery-dump-cargo',
          disabled: !takeonReady || unloading,
          reason: !takeonReady ? 'Preparing the rover and landing site…' : unloading ? (recoveryHint ?? 'Unloading cargo…') : undefined,
          onSelect: handleDump,
        })
      }
    } else if (!roverReturned) {
      if (solarSiteId && solarPartsComplete && !habitatBuilt) {
        actions.push({ id: 'open-outpost', label: 'Open site construction', testId: 'delivery-open-outpost', onSelect: () => setOutpostOpen(true) })
        actions.push({ id: 'return-rover', label: 'Return rover to ship', testId: 'delivery-return-rover', onSelect: () => setRoverReturned(true) })
      } else {
        actions.push({ id: 'return-rover', label: 'Return rover to ship', testId: 'delivery-return-rover', onSelect: () => setRoverReturned(true) })
      }
    }
    const contextStatus = unloading
      ? (recoveryHint ?? 'Unloading cargo at the building site…')
      : !checkedReceipt
        ? (dumpError ?? 'Checking the delivery receipt…')
        : !dumped
          ? (takeonError
              ? 'Surface unavailable. Retry the surface; cargo remains on the mission.'
              : dumpError
                ? dumpError
                : takeonReady
                  ? (solarSiteId
                      ? `Unload the outpost kit at the building site. Site rover hold ${resourceUsed}/${resourceCapacity}.`
                      : 'Drive beside the depot cache to unload the ship cargo.')
                  : 'Preparing the rover and landing site…')
          : roverReturned
            ? 'Rover redocked · launch ready.'
            : solarSiteId && solarPartsComplete && !habitatBuilt
              ? 'Parts stored at the site. Open site construction to build the outpost, or return the rover to the ship.'
              : habitatBuilt
                ? 'Outpost built. Return the rover to the ship.'
                : solarSiteId ? 'Parts stored at site. Return the rover to the ship.' : 'Cargo unloaded. Return the rover to the ship.'
    const summary = !checkedReceipt
      ? (dumpError ? 'Receipt check failed' : 'Checking delivery receipt')
      : unloading
        ? 'Unloading cargo…'
        : dumpError && !dumped
          ? 'Unload needs attention'
          : takeonError && !dumped
            ? 'Surface unavailable'
            : !takeonReady && !dumped
              ? 'Preparing rover'
              : roverReturned
                ? 'Rover redocked · launch ready'
                : dumped
                  ? (habitatBuilt ? 'Outpost built' : solarSiteId ? (solarPartsComplete ? 'Parts stored · build outpost' : 'Parts stored at site') : 'Cargo unloaded')
                  : 'Drive to the building site'
    const anchor = landingPoint ?? (livePose ? { x: livePose.x, y: livePose.y } : null)
    return (
      <div className={`game-screen ln-scene-delivery ${styles.screen}`} data-testid="delivery-screen">
        <ScreenFrame surface="rocket-travel" scene={scene} chrome="floating">
          <RoverHud
            label={`Cargo transfer at ${target.name}`}
            title={`Cargo · ${targetLabel}`}
            lamp={roverReturned ? 'done' : dumped ? 'active' : saveState.status === 'error' ? 'warn' : 'on'}
            steps={deliverySteps}
            stepsTestId="delivery-steps"
            status={summary}
            statusTestId="delivery-status"
            save={{ state: saveState.status, testId: 'delivery-save' }}
            notice={dumped && solarSiteId
              ? <p className={styles.noticeText} data-testid="delivery-empty-note">Ship hold empty.{solarPartsComplete ? ' Parts stored at site.' : ''}</p>
              : dumped
                ? <p className={styles.noticeText}>Cargo unloaded.</p>
                : roverReturned
                  ? <p className={styles.noticeText}>Rover secured.</p>
                  : undefined}
            menu={{
              backLabel: 'Back',
              onBack,
              backDisabled: unloading,
              backTestId: 'delivery-back',
              help: helpContent,
              cargo: cargoMenu,
              onToggleView: takeonReady && !takeonError && !(solarSiteId && dumped) ? () => takeonRef.current?.toggleView?.() : undefined,
              viewDisabledReason: 'View switching is not available while the transfer is locked.',
            }}
            minimap={<FieldMinimap title="Site map" points={mapPoints} emptyLabel={dumped ? "Site saved" : "Waiting for rover"} />}
            movement={{
              onMove: movementDisabled ? undefined : dir => {
                setMoveNote('')
                const field = takeonRef.current
                if (field?.move && !field.move(dir)) setMoveNote(previous => previous || blockedMoveMessage('busy'))
              },
              disabled: movementDisabled,
              reason: movementReason,
              note: moveNote || undefined,
            }}
            resources={{ label: 'Site hold', items: resourceItems, used: resourceUsed, capacity: resourceCapacity, emptyLabel: 'Empty', testId: 'delivery-hold' }}
            context={{
              anchor,
              project: (x, y) => takeonRef.current?.tileScreenPosition?.(x, y) ?? null,
              actions,
              status: contextStatus,
              statusTestId: 'delivery-context-status',
              markerTone: dumpError || takeonError ? 'warn' : 'target',
              ariaLabel: 'Cargo actions',
            }}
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
                onSaveState={handleSaveState}
                onError={handleTakeonError}
                className={`${styles.takeonMount} ${styles.hudField}`}
              />}
            </div>
            <SceneVignette />
          </RoverHud>
        </ScreenFrame>
      </div>
    )
  }

  return (
    <div className={`game-screen ln-scene-delivery ${styles.screen}`} data-testid="delivery-screen">
      <ScreenFrame surface="rocket-travel" scene={scene} chrome="floating">
        <RoverHud
          label={`Cargo transfer at ${target.name}`}
          title={`Cargo · ${targetLabel}`}
          lamp={progress >= 1 ? 'done' : 'active'}
          steps={timedSteps}
          stepsTestId="delivery-steps"
          status={progress >= 1 ? 'Transfer complete · launch ready' : `Unloading cargo · ${progressPct}%`}
          statusTestId="delivery-status"
          notice={<div className={styles.progressWrap} data-testid="delivery-progress" role="progressbar" aria-label="Cargo unload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
            <span className={styles.progressTrack}><span className={styles.progressFill} style={{ width: `${progressPct}%` }} /></span>
            <span className={styles.progressText}>{progress >= 1 ? 'SECURED' : formatCountdown(remainingMs)} · {progressPct}%</span>
          </div>}
          menu={{
            backLabel: 'Back',
            onBack,
            backTestId: 'delivery-back',
            help: helpContent,
            cargo: cargoMenu,
            onToggleView: undefined,
            viewDisabledReason: 'View switching is not available on this leg.',
          }}
          minimap={<FieldMinimap title="Site map" points={[]} emptyLabel="Transfer view" />}
          movement={{
            onMove: undefined,
            disabled: true,
            reason: 'Cargo transfer runs automatically on this leg.',
          }}
          resources={{
            label: 'Ship hold',
            items: holdResourceItems(Object.fromEntries(cargoEntries)),
            used: Math.max(0, Math.round(cargoUnits * (1 - progress))),
            capacity: cargoUnits,
            emptyLabel: progress >= 1 ? 'Empty' : 'Empty',
            testId: 'delivery-hold',
          }}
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
        </RoverHud>
      </ScreenFrame>
    </div>
  )
}
