import { encodeCoreSnapshot, decodeCoreSnapshot } from './snapshot'
import { upgradeMoonOutpostSnapshot } from './moonResourceSnapshot'
import {
  LocalSync,
  type Anomaly,
  type BodyDef,
  type MissionState,
  type MissionSummary,
  type PartDef,
  type PhotoMeta,
  type ResourceKey,
  type RoverSpec,
  type Structure,
  type StructureType,
  type SyncAdapter,
  type TakeonProfile,
} from '@takeon/engine'
import { getOutbox, isQueuedUpsert } from '@/lib/offline/pbOutbox'
import { newRecordId, type OutboxOp } from '@/lib/offline/outbox'
import { ClientResponseError } from 'pocketbase'
import { pbLandnam, refreshLandnamAuthOnce } from '@/lib/pb-landnam'

type JsonRecord = Record<string, unknown>

interface LandnamCollection {
  getFullList(options?: { filter?: string; sort?: string; requestKey?: string | null }): Promise<JsonRecord[]>
  getFirstListItem(filter: string, options?: { requestKey?: string | null }): Promise<JsonRecord>
  create(data: JsonRecord): Promise<JsonRecord>
  update(id: string, data: JsonRecord): Promise<JsonRecord>
  delete(id: string): Promise<boolean>
}

export interface LandnamPersistenceClient {
  collection(name: string): LandnamCollection
  authStore: {
    record: { id?: string } | null
  }
}

export interface LandnamSyncOptions {
  client?: LandnamPersistenceClient
  fallback?: SyncAdapter
  getProfile?: (userId: string) => Promise<TakeonProfile>
  bankMission?: (
    state: MissionState,
    banked: Partial<Record<ResourceKey, number>>
  ) => Promise<number>
  spendCredits?: (amount: number) => Promise<boolean>
  /** Refresh an expired linked session before retrying a protected field read. */
  refreshAuth?: () => Promise<boolean>
}

const BLUEPRINT_BY_TAKEON_TYPE: Record<StructureType, string> = {
  'solar-array': 'solar-array',
  beacon: 'beacon',
  'drill-rig': 'drill-rig',
  cache: 'cache',
  refinery: 'refinery',
  'habitat-frame': 'habitat-frame',
  habitat: 'habitat',
  'launch-pad': 'launchpad',
  generator: 'generator',
  pylon: 'pylon',
  road: 'road',
  factory: 'factory',
  silo: 'silo',
}

const TAKEON_TYPE_BY_BLUEPRINT = new Map(
  Object.entries(BLUEPRINT_BY_TAKEON_TYPE)
    .map(([takeonType, blueprint]) => [blueprint, takeonType as StructureType])
)

function filterValue(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
}

function isPendingField(op: OutboxOp, filter: string): boolean {
  return (op.type === 'field-save' && op.filter === filter)
    || isQueuedUpsert(op, 'voxel_worlds', filter)
    || (op.type === 'upsert' && op.collection === 'structures' && op.filter.startsWith(`${filter} && structure_id = `))
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 404
}

function pbErrorContext(error: unknown): string {
  if (error instanceof ClientResponseError && error.status === 0) return ' (PocketBase request was cancelled or unreachable)'
  if (error instanceof ClientResponseError) return ` (PocketBase HTTP ${error.status})`
  return ''
}

const FIELD_READ_OPTIONS = { requestKey: null } as const

function textField(record: JsonRecord, key: string, fallback = ''): string {
  const value = record[key]
  return typeof value === 'string' ? value : fallback
}

