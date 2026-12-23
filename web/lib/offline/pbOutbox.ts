// SSL-321: the app-wide outbox, wired to Landnam's PocketBase. Call
// `queueCreate` / `queueUpdate` instead of `pbLandnam.collection(...).create`
// for any write that must survive being offline.

import { ClientResponseError } from 'pocketbase'
import { landnamPbUrl } from '@/lib/pb-config'
import { pbLandnam, refreshLandnamAuthOnce } from '@/lib/pb-landnam'
import { pbShared } from '@/lib/pb'
import { deleteCaptureBlobs, readCaptureBlob } from '@/lib/capture/blobStore'
import { casUpdateGameState } from '@/lib/sync/casSave'
import { isIsolatedFixtureRoute } from '@/lib/devAccess'
import type { GameState } from '@/lib/game-types'
import { createOutbox, createCoordinatedOutbox, browserStore, memoryStore, newRecordId, type Outbox, type OutboxFailure, type OutboxOp } from './outbox'

interface PbErrorBody {
  data?: Record<string, { code?: string } | undefined>
}

function landnamBaseUrl(): string {
  return landnamPbUrl().replace(/\/$/, '')
}

async function executeHttp(op: Extract<OutboxOp, { type: 'http' }>, retried = false): Promise<OutboxFailure | null> {
  const token = pbLandnam.authStore.token
  // No session yet (exchange pending): wait rather than burn an attempt on a guaranteed 401.
  if (!token) return { kind: 'signed-out' }
  let res: Response
  try {
    res = await fetch(`${landnamBaseUrl()}${op.path}`, {
      method: op.method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(op.body),
    })
  } catch {
    return { kind: 'offline' }
  }
  if ((res.status === 401 || res.status === 403) && !retried && await refreshLandnamAuthOnce()) {
    return executeHttp(op, true)
  }
  return classifyHttpStatus(res.status)
}

export function classifyHttpStatus(status: number): OutboxFailure | null {
  if (status >= 200 && status < 300) return null
  if (status === 401 || status === 403) return { kind: 'signed-out' }
  if (status === 408 || status === 429 || status >= 502) return { kind: 'offline' }
  if (status === 400) return { kind: 'invalid', message: `${status}` }
  return { kind: 'rejected', message: `${status}` }
}

type FieldSave = Extract<OutboxOp, { type: 'field-save' }>
export function gameStateUpsertOwnerMatches(op: OutboxOp, ownerId: string | null | undefined): boolean {
  if (op.type !== 'upsert' || op.collection !== 'game_states') return true
  return typeof op.data.user === 'string' && op.data.user === ownerId && op.filter === `user = "${op.data.user}"`
}

interface FieldCollection {
  getFirstListItem(filter: string): Promise<{ id: string }>
  getFullList(options: { filter: string }): Promise<Array<{ id: string; structure_id: unknown }>>
  create(data: Record<string, unknown>): Promise<unknown>
  update(id: string, data: Record<string, unknown>): Promise<unknown>
  delete(id: string): Promise<unknown>
}

/** Replay until both world and the full structure set match the queued save. */
export async function replayFieldSave(op: FieldSave, worlds: FieldCollection, collection: FieldCollection): Promise<void> {
  const existing = await worlds.getFirstListItem(op.filter).catch((error: unknown) => {
    if (error instanceof ClientResponseError && error.status === 404) return null
    throw error
  })
  if (existing) await worlds.update(existing.id, op.data)
  else await worlds.create({ id: op.id, ...op.data })
  const records = await collection.getFullList({ filter: op.filter })
  const remaining = new Map(records.map(record => [record.structure_id, record]))
  for (const data of op.structures) {
    const record = remaining.get(data.structure_id)
    if (record) {
      await collection.update(record.id, data)
      remaining.delete(data.structure_id)
    } else await collection.create(data)
  }
  for (const record of remaining.values()) await collection.delete(record.id)
}

