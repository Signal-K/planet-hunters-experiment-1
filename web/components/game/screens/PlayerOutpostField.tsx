'use client'

import { defaultSpec, POWER_RANGE, type MissionState, type StructureType, type SyncAdapter } from '@takeon/engine'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { planetHuntersTelescopeInFlight, planetHuntersTelescopeOwned } from '@/lib/planet-hunters'
import type { Target } from '@/lib/data'
import { useGame } from '@/game-context'
import TakeOnMount, { type TakeOnMountHandle, type TakeOnRoverPose, type TakeOnSaveState } from '@/components/takeon/TakeOnMount'
import RoverHud, { type HudAction, type HudStep } from '@/components/game/hud/RoverHud'
import FieldMinimap, { fieldMapKindForStructure, type FieldMapPoint } from '@/components/game/hud/FieldMinimap'
import styles from './PlayerOutpostField.module.css'
import { takeonBodyForTarget } from '@/lib/takeon/bodies'
import { glassFusionLocked, outpostCargoLabel, outpostConstruction } from '@/lib/takeon/moonConstruction'
import { readSolarFieldIdentity } from '@/lib/takeon/solarFieldIdentity'
import { SolarFieldSync } from '@/lib/takeon/SolarFieldSync'
import { MOON_OUTPOST_STRUCTURE_COSTS } from '@/lib/takeon/sandbox'
import { pbLandnam } from '@/lib/pb-landnam'
import { commitFirstOutpostGate, FIRST_OUTPOST_CLIENT_GRANT, outpostMiningFailureHint } from '@/lib/progression/playerOutpost'
import { formatCurrency } from '@/lib/format'
import { blockedMoveMessage, holdResourceItems } from '@/lib/rover/roverHud'

type AutoPauseKind = 'frame' | 'solar' | 'solar-repair' | 'materials'
interface AutoPause { kind: AutoPauseKind; reason: string }

const LEGACY_FRAME_COST: Record<string, number> = { 'iron-plate': 4, glass: 2, titanium: 2 }
const LEGACY_POWER_COST: Record<string, number> = { ...MOON_OUTPOST_STRUCTURE_COSTS['solar-array'] }
const AUTO_KEY_PREFIX = 'landnam:outpost-auto:'

