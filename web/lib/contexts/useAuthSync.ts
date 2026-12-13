import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import type { RecordModel } from 'pocketbase'
import { importLegacyProgress, readLegacyProgress } from '@/lib/legacy-progress'
import { pbShared } from '@/lib/pb'
import { pbLandnam, exchangeLandnamAuth } from '@/lib/pb-landnam'
import {
  refreshSharedSession, clerkErrorMessage, clerkFinishPasswordReset, clerkFinishSignUp, clerkSignIn, clerkStartPasswordReset,
  clerkStartSignUp, ensureClerkAccount, signOutOfClerk, usesClerk,
} from '@/lib/clerk-auth'
import { casUpdateGameState } from '@/lib/sync/casSave'
import { getOutbox, isQueuedUpsert, queueUpdate, queueUpsert } from '@/lib/offline/pbOutbox'
import { dropSettledMissionRuns, isSettledMissionRun } from '@/lib/systems/MissionRunLifecycle'
import { identifyUser, captureGameEvent } from '@/lib/posthog'
import { DEFAULT_STATE, isRetiredOnboardingMission, loadState, type PartialSave } from '@/lib/game-state'
import {
  isSignInPlaceholder,
  localAccountSlotIsRealSave,
  mayOverwriteSavedRecord,
  remoteSaveIsNonEmpty,
  resolveGameStateLoad,
  type GameStateLoadDecision,
} from '@/lib/game-state-sync'
import { accountGameStateStorageKey, gameStateStorageKey } from '@/lib/game-state-storage'
import { stagingSaveWritesBlocked } from '@/lib/staging-account'
import { screenForPath } from '@/lib/offline/offlineNav'
import type { GameState } from '@/lib/game-types'
import { STARTER_BASE_PLACED, STARTER_BASE_PLOTS } from '@/lib/data/starter-base'
import { constructionUnlocks, mergeAgencyUnlocks } from '@/lib/agency/construction-translation'
import type { Toast } from '@/components/ui/ToastLayer'
import { MISSIONS, TARGETS, travelDurationMs } from '@/lib/data'
import {
  isTransientAuthFailure,
  retryTransient,
  signInGateMessage,
  waitForBackendHealth,
  WARMING_GAVE_UP,
  WARMING_STATUS,
} from '@/lib/auth-resilience'

// Refresh while active and on wake. If the downstream token expired during
// sleep, refreshSharedSession can exchange the still-live Clerk session.
// Offline failure preserves the identity; confirmed rejection may sign out.
const SESSION_REFRESH_INTERVAL_MS = 4 * 60 * 1000

/** The one game_states row per account; also the outbox coalescing key. */
function gameStateFilter(userId: string): string {
  return `user = "${userId}"`
}

function responseStatus(err: unknown): number | null {
  if (typeof err === 'object' && err && 'status' in err && typeof err.status === 'number') return err.status
  return null
}

function authErrorMessage(err: unknown, fallback: string): string {
  if (typeof err !== 'object' || !err) return fallback
  // PocketBase's SDK uses status 0 and "Something went wrong." when fetch
  // never gets an HTTP response (connection refused, offline, bad URL).
  if (responseStatus(err) === 0) return 'Could not reach the account server.'
  const data = 'data' in err ? err.data as unknown : null
  const fieldMessages: string[] = []

  if (typeof data === 'object' && data) {
    const message = 'message' in data && typeof data.message === 'string' ? data.message : null
    const fields = 'data' in data && typeof data.data === 'object' && data.data ? data.data : null
    if (fields) {
      Object.values(fields).forEach(value => {
        if (typeof value === 'object' && value && 'message' in value && typeof value.message === 'string') {
          fieldMessages.push(value.message)
        }
      })
    }
    if (fieldMessages.length > 0) return fieldMessages.join(' ')
    if (message && !/^failed$/i.test(message)) return message
  }

  if (err instanceof Error && err.message && !/^failed$/i.test(err.message)) return err.message
  const status = responseStatus(err)
  return status ? `${fallback} (${status})` : fallback
}

function isUniqueConstraintError(err: unknown): boolean {
  return /\bunique\b/i.test(authErrorMessage(err, ''))
}

function storedSharedAuth(): { token?: string; record: RecordModel | null } | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem('pocketbase_auth')
    if (!raw) return null
    const parsed = JSON.parse(raw) as { record?: RecordModel, model?: RecordModel }
    return { token: (parsed as { token?: string }).token, record: parsed.record ?? parsed.model ?? null }
  } catch {
    return null
  }
}

interface AuthSyncOpts {
  state: GameState
  setState: React.Dispatch<React.SetStateAction<GameState>>
  stateRef: React.RefObject<GameState>
  hydrated: boolean
  isPreview: boolean
  addToast: (message: string, kind?: Toast['kind']) => void
  normalizeAndRepair: (partial: Partial<GameState>) => GameState
  storageKey: string
  beforeReset: () => void
}