async function executePocketBaseOp(op: OutboxOp): Promise<OutboxFailure | null> {
  if (op.type === 'http') return executeHttp(op)
  if (op.type === 'solar-field') {
    if (pbLandnam.authStore.record?.id !== op.user) return { kind: 'signed-out' }
    const result = await pbLandnam.send<{ revision: number }>('/api/solar-fields', {
      method: 'POST', body: { site: op.site, revision: op.revision, operationId: op.id, state: op.state },
    })
    if (result.revision !== op.revision + 1) return { kind: 'rejected', message: 'Unexpected solar field revision' }
    return null
  }
  if (op.type === 'field-save') {
    // Never replay one account's field using another account's session.
    if (pbLandnam.authStore.record?.id !== op.user) return { kind: 'signed-out' }
    await replayFieldSave(op, pbLandnam.collection('voxel_worlds'), pbLandnam.collection('structures'))
    return null
  }
  if (op.type === 'upsert') {
    // A queued account save may only replay under the same authenticated owner.
    if (!gameStateUpsertOwnerMatches(op, pbLandnam.authStore.record?.id)) return { kind: 'signed-out' }
    const collection = pbLandnam.collection(op.collection)
    const existing = await collection.getFirstListItem(op.filter).catch((error: unknown) => {
      if (error instanceof ClientResponseError && error.status === 404) return null
      throw error
    })
    if (existing && op.collection === 'game_states' && op.data.state && typeof op.data.user === 'string') {
      // SSL-559: merge with the server copy instead of overwriting it.
      await casUpdateGameState(collection, existing.id, op.data.user, op.data.state as GameState)
    } else if (existing) await collection.update(existing.id, op.data)
    else await collection.create({ id: op.id, ...op.data })
    return null
  }
  if (op.type === 'shared-create') return executeSharedCreate(op)
  if (op.type === 'create') await pbLandnam.collection(op.collection).create({ id: op.id, ...op.data })
  else await pbLandnam.collection(op.collection).update(op.id, op.data)
  return null
}

async function executeSharedCreate(op: Extract<OutboxOp, { type: 'shared-create' }>): Promise<OutboxFailure | null> {
  // Not signed in to the shared backend yet: wait rather than lose it.
  if (!pbShared.authStore.token) return { kind: 'signed-out' }
  const body: Record<string, unknown> = { id: op.id, ...op.data }
  const keys = Object.values(op.files ?? {})
  for (const [field, key] of Object.entries(op.files ?? {})) {
    // A blob missing from the store (private window, cleared data) is sent
    // without: the server still fetches the source image from source_url.
    const blob = await readCaptureBlob(key)
    if (blob) body[field] = new File([blob], `${field}.${blob.type === 'image/svg+xml' ? 'svg' : 'png'}`, { type: blob.type || 'image/png' })
  }
  try {
    await pbShared.collection(op.collection).create(body)
  } catch (error) {
    // A replay of our own deterministic id, or a second device submitting the
    // same (user, subject) verdict, is a unique-constraint conflict: the shared
    // record already exists, so the write counts as done instead of being
    // misread as an offline or invalid failure.
    if (!sharedCreateAlreadyApplied(op, error)) {
      const failure = classifyPbError({ type: 'create', collection: op.collection, id: op.id, data: op.data }, error)
      if (failure.kind !== 'already-applied' && failure.kind !== 'invalid') return failure
    }
  }
  await deleteCaptureBlobs(keys)
  return null
}

const SHARED_UNIQUE_FIELDS: Record<string, readonly string[]> = {
  subject_classifications: ['id', 'subject', 'user'],
}

/** True when a shared create failed only because the same record is already stored. */
export function sharedCreateAlreadyApplied(op: Extract<OutboxOp, { type: 'shared-create' }>, error: unknown): boolean {
  if (!(error instanceof ClientResponseError)) return false
  if (error.status !== 400 && error.status !== 409) return false
  const data = (error.response as PbErrorBody | undefined)?.data ?? {}
  const fields = SHARED_UNIQUE_FIELDS[op.collection] ?? ['id']
  return fields.some(field => data[field]?.code === 'validation_not_unique')
}

export async function executeOnPocketBase(op: OutboxOp): Promise<OutboxFailure | null> {
  if (isIsolatedFixtureRoute()) return { kind: 'signed-out' }
  if (op.type === 'shared-create') return executeSharedCreate(op)
  // No Landnam session yet (shared-to-Landnam exchange pending). PocketBase
  // answers an unauthenticated create with 400 "create rule failure", which
  // would be classed as invalid and dropped, losing the write. Wait instead.
  if (!pbLandnam.authStore.token) return { kind: 'signed-out' }
  try {
    return await executePocketBaseOp(op)
  } catch (error) {
    // A native Landnam token may expire while the shared identity remains
    // valid. Refresh the pair once, then retry the exact idempotent outbox
    // operation before classifying it as an offline wait.
    if (error instanceof ClientResponseError && (error.status === 401 || error.status === 403) && await refreshLandnamAuthOnce()) {
      try {
        return await executePocketBaseOp(op)
      } catch (retryError) {
        return classifyPbError(op, retryError)
      }
    }
    return classifyPbError(op, error)
  }
}