/** Authenticated, durable outpost construction in the ordinary post-lander field. */
export default function PlayerOutpostField({ target, siteId, adapter, localOnly = false, requireDeliveredParts = false, partsDelivered = false, fromDestination = false, recoverVerifiedOutpost = false, onBack, onHabitatVerified }: { target: Target; siteId: string; adapter: SyncAdapter; localOnly?: boolean; requireDeliveredParts?: boolean; partsDelivered?: boolean; fromDestination?: boolean; recoverVerifiedOutpost?: boolean; onBack: () => void; onHabitatVerified?: () => void }) {
  const game = useGame()
  const ref = useRef<TakeOnMountHandle>(null)
  const rover = useMemo(() => defaultSpec(), [])
  const [state, setState] = useState<MissionState | null>(null)
  const [liveStructures, setLiveStructures] = useState<Array<{ id: string; type: StructureType; x: number; y: number; facing: number; powered: boolean }>>([])
  const [liveRover, setLiveRover] = useState<TakeOnRoverPose | null>(null)
  const [status, setStatus] = useState('Preparing the landing site…')
  const [saveState, setSaveState] = useState<TakeOnSaveState | { status: 'idle' }>({ status: 'idle' })
  const [autoStarted, setAutoStarted] = useState(false)
  const [autoPaused, setAutoPaused] = useState<AutoPause | null>(null)
  const [verified, setVerified] = useState(false)
  const [telescopeUnlocked, setTelescopeUnlocked] = useState(false)
  const telescopeNoticeShownRef = useRef(false)
  const [leaving, setLeaving] = useState(false)
  const [moveNote, setMoveNote] = useState('')
  const mountedRef = useRef(true)
  const leavingRef = useRef(false)
  const leavingInFlightRef = useRef(false)
  const leaveQueuedRef = useRef(false)
  const verification = useRef(false)
  const verifyFailedRef = useRef(false)
  const verifiedRef = useRef(false)
  const autoStartedRef = useRef(false)
  const autoPausedRef = useRef<AutoPause | null>(null)
  const autoBusyRef = useRef(false)
  const lastBlockedRef = useRef<string | null>(null)
  const runAutoRef = useRef<(() => void) | null>(null)
  const fieldId = siteId
  const autoKey = `${AUTO_KEY_PREFIX}${fieldId}`

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => {
    if (!moveNote) return
    const id = window.setTimeout(() => setMoveNote(''), 4000)
    return () => window.clearTimeout(id)
  }, [moveNote])

  const authenticatedField = localOnly || (!!game.authUserId && pbLandnam.authStore.record?.id === game.authUserId)
  const cargo = state?.rover.cargo ?? {}
  const cargoUsed = state?.rover.cargoUsed ?? 0
  const cargoCapacity = state?.rover.stats.cargoCapacity ?? 10
  const siteZone = state && siteId.startsWith('solar:') ? readSolarFieldIdentity(state.coreSnapshot)?.zone : undefined
  const siteStock = state && siteZone ? outpostConstruction(state, siteZone) : null
  const hasFrame = liveStructures.some(structure => structure.type === 'habitat-frame' || structure.type === 'habitat')
  const hasPower = liveStructures.some(structure => structure.type === 'solar-array' || structure.type === 'generator')
  const habitatReady = liveStructures.some(structure => structure.type === 'habitat')
  const habitatPowered = liveStructures.some(structure => structure.type === 'habitat-frame' && structure.powered) || habitatReady
  const frameProgress = state?.structures.find(structure => structure.type === 'habitat-frame')?.progress ?? (habitatReady ? 1 : 0)
  const frameCost: Record<string, number> = siteStock?.cost ?? LEGACY_FRAME_COST
  const silicaPerGlass = siteStock?.silicaPerGlass ?? 2
  const powerCost: Record<string, number> = siteStock
    ? Object.fromEntries(siteStock.power.map(item => [item.resource, item.required]))
    : LEGACY_POWER_COST
  const powerSilica = powerCost.silica ?? 0
  const plates = cargo['iron-plate'] ?? 0
  const silica = cargo.silica ?? 0
  const titanium = cargo.titanium ?? 0
  const glass = cargo.glass ?? 0
  const rawIron = cargo.iron ?? 0
  const fusionLocked = requireDeliveredParts && !!state && !siteStock
    ? true
    : glassFusionLocked({ silica, silicaPerGlass, powerSilica, hasPower, deliveredOnly: requireDeliveredParts })
  const needFrame = !hasFrame && !habitatReady
  const needSolar = !hasPower && !habitatReady
  const platesNeed = (needFrame ? frameCost['iron-plate'] : 0) + (needSolar ? (powerCost['iron-plate'] ?? 0) : 0)
  const glassNeed = needFrame ? frameCost.glass : 0
  const titaniumNeed = needFrame ? frameCost.titanium : 0
  const silicaReserve = needSolar ? powerSilica : 0
  const craftablePlates = requireDeliveredParts ? 0 : Math.floor(rawIron / 2)
  const silicaForGlass = Math.max(0, glassNeed - glass) * silicaPerGlass
  const glassLockedNow = glass < glassNeed && fusionLocked
  const kitReady = plates + craftablePlates >= platesNeed && titanium >= titaniumNeed && silica >= silicaForGlass + silicaReserve && !glassLockedNow
  const missingParts: string[] = []
  if (plates + craftablePlates < platesNeed) missingParts.push(`${platesNeed - plates - craftablePlates} ${outpostCargoLabel('iron-plate', requireDeliveredParts).toLowerCase()}`)
  if (titanium < titaniumNeed) missingParts.push(`${titaniumNeed - titanium} ${outpostCargoLabel('titanium', requireDeliveredParts).toLowerCase()}`)
  if (glass < glassNeed) {
    const neededSilica = silicaForGlass + silicaReserve
    if (silica < neededSilica) missingParts.push(`${neededSilica - silica} ${outpostCargoLabel('silica', requireDeliveredParts).toLowerCase()}`)
    else if (glassLockedNow) missingParts.push('silicon (reserved for solar)')
  } else if (silica < silicaReserve) {
    missingParts.push(`${silicaReserve - silica} ${outpostCargoLabel('silica', requireDeliveredParts).toLowerCase()}`)
  }
  const partsGateOpen = !requireDeliveredParts || partsDelivered
  const canBegin = partsGateOpen && kitReady && !leaving
  const beginDisabledReason = !partsGateOpen
    ? 'The outpost kit has not been unloaded at this site yet.'
    : !kitReady
      ? `Missing ${missingParts.join(', ')}.`
      : undefined

  const projectTile = useCallback((x: number, y: number) => ref.current?.tileScreenPosition?.(x, y) ?? null, [])

  const finishLeave = useCallback(async () => {
    if (leavingInFlightRef.current) return
    leavingInFlightRef.current = true
    setLeaving(true)
    try {
      const field = ref.current
      const saved = field ? await field.saveNow() : null
      if (!saved) throw new Error('Field not ready')
      await field?.stopSaving()
      if (mountedRef.current) onBack()
    } catch {
      leavingRef.current = false
      if (mountedRef.current) {
        setLeaving(false)
        setStatus('Could not save the field. Reconnect, then retry.')
      }
    } finally {
      leavingInFlightRef.current = false
    }
  }, [onBack])

  const requestLeave = useCallback(() => {
    if (leavingRef.current) return
    if (!authenticatedField) { onBack(); return }
    leavingRef.current = true
    setLeaving(true)
    setStatus('Saving the field before leaving…')
    if (verification.current) { leaveQueuedRef.current = true; return }
    void finishLeave()
  }, [authenticatedField, finishLeave, onBack])

  const verifyAndPersistGate = useCallback(async (snapshot: MissionState) => {
    setState(snapshot)
    if (leavingRef.current || !snapshot.structures.some(structure => structure.type === 'habitat') || verification.current || verifiedRef.current || verifyFailedRef.current) return
    verification.current = true
    setStatus('Saving habitat…')
    try {
      const saved = await ref.current?.saveNow()
      if (!saved?.structures.some(structure => structure.type === 'habitat')) throw new Error('Habitat missing from field save')
      let committed = false
      const outpost = { targetId: target.id, zone: readSolarFieldIdentity(snapshot.coreSnapshot)?.zone ?? 'prime' as const }
      if (localOnly) {
        const persisted = await adapter.loadMission(fieldId)
        committed = !!persisted?.structures.some(structure => structure.type === 'habitat')
          && (recoverVerifiedOutpost || await game.markFirstOutpostPlaced(outpost))
      } else if (adapter instanceof SolarFieldSync) {
        committed = await commitFirstOutpostGate(
          () => adapter.hasPersistedHabitat(fieldId),
          () => recoverVerifiedOutpost ? Promise.resolve(true) : game.markFirstOutpostPlaced(outpost),
        )
      }
      if (!committed) throw new Error(localOnly
        ? 'Habitat not confirmed in this browser save. Save again, then retry.'
        : 'Habitat not confirmed by the server. Reconnect, then retry.')
      const currentPlayer = game.player
      const alreadyHasTelescope = !!currentPlayer && (planetHuntersTelescopeOwned(currentPlayer) || planetHuntersTelescopeInFlight(currentPlayer))
      verifiedRef.current = true
      verifyFailedRef.current = false
      if (mountedRef.current) {
        setVerified(true)
        if (recoverVerifiedOutpost) {
          setStatus('Local field restored · return to Client jobs to use your rover')
        } else if (!alreadyHasTelescope) {
          setTelescopeUnlocked(true)
          setStatus('Outpost built · Clients open · Planet Hunters telescope unlocked')
          if (!telescopeNoticeShownRef.current) {
            telescopeNoticeShownRef.current = true
            game.addToast?.('Outpost built · Planet Hunters telescope unlocked — deploy it from Base', 'ok')
          }
        } else {
          setStatus('Outpost built · Clients open')
        }
      }
      if (onHabitatVerified && mountedRef.current) {
        // Delivery construction has a live continuation: the verified field
        // is already saved. Drain outstanding saves before handing back to
        // the mission, rather than asking the user to finish and redock twice.
        leavingRef.current = true
        setLeaving(true)
        setStatus('Outpost saved · Returning to the ship…')
        await ref.current?.stopSaving()
        leaveQueuedRef.current = false
        if (mountedRef.current) onHabitatVerified()
      }
    } catch (error) {
      verifyFailedRef.current = true
      if (leavingRef.current && verifiedRef.current && onHabitatVerified) {
        leavingRef.current = false
        leaveQueuedRef.current = false
        if (mountedRef.current) setLeaving(false)
      }
      if (mountedRef.current && !leavingRef.current) {
        setStatus(error instanceof Error ? error.message : 'Could not verify the habitat. Reconnect, then retry.')
      }
    } finally {
      verification.current = false
      if (leaveQueuedRef.current) {
        leaveQueuedRef.current = false
        if (mountedRef.current) void finishLeave()
      }
    }
  }, [adapter, fieldId, finishLeave, game.addToast, game.markFirstOutpostPlaced, game.player, localOnly, recoverVerifiedOutpost, onHabitatVerified, target.id])

  const syncState = useCallback(() => {
    const field = ref.current
    if (!field) return
    setLiveStructures(field.structures())
    setLiveRover(field.rover())
    const current = field.currentState()
    if (current) void verifyAndPersistGate(current)
  }, [verifyAndPersistGate])

  const pauseAuto = useCallback((kind: AutoPauseKind, reason: string) => {
    const next = { kind, reason }
    autoPausedRef.current = next
    if (mountedRef.current) {
      setAutoPaused(next)
      setStatus(reason)
    }
  }, [])

  const runAuto = useCallback(() => {
    const field = ref.current
    if (!field || leavingRef.current || verifiedRef.current || autoBusyRef.current || autoPausedRef.current) return
    const current = field.currentState()
    const pose = field.rover()
    if (!current || !pose || pose.moving || pose.mining) return
    if (current.structures.some(structure => structure.type === 'habitat')) return
    const structures = field.structures()
    const hold = pose.cargo ?? current.rover.cargo
    const framePresent = structures.some(structure => structure.type === 'habitat-frame' || structure.type === 'habitat')
    const powerPresent = structures.some(structure => structure.type === 'solar-array' || structure.type === 'generator')
    let frameCostNow = LEGACY_FRAME_COST
    let silicaPerGlassNow = 2
    let powerCostNow = LEGACY_POWER_COST
    if (siteZone) {
      try {
        const stock = outpostConstruction(current, siteZone)
        frameCostNow = stock.cost
        silicaPerGlassNow = stock.silicaPerGlass
        powerCostNow = Object.fromEntries(stock.power.map(item => [item.resource, item.required]))
      } catch (error) {
        pauseAuto('materials', error instanceof Error ? error.message : 'Could not read the saved foundation recipe.')
        return
      }
    }
    const platesNow = hold['iron-plate'] ?? 0
    const silicaNow = hold.silica ?? 0
    const titaniumNow = hold.titanium ?? 0
    const glassNow = hold.glass ?? 0
    const rawIronNow = hold.iron ?? 0
    const platesNeedNow = (framePresent ? 0 : frameCostNow['iron-plate']) + (powerPresent ? 0 : (powerCostNow['iron-plate'] ?? 0))
    const glassNeedNow = framePresent ? 0 : frameCostNow.glass
    const titaniumNeedNow = framePresent ? 0 : frameCostNow.titanium
    const silicaReserveNow = powerPresent ? 0 : (powerCostNow.silica ?? 0)

    if (glassNow < glassNeedNow) {
      const glassShort = glassNeedNow - glassNow
      const neededSilica = glassShort * silicaPerGlassNow + silicaReserveNow
      const locked = glassFusionLocked({ silica: silicaNow, silicaPerGlass: silicaPerGlassNow, powerSilica: silicaReserveNow, hasPower: powerPresent, deliveredOnly: requireDeliveredParts })
      if (silicaNow >= neededSilica && !locked) {
        autoBusyRef.current = true
        let crafted = false
        try { crafted = field.craft('glass') } finally { autoBusyRef.current = false }
        if (crafted) {
          setStatus('Fusing glass from silicon…')
          syncState()
          return
        }
        pauseAuto('materials', 'Could not fuse glass from silicon. Check the hold and energy, then retry.')
        return
      }
    }
    if (platesNow < platesNeedNow && rawIronNow >= 2 && !requireDeliveredParts) {
      autoBusyRef.current = true
      let crafted = false
      try { crafted = field.craft('iron-plate') } finally { autoBusyRef.current = false }
      if (crafted) {
        setStatus('Refining iron plate from raw iron…')
        syncState()
        return
      }
      pauseAuto('materials', 'Could not refine iron plate from raw iron. Check the hold and energy, then retry.')
      return
    }
    const missing: string[] = []
    if (platesNow < platesNeedNow) missing.push(`${platesNeedNow - platesNow} ${outpostCargoLabel('iron-plate', requireDeliveredParts).toLowerCase()}`)
    if (titaniumNow < titaniumNeedNow) missing.push(`${titaniumNeedNow - titaniumNow} ${outpostCargoLabel('titanium', requireDeliveredParts).toLowerCase()}`)
    if (glassNow < glassNeedNow) {
      const neededSilica = (glassNeedNow - glassNow) * silicaPerGlassNow + silicaReserveNow
      if (silicaNow < neededSilica) missing.push(`${neededSilica - silicaNow} ${outpostCargoLabel('silica', requireDeliveredParts).toLowerCase()}`)
      else missing.push('glass (silicon reserved for solar)')
    } else if (silicaNow < silicaReserveNow) {
      missing.push(`${silicaReserveNow - silicaNow} ${outpostCargoLabel('silica', requireDeliveredParts).toLowerCase()}`)
    }
    if (missing.length) {
      pauseAuto('materials', `Construction paused: missing ${missing.join(', ')}.` + (requireDeliveredParts ? ' Deliver the full kit, then retry.' : ' Drill raw resources, then retry.'))
      return
    }

    if (!framePresent) {
      autoBusyRef.current = true
      let result: ReturnType<TakeOnMountHandle['autoBuild']>
      try { result = field.autoBuild('habitat-frame') } finally { autoBusyRef.current = false }
      if (result.status === 'placed') {
        setStatus('Habitat foundation placed — assembling solar power…')
        syncState()
      } else if (result.status === 'moving') {
        setStatus(`Foundation tile blocked — moving rover ${result.label}…`)
        syncState()
      } else if (result.status === 'blocked') {
        pauseAuto('frame', `Foundation blocked: ${result.reason}`)
      }
      return
    }

    if (!powerPresent) {
      autoBusyRef.current = true
      let result: ReturnType<TakeOnMountHandle['autoBuild']>
      try { result = field.autoBuild('solar-array') } finally { autoBusyRef.current = false }
      if (result.status === 'placed') {
        setStatus('Solar array placed — powering habitat…')
        syncState()
      } else if (result.status === 'moving') {
        setStatus(`Solar tile blocked — moving rover ${result.label}…`)
        syncState()
      } else if (result.status === 'blocked') {
        pauseAuto('solar', `Solar array blocked: ${result.reason}`)
      }
      return
    }

    const recovery = field.recoverOutpostSolar()
    if (recovery.kind === 'move') {
      setStatus('Moved the solar array into range — no materials spent. Saving…')
      void field.saveNow().then(saved => {
        if (!mountedRef.current) return
        if (saved) { setState(saved); syncState() }
        else setStatus('Solar array moved, but the field did not save. Retry save before leaving.')
      }).catch(() => {
        if (mountedRef.current) setStatus('Solar array moved, but the field did not save. Retry save before leaving.')
      })
      return
    }
    if (recovery.kind === 'no-layout') {
      pauseAuto('solar-repair', 'No clear tile within 5 of the foundation for the solar array. Move the rover away from the foundation, then retry.')
      return
    }
    if (recovery.kind === 'wait-daylight') {
      setStatus('Solar array in range · waiting for daylight to power the habitat.')
      return
    }
    if (recovery.kind === 'in-range' || recovery.kind === 'already-powered') {
      const frame = current.structures.find(structure => structure.type === 'habitat-frame')
      const pct = Math.round((frame?.progress ?? 0) * 100)
      setStatus(recovery.kind === 'already-powered' ? `Habitat assembling · ${pct}% complete.` : 'Solar array in range · linking power to the foundation…')
      return
    }
    setStatus('Waiting for the foundation and solar array…')
  }, [pauseAuto, requireDeliveredParts, siteZone, syncState])
  runAutoRef.current = runAuto

  useEffect(() => {
    if (!authenticatedField || !state) return
    const tick = () => {
      if (leavingRef.current) return
      syncState()
      if (autoStartedRef.current && !autoPausedRef.current) runAutoRef.current?.()
    }
    tick()
    const id = window.setInterval(tick, autoStarted ? 250 : 650)
    return () => window.clearInterval(id)
  }, [authenticatedField, state !== null, autoStarted, syncState])

  useEffect(() => {
    if (!authenticatedField || !state) return
    const off = ref.current?.onBlocked?.(reason => {
      lastBlockedRef.current = reason
      if (mountedRef.current) setMoveNote(blockedMoveMessage(reason))
    })
    return off
  }, [authenticatedField, state !== null])

  const handleSaveState = useCallback((next: TakeOnSaveState) => {
    if (mountedRef.current) setSaveState(next)
  }, [])

  const startConstruction = () => {
    if (!canBegin || autoStartedRef.current) return
    autoStartedRef.current = true
    autoPausedRef.current = null
    setAutoPaused(null)
    setAutoStarted(true)
    try { window.localStorage.setItem(autoKey, '1') } catch { /* Storage is optional; the field still saves progress. */ }
    setStatus('Construction started — assembling automatically.')
    window.setTimeout(() => runAutoRef.current?.(), 0)
  }

  const resumeAuto = () => {
    autoPausedRef.current = null
    setAutoPaused(null)
    setStatus('Retrying construction…')
    window.setTimeout(() => runAutoRef.current?.(), 0)
  }

  const retrySave = async () => {
    if (leavingRef.current) return
    try {
      const saved = await ref.current?.saveNow()
      if (!saved) throw new Error('Field not ready')
      setState(saved)
      setStatus('Field saved.')
    } catch {
      setStatus('Could not save the field. Reconnect, then retry.')
    }
  }

  const move = (dir: 0 | 1 | 2 | 3) => {
    const field = ref.current
    if (!field || leavingRef.current) return
    lastBlockedRef.current = null
    if (field.move(dir)) {
      setMoveNote('')
      if (autoPausedRef.current && autoPausedRef.current.kind !== 'materials') {
        autoPausedRef.current = null
        setAutoPaused(null)
        setStatus('Rover moved — continuing construction…')
      }
    } else {
      setMoveNote(blockedMoveMessage(lastBlockedRef.current))
    }
  }

  const drill = () => {
    const field = ref.current
    if (!field || leavingRef.current) return
    if (!field.mine()) {
      const pose = field.rover()
      const currentCargo = field.currentState()?.rover.cargo
      const hint = outpostMiningFailureHint(pose && { used: pose.cargoUsed, capacity: pose.cargoCapacity, silica: currentCargo?.silica ?? 0 })
      if (autoPausedRef.current?.kind === 'materials') pauseAuto('materials', hint)
      else setStatus(hint)
    } else {
      setStatus('Drilling…')
      window.setTimeout(syncState, 200)
    }
  }

  const framePin = liveStructures.find(structure => structure.type === 'habitat-frame' || structure.type === 'habitat')
  const solarPin = liveStructures.find(structure => structure.type === 'solar-array')
  const landingPoint = ref.current?.landingSite?.() ?? null
  const placementType: StructureType | null = !hasFrame && !habitatReady ? 'habitat-frame' : hasFrame && !hasPower && !habitatReady ? 'solar-array' : null
  const placement = placementType ? ref.current?.placementTarget?.(placementType) ?? null : null
  let anchor: { x: number; y: number } | null = placement?.tile ?? null
  if (autoPaused?.kind === 'solar-repair' && solarPin) anchor = { x: solarPin.x, y: solarPin.y }
  else if (!anchor && framePin) anchor = { x: framePin.x, y: framePin.y }
  if (!anchor) anchor = ref.current?.facedTile?.() ?? landingPoint
  const markerTone: 'target' | 'warn' = autoPaused || saveState.status === 'error' || verifyFailedRef.current ? 'warn' : 'target'

  const contextStatus = leaving
    ? 'Saving the field before leaving…'
    : !authenticatedField
      ? 'Connect your account to build an outpost.'
      : !state
        ? 'Preparing the landing site…'
        : verified
          ? `Outpost built · Clients open · Grant ${formatCurrency(FIRST_OUTPOST_CLIENT_GRANT, { compact: true })}`
          : habitatReady
            ? (verifyFailedRef.current ? status : 'Habitat complete · saving and confirming…')
            : autoPaused
              ? autoPaused.reason
              : !autoStarted
                ? (!partsGateOpen
                    ? 'Unload the outpost kit at the landing site before construction.'
                    : kitReady
                      ? (requireDeliveredParts
                          ? 'Kit ready. Begin construction to place the foundation and solar array automatically.'
                          : 'Materials ready. Begin construction to assemble the outpost automatically.')
                      : `Missing ${missingParts.join(', ')}.${requireDeliveredParts ? ' Deliver the full kit.' : ' Drill raw resources, then retry.'}`)
                : status
  const summary = !authenticatedField
    ? 'Account required'
    : verified
      ? 'Outpost built · Clients open'
      : habitatReady
        ? (verifyFailedRef.current ? 'Verify failed — retry' : 'Habitat complete · saving')
        : saveState.status === 'error'
          ? 'Save failed — retry'
          : !partsGateOpen
            ? 'Waiting for parts'
            : !autoStarted
              ? (kitReady ? 'Ready · begin construction' : 'Materials needed')
              : autoPaused
                ? 'Construction paused'
                : habitatPowered
                  ? `Habitat assembling · ${Math.round(frameProgress * 100)}%`
                  : hasFrame
                    ? (hasPower ? 'Powering habitat' : 'Assembling · solar')
                    : 'Assembling · foundation'

  const actions: Array<HudAction | null> = []
  if (authenticatedField && !leaving) {
    if (verified) {
      actions.push({ id: 'finish', label: onHabitatVerified ? 'Retry return to ship' : 'Finish & leave', testId: 'outpost-finish', onSelect: requestLeave })
    } else if (habitatReady) {
      if (verifyFailedRef.current) {
        actions.push({
          id: 'verify', label: 'Retry verify', testId: 'outpost-verify-save',
          onSelect: () => {
            verifyFailedRef.current = false
            const current = ref.current?.currentState()
            if (current) void verifyAndPersistGate(current)
          },
        })
      }
    } else if (!autoStarted) {
      if (!partsGateOpen) {
        actions.push({ id: 'await-parts', label: 'Await parts delivery', testId: 'outpost-begin', disabled: true, reason: 'Unload the outpost kit at the landing site first.' })
      } else {
        actions.push({ id: 'begin', label: 'Begin construction', testId: 'outpost-begin', disabled: !canBegin, reason: canBegin ? undefined : beginDisabledReason, onSelect: startConstruction })
      }
      if (!requireDeliveredParts && !fromDestination) {
        actions.push({ id: 'drill', label: 'Drill', testId: 'outpost-drill', disabled: !state, reason: !state ? 'Preparing the landing site…' : undefined, onSelect: drill })
      }
    } else {
      if (autoPaused) {
        const label = autoPaused.kind === 'solar-repair'
          ? 'Retry solar repair'
          : autoPaused.kind === 'solar'
            ? 'Retry solar placement'
            : autoPaused.kind === 'frame'
              ? 'Retry foundation'
              : 'Retry construction'
        actions.push({ id: 'retry-auto', label, testId: 'outpost-retry', onSelect: resumeAuto })
      }
      if (!requireDeliveredParts && !fromDestination) {
        actions.push({ id: 'drill', label: 'Drill', testId: 'outpost-drill', disabled: !state, reason: !state ? 'Preparing the landing site…' : undefined, onSelect: drill })
      }
    }
    if (saveState.status === 'error') {
      actions.push({ id: 'retry-save', label: 'Retry save', testId: 'outpost-retry-save', onSelect: () => void retrySave() })
    }
  }

  const glassDone = hasFrame || habitatReady || glass >= frameCost.glass
  const stageSteps: HudStep[] = [
    { id: 'glass', label: requireDeliveredParts ? 'Glass' : 'Refine', state: glassDone ? 'done' : autoStarted ? 'active' : 'wait', value: glassDone ? (glass > 0 ? `${glass} ready` : 'done') : fusionLocked ? `keep ${silicaReserve} Si` : '2 Si → 1' },
    { id: 'frame', label: 'Frame', state: hasFrame || habitatReady ? 'done' : autoStarted && glassDone ? 'active' : 'wait', value: hasFrame || habitatReady ? 'placed' : autoStarted && glassDone ? 'placing' : 'wait' },
    { id: 'solar', label: 'Solar', state: habitatReady || habitatPowered ? 'done' : hasPower ? 'active' : autoStarted && hasFrame ? 'active' : 'wait', value: habitatReady || habitatPowered ? 'powered' : hasPower ? 'powering' : autoStarted && hasFrame ? 'placing' : 'required' },
    { id: 'habitat', label: 'Habitat', state: habitatReady ? 'done' : hasFrame ? 'active' : 'wait', value: habitatReady ? 'complete' : hasFrame ? `${Math.round(frameProgress * 100)}%` : 'wait' },
  ]

  const resourceItems = holdResourceItems(cargo, requireDeliveredParts)
  const mapPoints: FieldMapPoint[] = [
    ...(liveRover ? [{ id: 'rover', x: liveRover.x, y: liveRover.y, kind: 'rover' as const }] : []),
    ...(landingPoint ? [{ id: 'destination', x: landingPoint.x, y: landingPoint.y, kind: 'destination' as const }] : []),
    ...liveStructures.flatMap(structure => {
      const kind = fieldMapKindForStructure(structure.type)
      return kind ? [{ id: structure.id, x: structure.x, y: structure.y, kind }] : []
    }),
  ]
  const mapRange = framePin ? { x: framePin.x, y: framePin.y, radius: POWER_RANGE } : undefined
  const targetLabel = target.name.split(' ').pop() ?? target.name

  const helpContent = <div className={styles.helpCopy}>
    <p><strong>How construction works</strong></p>
    <p>{requireDeliveredParts
      ? 'The delivered kit holds 4 aluminium, 4 silicon and 2 nickel. Fuse 2 silicon into 1 glass. The foundation uses 2 aluminium, 1 glass and 1 nickel. The solar array uses 2 aluminium and 2 silicon.'
      : 'Drill raw resources, refine glass and iron plates, then assemble the foundation and solar array.'}</p>
    <p>Begin construction once. The rover fuses glass, places the foundation and solar array, moves itself when a tile is blocked, and repairs solar range without spending materials. You can keep exploring while the habitat assembles.</p>
    <p>D-pad or arrow keys / W A S D move. Tap the ground to drive there. E or Space drills. X scans.</p>
  </div>
  const cargoMenu = <div className={styles.cargoMenu}>
    <p>{cargoUsed}/{cargoCapacity} units in the rover hold.</p>
    {resourceItems.length > 0
      ? <ul>{resourceItems.map(item => <li key={item.id}><span>{item.label}</span><b>{item.amount}</b></li>)}</ul>
      : <p>Empty</p>}
    {requireDeliveredParts && <p>Kit: 4 aluminium, 4 silicon, 2 nickel. Glass: 2 silicon → 1 glass.</p>}
  </div>

  return <section className={`game-screen ${styles.field}`} data-testid="player-outpost-field" aria-label={`${target.name} outpost construction`}>
    <RoverHud
      label={`${target.name} outpost construction`}
      title={`Outpost · ${targetLabel}`}
      lamp={verified ? 'done' : leaving ? 'active' : saveState.status === 'error' ? 'warn' : autoStarted && !verified ? 'active' : 'on'}
      steps={stageSteps}
      stepsTestId="outpost-steps"
      status={summary}
      statusTestId="outpost-status"
      save={{ state: saveState.status, testId: 'outpost-save' }}
      notice={verified
        ? <div data-testid="outpost-built" className={styles.built}>
            <i className="inst-lamp" data-state="done" aria-hidden="true" /> Outpost built · Clients open
            <span className={styles.builtGrant}>Grant {formatCurrency(FIRST_OUTPOST_CLIENT_GRANT, { compact: true })}</span>
            {telescopeUnlocked && <span data-testid="outpost-telescope-unlocked">Planet Hunters telescope unlocked · deploy it from Base</span>}
          </div>
        : !authenticatedField
          ? <div data-testid="outpost-account-notice" className={styles.notice}>
              <strong>Connect your account to build an outpost</strong>
              <span>This field must be saved to your signed-in Landnam account before it can unlock client contracts.</span>
            </div>
          : undefined}
      menu={{
        backLabel: leaving ? 'Saving…' : 'Back',
        onBack: requestLeave,
        backDisabled: leaving,
        backTestId: 'outpost-back',
        help: helpContent,
        cargo: cargoMenu,
        onToggleView: authenticatedField && state ? () => ref.current?.toggleView() : undefined,
        viewDisabledReason: authenticatedField ? 'The field is still loading.' : 'Connect your account to open the field.',
      }}
      minimap={<FieldMinimap title="Site map" points={mapPoints} range={mapRange} emptyLabel="Waiting for site" />}
      movement={{
        onMove: authenticatedField ? move : undefined,
        disabled: !authenticatedField || leaving || !state,
        reason: !authenticatedField
          ? 'Connect your account to build an outpost.'
          : leaving
            ? 'Saving the field before leaving…'
            : !state
              ? 'Preparing the landing site…'
              : undefined,
        note: moveNote || undefined,
      }}
      resources={{ label: 'Rover hold', items: resourceItems, used: cargoUsed, capacity: cargoCapacity, emptyLabel: 'Empty', testId: 'outpost-cargo' }}
      context={authenticatedField ? {
        anchor,
        project: projectTile,
        actions,
        status: contextStatus,
        statusTestId: 'outpost-context-status',
        markerTone,
        ariaLabel: 'Outpost actions',
      } : undefined}
    >
      {authenticatedField && <div className={styles.fieldWrap}>
        <TakeOnMount
          ref={ref}
          className={styles.fieldMount}
          adapter={adapter}
          missionId={fieldId}
          bodyId={takeonBodyForTarget(target)}
          target={target}
          rover={rover}
          startView="iso"
          requireSolarTerrain
          allowSolarFieldCreation
          recoverVerifiedOutpost={recoverVerifiedOutpost}
          zone={siteId.split(':')[2] as import('@/lib/data/mission-zone').MissionZone}
          onReady={mission => {
            setState(mission)
            setLiveStructures(ref.current?.structures() ?? [])
            setLiveRover(ref.current?.rover() ?? null)
            let stored = false
            try { stored = window.localStorage.getItem(autoKey) === '1' } catch { /* Storage is optional. */ }
            const inProgress = mission.structures.some(structure => structure.type === 'habitat-frame' || structure.type === 'habitat' || structure.type === 'solar-array')
              || (mission.rover.cargo.glass ?? 0) > 0
            // A saved resume flag only reopens automation when the field
            // actually has construction stock or progress; a fresh game on
            // the same site must not start in a missing-materials pause.
            if (inProgress || (stored && Object.keys(mission.rover.cargo).length > 0)) {
              autoStartedRef.current = true
              setAutoStarted(true)
            }
            void verifyAndPersistGate(mission)
          }}
          onSaveState={handleSaveState}
          onEvent={event => {
            if (event.type === 'mined') {
              setStatus(`${event.payload.amount} ${event.payload.resource ?? 'material'} collected.`)
              syncState()
            }
            if (event.type === 'built') {
              const type = event.payload.structure.type
              setStatus(type === 'habitat-frame'
                ? 'Foundation placed — assembling solar power…'
                : type === 'solar-array'
                  ? 'Solar array placed — powering habitat…'
                  : type === 'cache'
                    ? 'Cargo cache placed.'
                    : 'Structure placed.')
              syncState()
            }
            if (event.type === 'crafted') setStatus('Refined material added to rover cargo.')
            if (event.type === 'craftFailed') setStatus(`Refining refused: ${event.payload.reason}`)
          }}
          onError={error => setStatus(`Surface field unavailable: ${error.message}`)}
        />
      </div>}
    </RoverHud>
  </section>
}
