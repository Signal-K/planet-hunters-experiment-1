import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from 'react'
import type { RecordModel } from 'pocketbase'
import { pbShared } from '@/lib/pb'
import { pbLandnam } from '@/lib/pb-landnam'
import { casUpdateGameState } from '@/lib/sync/casSave'
import { getOutbox, isQueuedUpsert, queueUpsert } from '@/lib/offline/pbOutbox'
import { restoreInProgressRun } from '@/lib/mission-run-sync'
import { captureGameEvent } from '@/lib/posthog'
import {
  isSignInPlaceholder,
  mayOverwriteSavedRecord,
  remoteSaveIsNonEmpty,
  resolveGameStateLoad,
} from '@/lib/game-state-sync'
import { hasRealAccountSave } from '@/lib/account-save-slot'
import { stagingSaveWritesBlocked } from '@/lib/staging-account'
import type { PartialSave } from '@/lib/game-state'
import type { GameState } from '@/lib/game-types'

interface RemoteGameStateOpts {
  state: GameState
  setState: Dispatch<SetStateAction<GameState>>
  stateRef: RefObject<GameState>
  hydrated: boolean
  isPreview: boolean
  resetting: boolean
  authUserId: string | null
  landnamAuthAttempted: boolean
  normalizeAndRepair: (partial: Partial<GameState>) => GameState
  storageKey: string
  addToast: (message: string, kind?: 'warn') => void
  hadAccountStateOnAuth: MutableRefObject<boolean>
  routeLoadedState: MutableRefObject<(state: GameState) => void>
}

function gameStateFilter(userId: string): string {
  return `user = "${userId}"`
}

function responseStatus(err: unknown): number | null {
  if (typeof err === 'object' && err && 'status' in err && typeof err.status === 'number') return err.status
  return null
}

/**
 * The saved game_state row: load, create/update with compare-and-swap, the
 * offline outbox, and the launch-receipt repair. Auth and screens stay in
 * useAuthSync; this hook only moves persisted state.
 */