let instance: Outbox | null = null

/** Browser-only singleton; server renders get an inert in-memory instance. */
export function getOutbox(): Outbox {
  if (!instance) {
    instance = createOutbox({
      store: typeof window === 'undefined' ? memoryStore() : browserStore(),
      execute: executeOnPocketBase,
      isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    })
    if (typeof window !== 'undefined') getSolarFieldOutbox()
  }
  return instance
}

let solarInstance: Outbox | null = null

/** Field writes are isolated from older app versions and coordinated per origin. */
export function getSolarFieldOutbox(): Outbox {
  if (!solarInstance) {
    solarInstance = createCoordinatedOutbox({
      store: typeof window === 'undefined' ? memoryStore() : browserStore({ isolatedSolar: true }),
      execute: executeOnPocketBase,
      isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      exclusive: async work => {
        if (typeof window === 'undefined') return work()
        if (!navigator.locks) throw new Error('This browser cannot safely save a shared field across tabs.')
        return navigator.locks.request('landnam-solar-outbox-v1', work)
      },
    })
    solarInstance.start()
  }
  return solarInstance
}

export function queueCreate(collection: string, data: Record<string, unknown>, id: string = newRecordId()): string {
  if (!isIsolatedFixtureRoute()) void getOutbox().enqueue({ type: 'create', collection, id, data })
  return id
}

/**
 * Create-or-update the record matching `filter`; safe to replay. `id` is used
 * only if the record has to be created. Resolves once the write is stored.
 */
export function queueUpsert(collection: string, filter: string, data: Record<string, unknown>, id: string = newRecordId()): Promise<void> {
  if (isIsolatedFixtureRoute()) return Promise.resolve()
  return getOutbox().enqueue({ type: 'upsert', collection, id, filter, data })
}

export function isQueuedUpsert(op: OutboxOp, collection: string, filter: string): boolean {
  return op.type === 'upsert' && op.collection === collection && op.filter === filter
}

/** Queue a community API POST. Returns the client id sent as `body.id` so the server can dedupe replays. */
export function queueCommunityPost(path: string, body: Record<string, unknown>): string {
  const id = newRecordId()
  if (!isIsolatedFixtureRoute()) void getOutbox().enqueue({ type: 'http', path: `/api/community${path}`, method: 'POST', body: { ...body, id } })
  return id
}

export function queueUpdate(collection: string, id: string, data: Record<string, unknown>): void {
  if (!isIsolatedFixtureRoute()) void getOutbox().enqueue({ type: 'update', collection, id, data })
}

/** Queue a create on the shared Star Sailors backend (idempotent by client id). */
export function queueSharedCreate(collection: string, data: Record<string, unknown>, id: string = newRecordId(), files?: Record<string, string>): Promise<void> {
  if (isIsolatedFixtureRoute()) return Promise.resolve()
  return getOutbox().enqueue({ type: 'shared-create', collection, id, data, ...(files ? { files } : {}) })
}

/** Turn a PocketBase error into the outbox's retry vocabulary. */
function classifyPbError(op: OutboxOp, error: unknown): OutboxFailure {
  // Not a request failure (the SDK wraps those, status 0 included): a save that
  // could not be verified or a client bug. Back off and surface it; reporting it
  // as offline would stall the queue silently and blame the connection.
  if (!(error instanceof ClientResponseError)) return { kind: 'rejected', message: error instanceof Error ? error.message : String(error) }
  // status 0 is fetch failing outright: offline, aborted, or backgrounded.
  if (error.status === 0) return { kind: 'offline' }
  // No usable Landnam session (exchange pending or expired): wait, do not burn attempts.
  if (error.status === 401 || error.status === 403) return { kind: 'signed-out' }
  if (op.type === 'create' && (error.status === 400 || error.status === 409)) {
    const body = error.response as PbErrorBody
    if (body?.data?.id?.code === 'validation_not_unique') return { kind: 'already-applied' }
  }
  const message = `${error.status} ${error.message} ${JSON.stringify(error.response?.data ?? {})}`
  // A validation failure is deterministic: replaying the same payload cannot succeed.
  if (error.status === 400 && op.type !== 'field-save' && op.type !== 'solar-field') return { kind: 'invalid', message }
  return { kind: 'rejected', message }
}