export function useAuthSync({
  state, setState, stateRef, hydrated, isPreview,
  addToast, normalizeAndRepair, storageKey,
  beforeReset,
}: AuthSyncOpts) {
  const router = useRouter()
  // KES-151: must start `null` on both server and client, even though a
  // signed-in device already has `pbShared.authStore.record` populated
  // synchronously by the time this module evaluates on the client (the
  // PocketBase SDK reads localStorage at construction, before React ever
  // renders). Seeding this from the authStore directly made the very first
  // client render diverge from the server-rendered (always-anonymous) HTML —
  // a full-tree hydration mismatch (React error #418). The hydration effect
  // below already re-derives the real value from `pbShared.authStore.record`
  // once `hydrated` flips true, exactly like `state` defers to `loadState()`.
  const [authUserId, setAuthUserId] = useState<string | null>(null)

  // Pre-emptive warmup ping — Fly machines stop when idle. Firing this early
  // means the machine is live by the time auth + state-load requests arrive.
  // Both backends need this: identity/auth restore below hits pbShared
  // first (KES-151), then the shared→Landnam token exchange hits pbLandnam
  // — warming only one left the other's cold start unmasked.
  useEffect(() => {
    if (isPreview) return
    pbShared.health.check().catch(() => {})
    pbLandnam.health.check().catch(() => {})
  }, [isPreview])
  const [backendReady, setBackendReady] = useState(false)
  const [awaitingRemoteState, setAwaitingRemoteState] = useState(false)
  const [authGateOpen, setAuthGateOpen] = useState(false)
  const [authGateError, setAuthGateError] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  // One attempt after hydration. Failed reads leave no receipt and retry next
  // sign-in, without polling. Stage fixtures never read the old collections.
  useEffect(() => {
    if (!hydrated || isPreview || resetting || !authUserId || !backendReady || state.player.legacyProgressImported) return
    let active = true
    readLegacyProgress(pbShared, authUserId).then(data => {
      if (!active || pbShared.authStore.record?.id !== authUserId) return
      setState(current => importLegacyProgress(current, data))
    }).catch(() => {
      if (active) captureGameEvent('legacy_import_failed', { retry: 'next_sign_in' })
    })
    return () => { active = false }
  }, [authUserId, backendReady, hydrated, isPreview, resetting, setState])

  // The gate must not decide that a returning user is anonymous until the
  // persisted PocketBase auth store has had a chance to restore. Keeping this
  // as an explicit phase prevents the sign-in sheet flashing/reopening during
  // a refresh even when a valid full-account session is already on disk.
  const [sharedAuthRestoreSettled, setSharedAuthRestoreSettled] = useState(false)
  // Whether we've finished attempting (successfully or not) to exchange the
  // shared-backend session for a native Landnam auth token. game_states/
  // mission_log calls are gated on this so they don't race an unauthenticated
  // pbLandnam client — see the exchange effect below.
  const [landnamAuthAttempted, setLandnamAuthAttempted] = useState(false)
  // Whether the exchange has actually succeeded — distinct from
  // landnamAuthAttempted, which only means "the initial attempt is done,
  // one way or the other" (so the game_states effects can proceed with
  // their own offline-tolerant fallback). landnamSynced is what's actually
  // true: does this device have a working, mirrored Landnam identity right
  // now. Drives the background re-sync loop below and the UI's "not
  // synced" indicator.
  const [landnamSynced, setLandnamSynced] = useState(false)

  const backendRecordId = useRef<string | null>(null)
  const backendLoadedFor = useRef<string | null>(null)
  // Capture this before React's normal persistence effect writes the rendered
  // DEFAULT_STATE into a freshly authenticated account slot. That automatic
  // placeholder is not a real local save and must not win over the server.
  const hadAccountStateOnAuth = useRef(false)
  // Set once a non-empty server record is adopted. While it is set, a sign-in
  // placeholder must not be written back over that record (web or native).
  const remoteSaveProtected = useRef(false)
  // Staging shares the production PocketBase. Tell the player once per session
  // that a play there does not reach their account.
  const stagingBlockedNotice = useRef(false)
  const addToastRef = useRef(addToast)
  addToastRef.current = addToast
  // The object adopted from the server. Persisting that same object would
  // replace a native save with the web-normalized copy.
  const adoptedSnapshot = useRef<GameState | null>(null)
  // The load effect finishes before this callback is recreated. Sign-in routes
  // from the record that was just adopted, not from the placeholder still in
  // stateRef.
  const routeLoadedState = useRef<(state: GameState) => void>(() => {})
  // Kept in sync with authUserId's deferred-to-mount initialization above.
  const knownAuthRecordId = useRef<string | null>(null)
  // The URL can be rewritten from a saved screen while auth exchange and
  // remote-state loading are still in flight. Keep the destination the player
  // opened before credentials resolve, so auth restoration cannot replace it.
  const authEntryPath = useRef<string | null>(null)
  const landnamAuthAttemptedFor = useRef<string | null>(null)
  const landnamRetryDelay = useRef(60_000)
  const landnamRetryInFlight = useRef(false)
  const authGateDismissed = useRef(false)
  const skipNextRemotePersist = useRef(false)
  const lastPersistedMissionsDone = useRef<number | null>(null)
  const lastPersistedTutorial = useRef<boolean | null>(null)
  const resettingRef = useRef(false)
  resettingRef.current = resetting
  const localStateKey = gameStateStorageKey(storageKey, authUserId)

  useEffect(() => {
    if (!hydrated || isPreview) {
      if (isPreview) setSharedAuthRestoreSettled(true)
      return
    }
    let active = true
    const stored = storedSharedAuth()
    if (!pbShared.authStore.record && stored?.token && stored.record) {
      pbShared.authStore.save(stored.token, stored.record)
    }
    const record = pbShared.authStore.record ?? stored?.record
    if (!record?.id) {
      void refreshSharedSession().catch(() => {}).finally(() => { if (active) setSharedAuthRestoreSettled(true) })
      return () => { active = false }
    }
    // Seed the identity before authRefresh(). That call saves the store and
    // fires onChange. If this ref is still null, onChange treats the refresh
    // as a new sign-in and clears landnamSynced, so the Hub sticks on
    // NOT SYNCED after a cold start even though the exchange already worked.
    knownAuthRecordId.current = record.id
    hadAccountStateOnAuth.current = localAccountSlotIsRealSave(localStorage.getItem(accountGameStateStorageKey(storageKey, record.id)))
    if (record.id !== authUserId) {
      setAuthUserId(record.id)
    }
    // A token restored from storage may already be past its client-decoded
    // exp (or close enough that it will lapse before the periodic refresh
    // below gets a chance to run) — give it one immediate renewal attempt
    // before letting the gate-open effect decide whether this is a returning,
    // signed-in player. Only settle (and thus only risk opening the gate)
    // once this has resolved either way.
    const refreshingToken = pbShared.authStore.token
    refreshSharedSession()
      .catch((err: unknown) => {
        // A revoked or otherwise server-invalid shared token cannot exchange
        // into Landnam auth. Keeping the stale record around made the Hub look
        // signed in while its background requests repeatedly emitted 401s.
        if (active && responseStatus(err) === 401 && pbShared.authStore.token === refreshingToken) {
          pbShared.authStore.clear()
          pbLandnam.authStore.clear()
          setAuthUserId(null)
        }
      })
      .finally(() => { if (active) setSharedAuthRestoreSettled(true) })
    return () => { active = false }
  }, [authUserId, hydrated, isPreview])

  // Keep the shared-backend session alive for the whole time the player is
  // actually here — without this, isValid's client-side exp check inevitably
  // trips mid-session (see SESSION_REFRESH_INTERVAL_MS above) and the player
  // gets bounced to "Welcome Back" despite a token sitting unused in
  // localStorage the entire time. Runs on a timer plus immediately whenever
  // the tab regains focus (the case most likely to find a token that expired
  // while the tab was backgrounded/asleep).
  useEffect(() => {
    if (isPreview || !authUserId) return

    let active = true
    async function refresh() {
      if (!active || !pbShared.authStore.token) return
      const refreshingToken = pbShared.authStore.token
      try {
        await refreshSharedSession()
      } catch (error) {
        // Only a confirmed rejection of this same session can sign it out.
        // Network failure leaves local play and the stored identity intact.
        if (active && responseStatus(error) === 401 && pbShared.authStore.token === refreshingToken) {
          pbShared.authStore.clear()
          pbLandnam.authStore.clear()
          setAuthUserId(null)
          setAuthGateOpen(true)
        }
      }
    }

    const timer = window.setInterval(refresh, SESSION_REFRESH_INTERVAL_MS)
    function onVisibilityChange() {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [authUserId, isPreview])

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
      // The unique-constraint loser isn't always a fresh concurrent create —
      // it can also be a pre-existing record from before this deterministic-
      // id scheme shipped, whose real id is NOT userId. Look it up rather
      // than assuming; a lookup miss here just means the winner's create
      // hasn't replicated yet, so rethrow and let the next periodic save
      // retry instead of writing to a record id that doesn't exist.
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
  // never land on top of a newer one. Resolves once the state is either on
  // the server or stored in the queue. A refused placeholder write is not
  // queued: replaying it would still replace a native save.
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

  const markFirstOutpostPlaced = useCallback(async (): Promise<boolean> => {
    const userId = authUserId
    if (!userId || !backendReady || isPreview || pbLandnam.authStore.record?.id !== userId) return false
    const filter = gameStateFilter(userId)
    const outbox = getOutbox()
    await outbox.flush()
    if (await outbox.has(op => isQueuedUpsert(op, 'game_states', filter))) return false
    const current = stateRef.current
    const placedAt = current.player.firstOutpostPlacedAt ?? Date.now()
    const nextState = { ...current, player: { ...current.player, firstOutpostPlacedAt: placedAt } }
    try {
      const result = await saveRemoteState(userId, nextState)
      if (!result.wrote || pbLandnam.authStore.record?.id !== userId) return false
      const record = await pbLandnam.collection('game_states').getFirstListItem(filter)
      const savedState = record.state as PartialSave | null
      const savedPlayer = savedState?.player as { firstOutpostPlacedAt?: number } | undefined
      if (savedPlayer?.firstOutpostPlacedAt !== placedAt) return false
      setState(previous => ({ ...previous, player: { ...previous.player, firstOutpostPlacedAt: placedAt } }))
      return true
    } catch {
      return false
    }
  }, [authUserId, backendReady, isPreview, saveRemoteState, setState, stateRef])

  // Track auth identity changes. authRefresh() (called by the session-keepalive
  // effect above) also routes through authStore.save() and therefore fires
  // this same onChange on every renewal — for the same record id, that's not
  // an identity change, just a new token, so it must not reset the backend/
  // landnam-sync state machinery on every refresh tick (that would repeatedly
  // re-trigger the game_states load and landnam-auth exchange effects, and
  // flash "NOT SYNCED" every few minutes, for no actual change).
  useEffect(() => pbShared.authStore.onChange((_token, record) => {
    const previousUserId = knownAuthRecordId.current
    if (record?.id && record.id === knownAuthRecordId.current) {
      setAuthUserId(record.id)
      return
    }
    knownAuthRecordId.current = record?.id ?? null
    backendRecordId.current = null
    backendLoadedFor.current = null
    remoteSaveProtected.current = false
    adoptedSnapshot.current = null
    landnamAuthAttemptedFor.current = null
    landnamRetryDelay.current = 60_000
    setBackendReady(false)
    setLandnamAuthAttempted(false)
    setLandnamSynced(false)
    if (record?.id && record.id !== previousUserId) {
      // Sign-in/account creation may happen after the provider hydrated the
      // guest/legacy slot. Never let that state become the new account's
      // first save while remote sync is warming up (KES-324).
      hadAccountStateOnAuth.current = localAccountSlotIsRealSave(localStorage.getItem(accountGameStateStorageKey(storageKey, record.id)))
      localStorage.removeItem(storageKey)
      setState(loadState(accountGameStateStorageKey(storageKey, record.id)))
    }
    if (!record) pbLandnam.authStore.clear()
    setAuthUserId(record?.id ?? null)
    if (record?.id) identifyUser(record.id, record.email ? { email: record.email } : undefined)
  }), [])

  // Exchange the shared-backend session for a native Landnam auth token.
  // pbLandnam never otherwise sees the shared session (players authenticate
  // against pbShared, not pbLandnam), so without this exchange, requests to
  // Landnam's own PocketBase carry no @request.auth and ownership-gated
  // collections (game_states, mission_log) can't be used. Retries with
  // backoff to survive Fly cold starts; on exhausted retries we still mark
  // the attempt done so the game_states load/persist effects below proceed
  // and fall back to their own existing offline-tolerant handling (their
  // calls will simply fail authorization and be treated like any other
  // network/availability error). Unlike landnamAuthAttempted, landnamSynced
  // stays false on failure — the background re-sync effect below picks up
  // from there instead of giving up permanently for this session.
  useEffect(() => {
    if (isPreview || !authUserId) return
    if (landnamAuthAttemptedFor.current === authUserId) return
    if (!pbShared.authStore.isValid || !pbShared.authStore.token) return
    if (pbLandnam.authStore.isValid && pbLandnam.authStore.record?.id === authUserId) {
      landnamAuthAttemptedFor.current = authUserId
      setLandnamAuthAttempted(true)
      setLandnamSynced(true)
      return
    }

    let active = true
    const sharedToken = pbShared.authStore.token
    const delays = [1000, 3000, 5000]

    function finish(success: boolean) {
      if (!active) return
      landnamAuthAttemptedFor.current = authUserId
      setLandnamAuthAttempted(true)
      setLandnamSynced(success)
      if (!success) {
        addToast('Offline mode — progress saved on this device only', 'warn')
        // This is the exhausted-retry-ladder path: exchangeLandnamAuth kept
        // failing (Fly cold start taking longer than ~9s, or a real outage)
        // and the failure is swallowed into a toast + local-only fallback
        // rather than thrown, so capture_exceptions never sees it.
        captureGameEvent('sync_retry_failed', {
          sync_kind: 'landnam_auth_exchange',
          attempts: delays.length + 1,
        })
      }
    }

    function attempt(delayIndex: number) {
      exchangeLandnamAuth(sharedToken)
        .then(({ token, record }) => {
        if (!active) return
        pbLandnam.authStore.save(token, record)
        // Writes queued before the session existed were held back; send them now.
        void getOutbox().flush()
        finish(true)
        })
        .catch(() => {
          if (!active) return
          if (delayIndex < delays.length) {
            setTimeout(() => attempt(delayIndex + 1), delays[delayIndex])
          } else {
            finish(false)
          }
        })
    }
    attempt(0)

    return () => { active = false }
  }, [addToast, authUserId, isPreview, saveRemoteState, stateRef, storageKey])

  // Background re-sync: the initial ladder above gives up after ~9s of
  // retries (covers a Fly cold start, not much more). Without this, a
  // slower cold start, a brief network blip, or the backend restarting
  // mid-session permanently strands the device in local-only mode for the
  // rest of the tab's life — there was previously no further attempt even
  // after the backend recovered (this is exactly how a stray
  // shared-backend guest account with no matching Landnam row happens).
  // Runs a slow backstop (starts at 60s, doubles up to a 10min cap on
  // repeated failure, resets on success) plus an immediate retry whenever
  // the tab regains focus.
  useEffect(() => {
    if (isPreview || !authUserId || landnamSynced) return
    if (!landnamAuthAttempted) return // let the initial ladder above finish first
    if (!pbShared.authStore.isValid || !pbShared.authStore.token) return

    let active = true
    let timer: ReturnType<typeof setTimeout> | null = null

    async function retry() {
      if (!active || landnamRetryInFlight.current) return
      landnamRetryInFlight.current = true
      try {
        const { token, record } = await exchangeLandnamAuth(pbShared.authStore.token!)
        if (!active) return
        pbLandnam.authStore.save(token, record)
        landnamRetryDelay.current = 60_000
        setLandnamSynced(true)
      } catch {
        if (!active) return
        landnamRetryDelay.current = Math.min(landnamRetryDelay.current * 2, 600_000)
        schedule()
      } finally {
        landnamRetryInFlight.current = false
      }
    }

    function schedule() {
      if (timer) clearTimeout(timer)
      timer = setTimeout(retry, landnamRetryDelay.current)
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') retry()
    }

    schedule()
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      active = false
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [authUserId, isPreview, landnamAuthAttempted, landnamSynced])

  // Returning signed-in user on a new device: no local state but an active
  // PocketBase session can hydrate from the backend.
  useEffect(() => {
    if (!hydrated || isPreview) return
    const noLocalState = !localAccountSlotIsRealSave(localStorage.getItem(localStateKey))
    if (noLocalState && pbShared.authStore.isValid) setAwaitingRemoteState(true)
  }, [hydrated, isPreview, localStateKey])

  // Clear awaitingRemoteState once backend load completes
  useEffect(() => {
    if (backendReady) setAwaitingRemoteState(false)
  }, [backendReady])

  // Accounts are required. A brand-new user without a persisted PocketBase
  // session must authenticate before gameplay becomes reachable.
  useEffect(() => {
    if (!hydrated || isPreview || !sharedAuthRestoreSettled) return
    if (authGateDismissed.current) return
    if (pbShared.authStore.isValid || pbShared.authStore.record?.id) return
    setAuthGateOpen(true)
  }, [hydrated, isPreview, sharedAuthRestoreSettled])

  // If session restoration succeeds after the gate was
  // opened, close it. This can happen on route bridges and fast local loads
  // where the "brand-new user" check wins the race by a render.
  useEffect(() => {
    if (authUserId) setAuthGateOpen(false)
  }, [authUserId])

  // `landnam-account-credentials` was used by a retired email-only flow to
  // retain a plaintext password. Remove it on sight; PocketBase's persisted
  // auth token is the sole returning-session mechanism.
  useEffect(() => {
    if (isPreview) return
    localStorage.removeItem('landnam-account-credentials')
  }, [isPreview])

  // Load remote game state on auth
  useEffect(() => {
    if (!hydrated || isPreview || resetting || !authUserId || !landnamAuthAttempted || backendLoadedFor.current === authUserId) return
    let active = true

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    function restoreInProgressRun() {
      // `mission_runs` is the lifecycle receipt written at launch. Older
      // game-state rows can lose activeMission during an equal-stage merge,
      // so use the receipt to repair the resumable marker before the player
      // sees a false "Launch Ready" state on Earth Base.
      // A collected run must not be reattached: the receipt can still say
      // in_progress when the completion write has not landed yet.
      const markedComplete = new Set<string>()
      pbLandnam.collection('mission_runs')
        .getFirstListItem(`user = "${authUserId}" && status = "in_progress"`, { sort: '-launched_at' })
        .then(run => {
          const missionId = typeof run.mission_id === 'string' ? run.mission_id : null
          const targetId = typeof run.target_id === 'string' ? run.target_id : null
          const mission = missionId ? MISSIONS.find(candidate => candidate.id === missionId) : undefined
          const target = targetId ? TARGETS.find(candidate => candidate.id === targetId) : undefined
          // SSL-553: a receipt that can never be resumed (no ids, a retired
          // onboarding mission, or a contract no longer in the catalog or the
          // player's daily pool) used to stay in_progress forever while the
          // save said activeMission = null. Close it instead of skipping it.
          // A scrubbed run's receipt is closed, never reattached.
          if ((stateRef.current.player.scrubbedRuns ?? []).includes(run.id)) {
            queueUpdate('mission_runs', run.id, { status: 'abandoned', completed_at: new Date().toISOString() })
            return
          }
          const pooled = !!missionId && (stateRef.current.player.dailyClientPool?.missions ?? []).some(m => m.id === missionId)
          if (!missionId || !targetId || !target || (!mission && !pooled) || isRetiredOnboardingMission(missionId)) {
            queueUpdate('mission_runs', run.id, { status: 'abandoned', completed_at: new Date().toISOString() })
            return
          }
          const launchedAt = typeof run.launched_at === 'string' ? new Date(run.launched_at).getTime() : NaN
          const phase = run.phase === 'survey'
            ? 'mining'
            : ['transit', 'landing', 'mining', 'delivery', 'debrief'].includes(run.phase)
            ? run.phase as NonNullable<GameState['player']['missionPhase']>
            : 'transit'
          setState(current => {
            const transitStartedAt = Number.isFinite(launchedAt) ? launchedAt : null
            if (isSettledMissionRun(current.player, {
              runId: run.id,
              missionId,
              targetId,
              launchedAt: transitStartedAt,
            })) {
              if (!markedComplete.has(run.id)) {
                markedComplete.add(run.id)
                queueUpdate('mission_runs', run.id, {
                  status: 'completed',
                  phase: 'debrief',
                  completed_at: new Date().toISOString(),
                })
              }
              return dropSettledMissionRuns(current)
            }
            // A receipt may arrive while the player is choosing a new flight.
            // Do not attach an older run over that preparation and clear its staged rocket.
            if (current.player.activeMission || ['targets', 'rocket-buy', 'fab'].includes(current.screen)) return current
            const arrivalAt = phase === 'transit' && target && transitStartedAt !== null
              ? transitStartedAt + (current.player.explorationUnlocked ? travelDurationMs(target, 42 * 1000) : 18_000)
              : null
            const label = `${mission?.title ?? 'Active mission'} → ${target?.name ?? targetId}`
            return normalizeAndRepair({
              ...current,
              missionId,
              targetId,
              player: {
                ...current.player,
                activeMission: { id: missionId, label },
                missionRunId: run.id,
                missionStartedAt: transitStartedAt,
                missionPhase: phase,
                pendingLaunch: false,
                pendingRocketId: undefined,
                transitStartedAt,
                arrivalAt,
              },
            })
          })
        })
        .catch(() => {})
    }

    function applyRecord(record: any) {
      backendRecordId.current = record.id
      backendLoadedFor.current = authUserId!
      // Precedence rules (and why they exist) live in mergeRemoteState so they
      // can be unit-tested without PocketBase/React — see game-state.test.ts.
      // updatedAt (STS-635) reuses PocketBase's own `updated` autodate field
      // (set automatically on every write to this record) as the remote-side
      // tie-breaker signal, rather than adding a duplicate custom field —
      // record.updated is a string like "2026-07-31 12:00:00.000Z".
      const parsedUpdatedAt = typeof record.updated === 'string' ? new Date(record.updated).getTime() : NaN
      const remoteUpdatedAt = Number.isFinite(parsedUpdatedAt) ? parsedUpdatedAt : undefined
      const remoteState: PartialSave = { ...(record.state as PartialSave), updatedAt: remoteUpdatedAt }
      const decision: GameStateLoadDecision = resolveGameStateLoad(stateRef.current, remoteState, hadAccountStateOnAuth.current)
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
      restoreInProgressRun()
    }

    function handleLoadFailure(err: unknown) {
      if (!active) return
      if (typeof err === 'object' && err && 'status' in err && (err as { status: number }).status === 404) {
        // A load is the existence check. Only after this confirmed miss may a
        // default be created; attempting create before the lookup caused an
        // avoidable 400 for returning accounts with older record ids.
        backendLoadedFor.current = authUserId!
        setBackendReady(true)
        const decision = resolveGameStateLoad(stateRef.current, null, hadAccountStateOnAuth.current)
        if (decision.shouldCreateRemote) {
          persistRemoteState(authUserId!, stateRef.current).then(result => {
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
              return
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
      // The sign-in placeholder is written into the account slot before this
      // fetch returns, and treating that string as a save overwrites a native
      // or web record with the uninitialized map state and no buildings.
      const hasLocalState = localAccountSlotIsRealSave(localStorage.getItem(localStateKey))
      if (hasLocalState) {
        backendLoadedFor.current = authUserId!
        setBackendReady(true)
      }
      // Devices with no local state remain in awaitingRemoteState so the user
      // sees a loading indicator rather than playing from empty state.
      // The retry ladder above exhausts silently either way — capture it so
      // "stuck on loading indicator" / "started from blank state" reports can
      // be correlated with real backend unavailability instead of guessed at.
      captureGameEvent('sync_retry_failed', {
        sync_kind: 'game_state_load',
        had_local_state: hasLocalState,
      })
    }

    pbLandnam.collection('game_states')
      .getFirstListItem(`user = "${authUserId}"`)
      .then(record => { if (active) applyRecord(record) })
      .catch(error => {
        if (!active) return
        if (responseStatus(error) === 404) {
          handleLoadFailure(error)
          return
        }
        // Retry with escalating backoff — Fly cold-start can take 10-15s
        const delays = [4000, 12000, 25000]
        let attempt = 0
        function retry() {
          if (!active) return
          pbLandnam.collection('game_states')
            .getFirstListItem(`user = "${authUserId}"`)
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
  }, [authUserId, hydrated, isPreview, resetting, landnamAuthAttempted, setState, normalizeAndRepair, persistRemoteState, stateRef, localStateKey])

  // Persist state to backend. Debounced 400ms for ordinary state churn, but
  // flushed immediately (0ms) whenever missionsDone or tutorial changes — an
  // onboarding-stage transition (M1/M2/M3 debrief) must not sit in the
  // debounce window, since a refresh in that window lets a stale remote
  // record regress the player back onto an earlier onboarding stage (see the
  // monotonic guard in applyRecord above, which is the second line of
  // defense if this flush is ever missed, e.g. offline at the exact moment).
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
      if (document.visibilityState === 'hidden' && !resettingRef.current) {
        persistRemoteState(userId, stateRef.current).catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [authUserId, backendReady, isPreview, persistRemoteState, stateRef])

  // Auth restoration adopts the save without choosing a new screen. The
  // route the player opened remains authoritative; only the retired intro
  // URL is migrated to the current map-first entry point.
  const preserveRequestedRoute = useCallback((next?: GameState, pathOverride?: string) => {
    const current = next ?? stateRef.current
    const requestedPath = pathOverride ?? authEntryPath.current ?? window.location.pathname
    // Cursor's live-follow route is an explicit development destination. Auth
    // restoration may merge the real account state, but it must not replace
    // that route or the preview appears to disconnect after every
    // refresh/container restart.
    const followsEditor = process.env.NODE_ENV !== 'production'
      && (new URLSearchParams(window.location.search).get('follow') === '1'
        || window.localStorage.getItem('dev-follow') === '1')
    if (followsEditor) return
    // The placeholder is not the account. Wait until the server record is
    // adopted or confirmed missing, and never let a stale placeholder steer
    // the URL after a native/web save has already been protected.
    if (isSignInPlaceholder(current) && (remoteSaveProtected.current || backendLoadedFor.current !== authUserId)) return
    // /game/intro is a legacy link. The new first-run destination is the
    // solar-system map, while the Orionids handoff keeps its own landing.
    if (requestedPath === '/game/intro' && window.sessionStorage.getItem('landnam-entry') !== 'orionids') {
      if (current.screen !== 'missions') setState(s => ({ ...s, screen: 'missions' }))
      router.replace('/game/missions')
      if (authUserId && backendLoadedFor.current === authUserId) authEntryPath.current = null
      return
    }
    const requestedScreen = screenForPath(requestedPath)
    if (requestedScreen) {
      const missionSetupInProgress = requestedScreen === 'missions'
        && ['targets', 'rocket-buy', 'fab'].includes(current.screen)
        && !!current.missionId
        && !!current.targetId
      if (!missionSetupInProgress && current.screen !== requestedScreen) {
        setState(s => ({ ...s, screen: requestedScreen }))
      }
    }
    // Provision the standard starting pad during first-run hydration without
    // changing the player's requested destination.
    if (current.player.placed.length === 0 && !current.player.explorationUnlocked) {
      setState(s => ({
        ...s,
        player: {
          ...s.player,
          placed: [...STARTER_BASE_PLACED],
          placementPlots: { ...STARTER_BASE_PLOTS },
          agencyUnlocks: mergeAgencyUnlocks(s.player.agencyUnlocks, constructionUnlocks({ ...s.player, placed: [...STARTER_BASE_PLACED] })),
          explorationUnlocked: false,
        },
      }))
    }
    if (authUserId && backendLoadedFor.current === authUserId) authEntryPath.current = null
  }, [authUserId, router, setState, stateRef])
  routeLoadedState.current = preserveRequestedRoute

  const noteWarming = useCallback(() => setAuthGateError(WARMING_STATUS), [])

  const openSession = useCallback(async (userId: string) => {
    // Claim the exchange before the background effect starts, so a cold
    // retry here is the one that marks the Hub synced.
    landnamAuthAttemptedFor.current = userId
    setLandnamAuthAttempted(true)
    const { token, record: landnamRecord } = await retryTransient(
      () => exchangeLandnamAuth(pbShared.authStore.token),
      { onWait: noteWarming },
    )
    pbLandnam.authStore.save(token, landnamRecord)
    setLandnamSynced(true)
  }, [noteWarming])

  const signInFromGate = useCallback(async (email: string, password: string) => {
    const requestedPath = window.location.pathname
    authEntryPath.current = requestedPath
    setAuthGateError(null)
    try {
      await waitForBackendHealth(() => pbShared.health.check(), { onWait: noteWarming })
      await waitForBackendHealth(() => pbLandnam.health.check(), { onWait: noteWarming })
      setAuthGateError(null)
      let userId: string
      if (usesClerk(email)) {
        await retryTransient(() => ensureClerkAccount(email), { onWait: noteWarming })
        userId = (await clerkSignIn(email, password)).record.id
      } else {
        const authResult = await retryTransient(
          () => pbShared.collection('users').authWithPassword(email, password),
          { onWait: noteWarming },
        )
        userId = authResult.record.id
      }
      await openSession(userId)
      setAuthGateOpen(false)
      preserveRequestedRoute(undefined, requestedPath)
    } catch (e) {
      authEntryPath.current = null
      const msg = clerkErrorMessage(e) ?? signInGateMessage(authErrorMessage(e, 'Sign in failed'), e)
      setAuthGateError(msg)
      throw new Error(msg)
    }
  }, [preserveRequestedRoute, noteWarming, openSession])

  // Set while a Clerk reset code is out, so the confirm step uses it rather
  // than a PocketBase reset-link token.
  const clerkResetPending = useRef(false)

  const requestPasswordResetFromGate = useCallback(async (email: string): Promise<'code' | void> => {
    setAuthGateError(null)
    try {
      await waitForBackendHealth(() => pbShared.health.check(), { onWait: noteWarming })
      if (usesClerk(email)) {
        await retryTransient(() => ensureClerkAccount(email), { onWait: noteWarming })
        await clerkStartPasswordReset(email)
        clerkResetPending.current = true
        return 'code'
      }
      await retryTransient(
        () => pbShared.collection('users').requestPasswordReset(email),
        { onWait: noteWarming },
      )
    } catch (e) {
      const msg = clerkErrorMessage(e) ?? (isTransientAuthFailure(e)
        ? WARMING_GAVE_UP
        : authErrorMessage(e, 'Unable to request a password reset. Try again in a moment.'))
      setAuthGateError(msg)
      throw new Error(msg)
    }
  }, [noteWarming])

  const confirmPasswordResetFromGate = useCallback(async (tokenOrCode: string, password: string) => {
    setAuthGateError(null)
    if (clerkResetPending.current) {
      try {
        await waitForBackendHealth(() => pbLandnam.health.check(), { onWait: noteWarming })
        const { record } = await clerkFinishPasswordReset(tokenOrCode, password)
        clerkResetPending.current = false
        await openSession(record.id)
        setAuthGateOpen(false)
        preserveRequestedRoute()
      } catch (e) {
        const msg = clerkErrorMessage(e) ?? (isTransientAuthFailure(e) ? WARMING_GAVE_UP : 'Could not set the new password. Try again.')
        setAuthGateError(msg)
        throw new Error(msg)
      }
      return
    }
    const token = tokenOrCode
    try {
      await waitForBackendHealth(() => pbShared.health.check(), { onWait: noteWarming })
      await retryTransient(
        () => pbShared.collection('users').confirmPasswordReset(token, password, password),
        { onWait: noteWarming },
      )
    } catch (e) {
      const msg = isTransientAuthFailure(e)
        ? WARMING_GAVE_UP
        : 'That reset link has expired or was already used. Request a new one from Sign In.'
      setAuthGateError(msg)
      throw new Error(msg)
    }
  }, [preserveRequestedRoute, noteWarming, openSession])

  // Everything a brand-new account needs once its shared auth exists.
  const finishNewAccount = useCallback(async (userId: string) => {
    // Brand-new account: discard any local guest/dev state so the player
    // starts at the solar-system map with the scanning satellite objective.
    localStorage.removeItem(storageKey)
    localStorage.removeItem(accountGameStateStorageKey(storageKey, userId))
    setState(DEFAULT_STATE)
    // Exchange for a native Landnam auth token before touching game_states —
    // ownership rules require @request.auth to be populated (see
    // pb-landnam.ts / landnam_auth.go), and this synchronous flow can't
    // wait for the background exchange effect to catch up.
    await openSession(userId)
    // Create the Landnam game_states record synchronously here, before the
    // gate closes — otherwise it only exists once the debounced persist
    // effect fires, and closing the tab before then leaves no record at all.
    const saved = await retryTransient(
      () => saveRemoteState(userId, DEFAULT_STATE),
      { onWait: noteWarming },
    )
    backendLoadedFor.current = userId
    if (saved.existing && remoteSaveIsNonEmpty(saved.existing)) {
      const adopted = resolveGameStateLoad(DEFAULT_STATE, saved.existing, false)
      remoteSaveProtected.current = true
      if (!adopted.shouldWriteRemote) {
        skipNextRemotePersist.current = true
        adoptedSnapshot.current = adopted.state
      }
      setState(adopted.state)
    }
    setBackendReady(true)
    setAuthGateError(null)
    setAuthGateOpen(false)
  }, [noteWarming, openSession, saveRemoteState, setState, storageKey])

  const createAccountMessage = (e: unknown) => clerkErrorMessage(e) ?? (isUniqueConstraintError(e)
    ? 'An account already exists for this email. Use Sign In.'
    : isTransientAuthFailure(e)
      ? WARMING_GAVE_UP
      : authErrorMessage(e, 'Account creation failed'))

  /** Resolves 'verify' when Clerk has emailed a code to finish sign-up. */
  const createAccountFromGate = useCallback(async (email: string, password: string): Promise<'verify' | void> => {
    setAuthGateError(null)
    try {
      await waitForBackendHealth(() => pbShared.health.check(), { onWait: noteWarming })
      await waitForBackendHealth(() => pbLandnam.health.check(), { onWait: noteWarming })
      setAuthGateError(null)
      if (usesClerk(email)) {
        // An existing pre-Clerk account moves into Clerk first, so Clerk
        // answers "already exists" instead of making a second account.
        await retryTransient(() => ensureClerkAccount(email), { onWait: noteWarming })
        await clerkStartSignUp(email, password)
        return 'verify'
      }
      // A timed-out create can still commit on the server. Only then is a
      // following unique-constraint a reason to sign in with this password,
      // rather than telling the player the email is taken.
      let createInterrupted = false
      try {
        await retryTransient(
          () => pbShared.collection('users').create({ email, password, passwordConfirm: password, name: '' }),
          { onWait: () => { createInterrupted = true; noteWarming() } },
        )
      } catch (e) {
        if (!(isUniqueConstraintError(e) && createInterrupted)) throw e
      }
      const authResult = await retryTransient(
        () => pbShared.collection('users').authWithPassword(email, password),
        { onWait: noteWarming },
      )
      await finishNewAccount(authResult.record.id)
    } catch (e) {
      const msg = createAccountMessage(e)
      setAuthGateError(msg)
      throw new Error(msg)
    }
  }, [finishNewAccount, noteWarming])

  const verifyAccountFromGate = useCallback(async (code: string) => {
    setAuthGateError(null)
    try {
      const { record } = await clerkFinishSignUp(code)
      await finishNewAccount(record.id)
    } catch (e) {
      const msg = createAccountMessage(e)
      setAuthGateError(msg)
      throw new Error(msg)
    }
  }, [finishNewAccount])

  const resetGame = useCallback(async (defaultState: GameState) => {
    beforeReset()
    skipNextRemotePersist.current = true
    setResetting(true)
    setState(defaultState)
    localStorage.removeItem(localStateKey)
    localStorage.removeItem(storageKey)

    // Stand the remote-sync machinery back down before touching the record.
    // backendReady / backendLoadedFor used to survive a reset, so the persist
    // effect below still considered itself live and re-wrote DEFAULT_STATE to
    // the backend on its next 400ms tick — racing, and usually beating, the
    // delete we're about to issue. The net effect was a "reset" that left a
    // full remote row behind carrying default state, which then re-hydrated
    // the next session instead of the account starting genuinely clean.
    setBackendReady(false)
    backendLoadedFor.current = null
    remoteSaveProtected.current = false
    adoptedSnapshot.current = null
    lastPersistedMissionsDone.current = null
    lastPersistedTutorial.current = null

    let recordId = backendRecordId.current
    backendRecordId.current = null
    if (!authUserId) {
      setResetting(false)
      return
    }

    // A queued save replaying after the delete would resurrect the old game.
    await getOutbox().discard(op => isQueuedUpsert(op, 'game_states', gameStateFilter(authUserId)))

    if (stagingSaveWritesBlocked(pbShared.authStore.record?.email)) {
      // Deleting here would erase the real account's save from the shared
      // production record. The device is already clear.
      addToast('Staging cleared this device, but your real save was not touched', 'warn')
      setResetting(false)
      return
    }

    try {
      // The load can still be in flight when the player confirms reset. Find
      // the record by owner as a fallback instead of silently leaving the
      // server save behind when backendRecordId has not been populated yet.
      if (!recordId) {
        const existing = await pbLandnam.collection('game_states').getFirstListItem(`user = "${authUserId}"`)
        recordId = existing.id
      }
      await pbLandnam.collection('game_states').delete(recordId)
    } catch (err) {
      // Previously `.catch(() => {})`. A silently-swallowed failure here is
      // exactly how a reset appears to work while the server copy survives —
      // the player is told nothing and cannot tell local from remote state.
      if (responseStatus(err) !== 404) {
        addToast('Reset cleared this device, but your saved data on the server could not be deleted', 'warn')
      }
    } finally {
      setResetting(false)
    }
  }, [addToast, authUserId, beforeReset, setState, localStateKey, storageKey])

  const signOut = useCallback(async () => {
    const signedOutUserId = authUserId
    const shouldFlush = signedOutUserId
      && backendReady
      && backendLoadedFor.current === signedOutUserId
      && !isPreview

    if (shouldFlush) {
      // Latest state first (queued if offline), then drain the queue while
      // this account's token is still valid.
      await persistRemoteState(signedOutUserId, stateRef.current).catch(() => {})
      await getOutbox().flush()
      if (await getOutbox().has(op => isQueuedUpsert(op, 'game_states', gameStateFilter(signedOutUserId)))) {
        addToast('Could not sync latest progress before sign out', 'warn')
      }
    }

    pbShared.authStore.clear()
    pbLandnam.authStore.clear()
    void signOutOfClerk()
    localStorage.removeItem('landnam-account-credentials')
    localStorage.removeItem(storageKey)
    if (signedOutUserId) localStorage.removeItem(accountGameStateStorageKey(storageKey, signedOutUserId))
    setState(DEFAULT_STATE)
    setAwaitingRemoteState(false)
    setAuthGateError(null)
    authGateDismissed.current = false
    if (!isPreview) setAuthGateOpen(true)
  }, [addToast, authUserId, backendReady, isPreview, persistRemoteState, setState, stateRef, storageKey])

  return {
    authUserId, backendReady, markFirstOutpostPlaced,
    landnamSynced,
    // Signed in but the account's save is not loaded (or confirmed missing)
    // yet. The effect-driven flag alone is set one render after hydration and
    // only when a shared session already existed at that moment, so a fresh
    // device briefly looked like a brand-new player and the Hub sent it to the
    // "Choose where to build" intro over a save with missions on it.
    awaitingRemoteState: awaitingRemoteState || (!isPreview && !!authUserId && !backendReady),
    authGateOpen, authGateError, signInFromGate, requestPasswordResetFromGate, confirmPasswordResetFromGate, createAccountFromGate, verifyAccountFromGate,
    resetGame, signOut,
  }
}