export function useRemoteGameState({
  state, setState, stateRef, hydrated, isPreview, resetting,
  authUserId, landnamAuthAttempted, normalizeAndRepair, storageKey,
  addToast, hadAccountStateOnAuth, routeLoadedState,
}: RemoteGameStateOpts) {
  const [backendReady, setBackendReady] = useState(false)
  const [awaitingRemoteState, setAwaitingRemoteState] = useState(false)
  const backendRecordId = useRef<string | null>(null)
  const backendLoadedFor = useRef<string | null>(null)
  // Set once a non-empty server record is adopted. While it is set, a sign-in
  // placeholder must not be written back over that record.
  const remoteSaveProtected = useRef(false)
  // The object adopted from the server. Persisting that same object would
  // replace a native save with the web-normalized copy.
  const adoptedSnapshot = useRef<GameState | null>(null)
  const skipNextRemotePersist = useRef(false)
  const lastPersistedMissionsDone = useRef<number | null>(null)
  const lastPersistedTutorial = useRef<boolean | null>(null)
  // Staging shares the production PocketBase. Tell the player once per session
  // that a play there does not reach their account.
  const stagingBlockedNotice = useRef(false)
  const addToastRef = useRef(addToast)
  addToastRef.current = addToast

  const saveRemoteState = useCallback(async (userId: string, nextState: GameState): Promise<{ wrote: boolean, existing?: PartialSave }> => {
    // Staging has no database of its own: never write the production save from
    // there unless this is a throwaway @landnam.test account. The device copy
    // still saves.
    if (stagingSaveWritesBlocked(pbShared.authStore.record?.email)) {
      if (!stagingBlockedNotice.current) {
        stagingBlockedNotice.current = true
        addToastRef.current('Staging does not save to your account. Progress stays on this device.', 'warn')
      }
      return { wrote: false }
    }
    // A known non-empty record (native or web) is never replaced by the
    // sign-in placeholder. Later real progress still writes.
    if (remoteSaveProtected.current && isSignInPlaceholder(nextState)) {
      return { wrote: false }
    }
    if (adoptedSnapshot.current) {
      if (nextState === adoptedSnapshot.current) return { wrote: false }
      adoptedSnapshot.current = null
    }
    const payload = { user: userId, state: nextState, missions_done: nextState.player.missionsDone }
    if (backendRecordId.current) {
      await casUpdateGameState(pbLandnam.collection('game_states'), backendRecordId.current, userId, nextState)
      return { wrote: true }
    }

    try {
      // Set the record's own id to the (deterministic, already-unique) userId
      // on first create, so a racing loser (two tabs/devices opening a
      // brand-new session at once) can recover without a getFirstListItem
      // lookup, which has its own race window on Fly (a just-committed row
      // can still 404 on immediate read).
      const record = await pbLandnam.collection('game_states').create({ id: userId, ...payload })
      backendRecordId.current = record.id
      return { wrote: true }
    } catch (createErr: unknown) {
      const status = responseStatus(createErr)
      if (status !== 400 && status !== 409) throw createErr
      // The unique-constraint loser isn't always a fresh concurrent create — it
      // can also be a pre-existing record from before this deterministic-id
      // scheme shipped, whose real id is NOT userId. Look it up rather than
      // assuming; a lookup miss here just means the winner's create hasn't
      // replicated yet, so rethrow and let the next periodic save retry.
      const existing = await pbLandnam.collection('game_states').getFirstListItem(`user = "${userId}"`)
      backendRecordId.current = existing.id
      const existingState = (existing.state ?? null) as PartialSave | null
      if (!mayOverwriteSavedRecord(nextState, existingState)) {
        remoteSaveProtected.current = true
        return { wrote: false, existing: existingState ?? undefined }
      }
      await casUpdateGameState(pbLandnam.collection('game_states'), existing.id, userId, nextState)
      return { wrote: true }
    }
  }, [])

  // SSL-321: the ordinary save path. A failed save goes into the persisted
  // outbox (one coalesced upsert per account), so it survives a reload or an
  // iOS kill while offline and replays on reconnect. While one is queued,
  // later saves replace it rather than racing it, so an older snapshot can
  // never land on top of a newer one.
  const persistRemoteState = useCallback(async (userId: string, nextState: GameState) => {
    if (remoteSaveProtected.current && isSignInPlaceholder(nextState)) {
      return { wrote: false }
    }
    if (adoptedSnapshot.current) {
      if (nextState === adoptedSnapshot.current) return { wrote: false }
      adoptedSnapshot.current = null
    }
    const filter = gameStateFilter(userId)
    const payload = { user: userId, state: nextState, missions_done: nextState.player.missionsDone }
    const outbox = getOutbox()
    if (!(await outbox.has(op => isQueuedUpsert(op, 'game_states', filter)))) {
      try {
        return await saveRemoteState(userId, nextState)
      } catch {
        // Offline or refused: fall through to the queue.
      }
    }
    if (remoteSaveProtected.current && isSignInPlaceholder(nextState)) {
      return { wrote: false }
    }
    await queueUpsert('game_states', filter, payload, backendRecordId.current ?? userId)
    return { wrote: true }
  }, [saveRemoteState])

  // Returning signed-in user on a new device: no local state but an active
  // PocketBase session can hydrate from the backend.
  useEffect(() => {
    if (!hydrated || isPreview) return
    const noLocalState = !authUserId || !hasRealAccountSave(storageKey, authUserId)
    if (noLocalState && pbShared.authStore.isValid) setAwaitingRemoteState(true)
  }, [authUserId, hydrated, isPreview, storageKey])

  useEffect(() => {
    if (backendReady) setAwaitingRemoteState(false)
  }, [backendReady])

  // Load remote game state on auth.
  useEffect(() => {
    if (!hydrated || isPreview || resetting || !authUserId || !landnamAuthAttempted || backendLoadedFor.current === authUserId) return
    const userId = authUserId
    let active = true

    function applyRecord(record: RecordModel) {
      backendRecordId.current = record.id
      backendLoadedFor.current = userId
      // Precedence rules (and why they exist) live in mergeRemoteState so they
      // can be unit-tested without PocketBase/React — see game-state.test.ts.
      // updatedAt (STS-635) reuses PocketBase's own `updated` autodate field
      // as the remote-side tie-breaker signal.
      const parsedUpdatedAt = typeof record.updated === 'string' ? new Date(record.updated).getTime() : NaN
      const remoteUpdatedAt = Number.isFinite(parsedUpdatedAt) ? parsedUpdatedAt : undefined
      const remoteState: PartialSave = { ...(record.state as PartialSave), updatedAt: remoteUpdatedAt }
      const decision = resolveGameStateLoad(stateRef.current, remoteState, hadAccountStateOnAuth.current)
      if (remoteSaveIsNonEmpty(remoteState)) remoteSaveProtected.current = true
      if (!decision.shouldWriteRemote) {
        skipNextRemotePersist.current = true
        adoptedSnapshot.current = decision.state
      } else {
        adoptedSnapshot.current = null
      }
      setState(decision.state)
      setBackendReady(true)
      routeLoadedState.current(decision.state)
      restoreInProgressRun({
        userId,
        getState: () => stateRef.current,
        updateState: update => setState(update),
        normalize: normalizeAndRepair,
      })
    }

    function handleLoadFailure(err: unknown) {
      if (!active) return
      if (responseStatus(err) === 404) {
        skipNextRemotePersist.current = false
        // A load is the existence check. Only after this confirmed miss may a
        // default be created; attempting create before the lookup caused an
        // avoidable 400 for returning accounts with older record ids.
        backendLoadedFor.current = userId
        setBackendReady(true)
        const decision = resolveGameStateLoad(stateRef.current, null, hadAccountStateOnAuth.current)
        if (decision.shouldCreateRemote) {
          persistRemoteState(userId, stateRef.current).then(result => {
            if (!active) return
            if (result.existing && remoteSaveIsNonEmpty(result.existing)) {
              const adopted = resolveGameStateLoad(stateRef.current, result.existing, false)
              remoteSaveProtected.current = true
              if (!adopted.shouldWriteRemote) {
                skipNextRemotePersist.current = true
                adoptedSnapshot.current = adopted.state
              }
              setState(adopted.state)
              routeLoadedState.current(adopted.state)
            }
            routeLoadedState.current(stateRef.current)
          }).catch(() => {})
        } else {
          routeLoadedState.current(stateRef.current)
        }
        return
      }
      // Network / availability error (Fly cold-start, timeout, etc.)
      // Only unblock persisting if the device already has a real local save.
      const hasLocalState = !!authUserId && hasRealAccountSave(storageKey, authUserId)
      if (hasLocalState) {
        backendLoadedFor.current = userId
        setBackendReady(true)
      }
      captureGameEvent('sync_retry_failed', {
        sync_kind: 'game_state_load',
        had_local_state: hasLocalState,
      })
    }

    pbLandnam.collection('game_states')
      .getFirstListItem(`user = "${userId}"`)
      .then(record => { if (active) applyRecord(record) })
      .catch(error => {
        if (!active) return
        if (responseStatus(error) === 404) {
          handleLoadFailure(error)
          return
        }
        // Retry with escalating backoff — Fly cold-start can take 10-15s.
        const delays = [4000, 12000, 25000]
        let attempt = 0
        function retry() {
          if (!active) return
          pbLandnam.collection('game_states')
            .getFirstListItem(`user = "${userId}"`)
            .then(record => { if (active) applyRecord(record) })
            .catch(err => {
              if (!active) return
              if (responseStatus(err) === 404) {
                handleLoadFailure(err)
                return
              }
              attempt++
              if (attempt < delays.length) {
                setTimeout(retry, delays[attempt])
              } else {
                handleLoadFailure(err)
              }
            })
        }
        setTimeout(retry, delays[0])
      })

    return () => { active = false }
  }, [authUserId, hydrated, isPreview, resetting, landnamAuthAttempted, setState, normalizeAndRepair, persistRemoteState, stateRef, storageKey])

  // Persist state to backend. Debounced 400ms for ordinary state churn, but
  // flushed immediately whenever missionsDone or tutorial changes — an
  // onboarding-stage transition must not sit in the debounce window.
  useEffect(() => {
    if (!hydrated || isPreview || resetting || !authUserId || !backendReady || backendLoadedFor.current !== authUserId) return
    if (remoteSaveProtected.current && isSignInPlaceholder(state)) return
    if (skipNextRemotePersist.current) {
      skipNextRemotePersist.current = false
      return
    }
    const isProgressionTransition = lastPersistedMissionsDone.current !== null
      && (lastPersistedMissionsDone.current !== state.player.missionsDone || lastPersistedTutorial.current !== state.tutorial)
    const delay = isProgressionTransition ? 0 : 400
    const timer = window.setTimeout(async () => {
      try {
        await persistRemoteState(authUserId, state)
        lastPersistedMissionsDone.current = state.player.missionsDone
        lastPersistedTutorial.current = state.tutorial
      } catch {
        // Neither the server nor the queue took it (storage blocked): local
        // storage remains the source of truth and the next change retries.
      }
    }, delay)
    return () => window.clearTimeout(timer)
  }, [authUserId, hydrated, isPreview, resetting, backendReady, state, persistRemoteState])

  // SSL-321: Safari has no Background Sync. The outbox replays queued saves on
  // online / visible / pageshow; this sends the latest state as the page is
  // hidden, since iOS may never run another tick, and queues it if that fails.
  useEffect(() => {
    if (isPreview || !authUserId || !backendReady || backendLoadedFor.current !== authUserId) return
    const userId = authUserId
    function onVisibility() {
      if (document.visibilityState === 'hidden' && !resetting) {
        persistRemoteState(userId, stateRef.current).catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [authUserId, backendReady, isPreview, resetting, persistRemoteState, stateRef])

  /** A new account adopts a record found by its first save, if it holds progress. */
  const adoptExistingSave = useCallback((existing: PartialSave | undefined, baseState: GameState = stateRef.current) => {
    if (!existing || !remoteSaveIsNonEmpty(existing)) return
    const adopted = resolveGameStateLoad(baseState, existing, false)
    remoteSaveProtected.current = true
    if (!adopted.shouldWriteRemote) {
      skipNextRemotePersist.current = true
      adoptedSnapshot.current = adopted.state
    }
    setState(adopted.state)
  }, [setState, stateRef])

  const markLoaded = useCallback((userId: string) => {
    skipNextRemotePersist.current = false
    backendLoadedFor.current = userId
    setBackendReady(true)
  }, [])

  /** A new auth identity clears the old record and protection state. */
  const resetRemoteIdentity = useCallback(() => {
    skipNextRemotePersist.current = false
    backendRecordId.current = null
    backendLoadedFor.current = null
    remoteSaveProtected.current = false
    adoptedSnapshot.current = null
    setBackendReady(false)
  }, [])

  /** Reset stops remote sync before deleting the account's row. */
  const resetRemoteSave = useCallback(async (userId: string | null) => {
    skipNextRemotePersist.current = true
    setBackendReady(false)
    backendLoadedFor.current = null
    remoteSaveProtected.current = false
    adoptedSnapshot.current = null
    lastPersistedMissionsDone.current = null
    lastPersistedTutorial.current = null

    let recordId = backendRecordId.current
    backendRecordId.current = null
    if (!userId) return

    // A queued save replaying after the delete would resurrect the old game.
    await getOutbox().discard(op => isQueuedUpsert(op, 'game_states', gameStateFilter(userId)))

    if (stagingSaveWritesBlocked(pbShared.authStore.record?.email)) {
      // Deleting here would erase the real account's save from the shared
      // production record. The device is already clear.
      addToastRef.current('Staging cleared this device, but your real save was not touched', 'warn')
      return
    }

    try {
      // The load can still be in flight when the player confirms reset. Find
      // the record by owner as a fallback instead of silently leaving the
      // server save behind when backendRecordId has not been populated yet.
      if (!recordId) {
        const existing = await pbLandnam.collection('game_states').getFirstListItem(`user = "${userId}"`)
        recordId = existing.id
      }
      await pbLandnam.collection('game_states').delete(recordId)
    } catch (err) {
      if (responseStatus(err) !== 404) {
        addToastRef.current('Reset cleared this device, but your saved data on the server could not be deleted', 'warn')
      }
    }
  }, [])

  const clearAwaitingRemoteState = useCallback(() => setAwaitingRemoteState(false), [])

  /** Sign-out flushes the latest save and the outbox while the token is valid. */
  const flushBeforeSignOut = useCallback(async (userId: string) => {
    if (isPreview || !backendReady || backendLoadedFor.current !== userId) return
    await persistRemoteState(userId, stateRef.current).catch(() => {})
    await getOutbox().flush()
    if (await getOutbox().has(op => isQueuedUpsert(op, 'game_states', gameStateFilter(userId)))) {
      addToastRef.current('Could not sync latest progress before sign out', 'warn')
    }
  }, [backendReady, isPreview, persistRemoteState, stateRef])

  return {
    backendReady,
    awaitingRemoteState,
    backendLoadedFor,
    remoteSaveProtected,
    saveRemoteState,
    persistRemoteState,
    adoptExistingSave,
    markLoaded,
    resetRemoteIdentity,
    resetRemoteSave,
    clearAwaitingRemoteState,
    flushBeforeSignOut,
  }
}