function numberField(record: JsonRecord, key: string, fallback = 0): number {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function objectField<T>(record: JsonRecord, key: string, fallback: T): T {
  const value = record[key]
  return value !== null && typeof value === 'object' ? value as T : fallback
}

function missionStatus(value: unknown): MissionState['status'] {
  return value === 'complete' || value === 'lost' ? value : 'active'
}

function updatedTimestamp(record: JsonRecord): number {
  const updated = textField(record, 'updated')
  const parsed = Date.parse(updated)
  return Number.isNaN(parsed) ? 0 : parsed
}

function structureFromRecord(record: JsonRecord): Structure | null {
  const blueprint = textField(record, 'blueprint_slug')
  const type = TAKEON_TYPE_BY_BLUEPRINT.get(blueprint)
    ?? blueprint as StructureType
  if (!STRUCTURE_TYPES.has(type)) return null

  const facing = numberField(record, 'facing')
  const structure: Structure = {
    id: textField(record, 'structure_id'),
    type,
    pos: {
      x: numberField(record, 'pos_x'),
      y: numberField(record, 'pos_y'),
    },
    buffer: objectField(record, 'buffer', {}),
    facing: facing === 1 || facing === 2 || facing === 3 ? facing : 0,
  }
  const cooldownUntil = record.cooldown_until
  const progress = restoredStructureProgress(type, record.progress)
  if (typeof cooldownUntil === 'number') structure.cooldownUntil = cooldownUntil
  if (progress !== undefined) structure.progress = progress
  return structure
}

/**
 * Takeon's persistence adapter for Landnam.
 *
 * Mission state is stored in Landnam's existing voxel_worlds and structures
 * collections. Economy changes remain host-owned: completing a mission only
 * banks yield when Landnam supplies bankMission, preventing a second Takeon
 * credit balance from appearing beside the game's canonical economy.
 */
export class LandnamSync implements SyncAdapter {
  readonly mode = 'remote' as const

  // A slow earlier upload must not finish after, and overwrite, a later edit.
  private saveTail: Promise<void> = Promise.resolve()

  private readonly client: LandnamPersistenceClient
  private readonly fallback: SyncAdapter
  private readonly options: LandnamSyncOptions
  private readonly refreshAuth: () => Promise<boolean>

  constructor(options: LandnamSyncOptions = {}) {
    this.client = options.client
      ?? pbLandnam as unknown as LandnamPersistenceClient
    this.fallback = options.fallback ?? new LocalSync()
    this.options = options
    this.refreshAuth = options.refreshAuth ?? refreshLandnamAuthOnce
  }

  private async readWithAuthRetry<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await read()
    } catch (error) {
      if (!(error instanceof ClientResponseError)
        || (error.status !== 401 && error.status !== 403)
        || !await this.refreshAuth()) throw error
      return read()
    }
  }

  private get userId(): string | null {
    return this.client.authStore.record?.id ?? null
  }

  private worldFilter(userId: string, missionId?: string): string {
    const owner = `user = "${filterValue(userId)}"`
    return missionId
      ? `${owner} && target_id = "${filterValue(missionId)}"`
      : owner
  }

  async getCatalog(): Promise<{ parts: PartDef[]; bodies: BodyDef[] }> {
    return this.fallback.getCatalog()
  }

  async getProfile(): Promise<TakeonProfile> {
    const userId = this.userId
    if (userId && this.options.getProfile) return this.options.getProfile(userId)
    return {
      userId: userId ?? 'offline',
      credits: 0,
      inventory: {},
      discoveries: 0,
    }
  }

  listRovers(): Promise<RoverSpec[]> {
    return this.fallback.listRovers()
  }

  saveRover(spec: RoverSpec): Promise<RoverSpec> {
    return this.fallback.saveRover(spec)
  }

  deleteRover(id: string): Promise<void> {
    return this.fallback.deleteRover(id)
  }

  async listMissions(): Promise<MissionSummary[]> {
    const userId = this.userId
    if (!userId) return this.fallback.listMissions()

    try {
      const worlds = await this.client.collection('voxel_worlds').getFullList({
        filter: this.worldFilter(userId),
        sort: '-updated',
      })
      return worlds.map(world => ({
        id: textField(world, 'target_id'),
        bodyId: textField(world, 'body_id'),
        roverName: textField(world, 'rover_name', 'Rover'),
        status: missionStatus(world.status),
        updated: updatedTimestamp(world),
      }))
    } catch {
      return this.fallback.listMissions()
    }
  }

  async loadMission(id: string): Promise<MissionState | null> {
    await this.saveTail
    const userId = this.userId
    if (!userId) return this.fallback.loadMission(id)

    // A queued snapshot can be newer than the server field. Loading the
    // server copy now and saving it again would silently erase offline edits.
    const filter = this.worldFilter(userId, id)
    if (await getOutbox().has(op => isPendingField(op, filter))) {
      throw new Error('This field has changes waiting to sync. Reconnect and try again.')
    }

    let world: JsonRecord
    try {
      world = await this.readWithAuthRetry(() => this.client.collection('voxel_worlds').getFirstListItem(filter, FIELD_READ_OPTIONS))
    } catch (error) {
      if (isNotFound(error)) return null
      throw new Error(`Could not load this field${pbErrorContext(error)}. Reconnect and try again.`, { cause: error })
    }

    try {
      const structureRecords = await this.readWithAuthRetry(() => this.client.collection('structures').getFullList({
        filter: this.worldFilter(userId, id),
        ...FIELD_READ_OPTIONS,
      }))
      const rover = objectField<MissionState['rover'] | null>(world, 'rover', null)
      if (!rover) return null

      const decodedSnapshot = decodeCoreSnapshot(world.snapshot)
      const coreSnapshot = upgradeMoonOutpostSnapshot(decodedSnapshot, id)
      if (typeof world.snapshot === 'string' && world.snapshot && !coreSnapshot) {
        throw new Error('Saved field snapshot is damaged')
      }

      return {
        schemaVersion: numberField(world, 'schema_version') || undefined,
        coreSnapshot,
        id,
        bodyId: textField(world, 'body_id'),
        seed: numberField(world, 'seed'),
        time: numberField(world, 'time'),
        rover,
        structures: structureRecords
          .map(structureFromRecord)
          .filter((structure): structure is Structure => structure !== null),
        anomalies: objectField(world, 'anomalies', []),
        photos: objectField(world, 'photos', []),
        edits: objectField(world, 'edits', {}),
        weather: objectField(world, 'weather', null),
        status: missionStatus(world.status),
      }
    } catch (error) {
      throw new Error('Could not restore this field. Reconnect and try again.', { cause: error })
    }
  }

  async saveMission(state: MissionState, roverName: string): Promise<void> {
    const owner = this.userId
    const save = this.saveTail.then(() => {
      if (this.userId !== owner) throw new Error('Account changed before field could be saved')
      return this.persistMission(state, roverName)
    })
    // A failed save is reported to its caller but does not block later saves.
    this.saveTail = save.catch(() => {})
    return save
  }

  /** True only after a completed habitat is present in this user's saved field. */
  async hasPersistedHabitat(missionId: string): Promise<boolean> {
    await this.saveTail
    const userId = this.userId
    if (!userId) return false
    const worldFilter = this.worldFilter(userId, missionId)
    await getOutbox().flush()
    if (await getOutbox().has(op => isPendingField(op, worldFilter))) return false
    const filter = `${worldFilter} && blueprint_slug = "habitat"`
    const structures = await this.readWithAuthRetry(() => this.client.collection('structures').getFullList({ filter, ...FIELD_READ_OPTIONS }))
    return structures.some(structure => textField(structure, 'blueprint_slug') === 'habitat')
  }

  private async persistMission(state: MissionState, roverName: string): Promise<void> {
    const userId = this.userId
    if (!userId) {
      await this.fallback.saveMission(state, roverName)
      return
    }

    const filter = this.worldFilter(userId, state.id)
    // Never write around a pending snapshot: its later replay would undo this save.
    if (await getOutbox().has(op => isPendingField(op, filter))) {
      await this.queueMissionUpload(userId, state, roverName)
      return
    }

    try {
      const worlds = this.client.collection('voxel_worlds')
      const data: JsonRecord = {
        user: userId,
        target_id: state.id,
        body_id: state.bodyId,
        rover_name: roverName,
        seed: state.seed,
        schema_version: state.schemaVersion ?? 0,
        status: state.status,
        time: state.time,
        edits: state.edits,
        rover: state.rover,
        anomalies: state.anomalies,
        photos: state.photos,
        weather: state.weather ?? null,
        snapshot: state.coreSnapshot ? encodeCoreSnapshot(state.coreSnapshot) : undefined,
      }
      const existing = await this.readWithAuthRetry(() => worlds.getFirstListItem(filter, FIELD_READ_OPTIONS)).catch((error: unknown) => {
        if (isNotFound(error)) return null
        throw error
      })
      if (existing) await worlds.update(textField(existing, 'id'), data)
      else await worlds.create(data)

      await this.saveStructures(userId, state.id, state.structures)
    } catch {
      await this.queueMissionUpload(userId, state, roverName)
    }
  }

  /** Keep the complete structure set with the snapshot until both have replayed. */
  private async queueMissionUpload(userId: string, state: MissionState, roverName: string): Promise<void> {
    await getOutbox().enqueue({
      type: 'field-save', id: newRecordId(), user: userId,
      filter: this.worldFilter(userId, state.id),
      data: {
        user: userId, target_id: state.id, body_id: state.bodyId,
        rover_name: roverName, seed: state.seed, schema_version: state.schemaVersion ?? 0,
        status: state.status, time: state.time, edits: state.edits, rover: state.rover,
        anomalies: state.anomalies, photos: state.photos, weather: state.weather ?? null,
        snapshot: state.coreSnapshot ? encodeCoreSnapshot(state.coreSnapshot) : undefined,
      },
      structures: state.structures.map(structure => ({
        user: userId, target_id: state.id, structure_id: structure.id,
        blueprint_slug: BLUEPRINT_BY_TAKEON_TYPE[structure.type] ?? structure.type,
        pos_x: structure.pos.x, pos_y: structure.pos.y, facing: structure.facing ?? 0,
        buffer: structure.buffer, cooldown_until: structure.cooldownUntil ?? 0,
        progress: persistedStructureProgress(structure),
      })),
    })
  }

  private async saveStructures(
    userId: string,
    missionId: string,
    structures: Structure[]
  ): Promise<void> {
    const collection = this.client.collection('structures')
    const existing = await this.readWithAuthRetry(() => collection.getFullList({
      filter: this.worldFilter(userId, missionId),
      ...FIELD_READ_OPTIONS,
    }))
    const byStructureId = new Map(
      existing.map(record => [textField(record, 'structure_id'), record])
    )

    for (const structure of structures) {
      const data: JsonRecord = {
        user: userId,
        target_id: missionId,
        structure_id: structure.id,
        blueprint_slug: BLUEPRINT_BY_TAKEON_TYPE[structure.type] ?? structure.type,
        pos_x: structure.pos.x,
        pos_y: structure.pos.y,
        facing: structure.facing ?? 0,
        buffer: structure.buffer,
        cooldown_until: structure.cooldownUntil ?? 0,
        progress: persistedStructureProgress(structure),
      }
      const record = byStructureId.get(structure.id)
      if (record) {
        await collection.update(textField(record, 'id'), data)
        byStructureId.delete(structure.id)
      } else {
        await collection.create(data)
      }
    }

    await Promise.all(
      [...byStructureId.values()].map(record => collection.delete(textField(record, 'id')))
    )
  }

  async completeMission(
    state: MissionState,
    banked: Partial<Record<ResourceKey, number>>
  ): Promise<number> {
    const completed = { ...state, status: 'complete' as const }
    await this.saveMission(completed, completed.rover.spec.name)
    return this.options.bankMission
      ? this.options.bankMission(completed, banked)
      : 0
  }

  uploadPhoto(meta: PhotoMeta, dataUrl: string | null, missionId: string): Promise<void> {
    return this.fallback.uploadPhoto(meta, dataUrl, missionId)
  }

  async recordDiscovery(
    _anomaly: Anomaly,
    _bodyId: string,
    _missionId: string
  ): Promise<void> {
    // Discoveries are persisted in the mission's anomalies JSON on save.
  }

  spendCredits(amount: number): Promise<boolean> {
    return this.options.spendCredits
      ? this.options.spendCredits(amount)
      : Promise.resolve(false)
  }
}

/**
 * Field structure types Landnam persists. The first ten are takeon built-ins;
 * `road`, `factory` and `silo` are Landnam sandbox additions registered by
 * `lib/takeon/sandbox.ts` (SSL-316).
 */
const STRUCTURE_TYPES = new Set<StructureType>([
  'solar-array',
  'beacon',
  'drill-rig',
  'cache',
  'refinery',
  'habitat-frame',
  'habitat',
  'launch-pad',
  'generator',
  'pylon',
  'road',
  'factory',
  'silo',
])

/**
 * `progress` is habitat-frame construction (0..1), not a general build flag.
 * A finished structure leaves it unset. Writing `0` for that absence made the
 * flat view (the field's default) paint the structure as an unfinished
 * blueprint — a blue-gray block for a storage silo, which has no built-in glyph.
 * Rows already saved that way are repaired on load.
 */
function persistedStructureProgress(structure: Structure): number | null {
  if (structure.type !== 'habitat-frame') return null
  if (typeof structure.progress !== 'number' || !Number.isFinite(structure.progress)) return null
  return structure.progress
}

function restoredStructureProgress(type: StructureType, value: unknown): number | undefined {
  if (type !== 'habitat-frame') return undefined
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined
  return value
}
