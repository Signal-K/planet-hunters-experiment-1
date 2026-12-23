import { LocalSync, type MissionState, type ResourceKey } from '@takeon/engine'
import { isStageGuestAllowedOnCurrentHost } from '@/lib/stage-guest'
import { solarFieldId } from './SolarFieldSync'
import { readSolarFieldIdentity } from './solarFieldIdentity'
import { holdRoom } from './deliveryHold'

type GuestField = MissionState & { landnamPartsRuns?: Record<string, true | Record<string, number>> }
const resources: Readonly<Partial<Record<string, ResourceKey>>> = {
  aluminium: 'iron-plate', silicon: 'silica', nickel: 'titanium',
}

const GUEST_FIELD_PREFIX = 'landnam-stage-guest-solar-v1:'
const GUEST_FIELD_SCOPE_KEY = `${GUEST_FIELD_PREFIX}scope`
const OUTPOST_AUTO_PREFIX = 'landnam:outpost-auto:'

/** Guest launches have no server run. Touchdown persists one unload epoch per
 * flight, including in paused missions, so retrying uses the same field receipt. */
export function guestDeliveryRunId(runId: string | undefined, missionId: string, unloadStartedAt?: number): string {
  if (runId) return runId
  if (!Number.isSafeInteger(unloadStartedAt) || !unloadStartedAt || unloadStartedAt < 0) {
    throw new Error('Delivery run is not saved yet. Pause and retry.')
  }
  return `guest:${missionId}:${unloadStartedAt}`
}

function newScopeId(): string {
  const random = globalThis.crypto?.randomUUID?.()
  if (random) return random
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Each guest journey gets its own field namespace. A new journey (fresh guest
 * save on this browser) resets the scope key, so old guest fields can never
 * leak cargo, structures or receipts into the next guest's delivery.
 */
export function guestFieldScope(storage: Storage): string {
  try {
    const existing = storage.getItem(GUEST_FIELD_SCOPE_KEY)
    if (existing && /^[a-zA-Z0-9:_-]{6,80}$/.test(existing)) return existing
    const scope = newScopeId()
    storage.setItem(GUEST_FIELD_SCOPE_KEY, scope)
    return scope
  } catch {
    return 'volatile'
  }
}

/** Forget every guest solar field and its scope. Used when a fresh guest journey starts. */
export function clearGuestFieldStorage(storage: Storage): void {
  try {
    const keys: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key && (key.startsWith(GUEST_FIELD_PREFIX) || key.startsWith(OUTPOST_AUTO_PREFIX))) keys.push(key)
    }
    for (const key of keys) storage.removeItem(key)
  } catch { /* Storage is optional; nothing to clear. */ }
}

export function guestFieldPrefix(storage: Storage): string {
  return `${GUEST_FIELD_PREFIX}${guestFieldScope(storage)}:`
}

export function applyGuestParts(state: GuestField, runId: string, cargo: Record<string, number>): GuestField {
  if (!/^[a-zA-Z0-9:_-]{1,100}$/.test(runId)) throw new Error('Delivery run is not saved yet')
  const receipt = 'run:' + runId
  if (state.landnamPartsRuns?.[receipt]) return state
  const identity = readSolarFieldIdentity(state.coreSnapshot)
  if (!identity || solarFieldId(identity.bodyId, identity.zone) !== state.id || !state.coreSnapshot) {
    throw new Error('The saved landing site is not ready')
  }
  const snapshot = JSON.parse(state.coreSnapshot)
  const entries = Object.entries(cargo)
  if (entries.length < 1) throw new Error('Select at least one construction material')
  const additions: Record<string, number> = {}
  const stored: Record<string, number> = {}
  let added = 0
  for (const [mineral, amount] of entries) {
    const resource = Object.hasOwn(resources, mineral) ? resources[mineral] : undefined
    if (!resource || !Number.isSafeInteger(amount) || amount <= 0 || amount > 1000) throw new Error('Invalid construction cargo')
    additions[resource] = (additions[resource] ?? 0) + amount
    stored[mineral] = amount
    added += amount
  }
  const capacity = state.rover.stats.cargoCapacity
  const room = holdRoom({ cargo: state.rover.cargo, capacity, additions, declaredUsed: state.rover.cargoUsed })
  if (!snapshot.rover || !Number.isSafeInteger(room.used) || !room.fits) {
    throw new Error(room.used + added > capacity
      ? 'The landing-site rover does not have enough room for these parts'
      : 'The saved landing site is not ready')
  }
  const roverCargo = { ...state.rover.cargo }
  for (const [resource, amount] of Object.entries(additions)) roverCargo[resource] = (roverCargo[resource] ?? 0) + amount
  const cargoUsed = room.used + added
  return {
    ...state,
    landnamPartsRuns: { ...state.landnamPartsRuns, [receipt]: stored },
    rover: { ...state.rover, cargo: roverCargo, cargoUsed },
    coreSnapshot: JSON.stringify({ ...snapshot, rover: { ...snapshot.rover, cargo: roverCargo, cargoUsed } }),
  }
}

/** Same saved guest field for mining, delivery and building; no account client. */
export class GuestSolarFieldSync extends LocalSync {
  constructor(storage?: Storage) {
    if (!storage && !isStageGuestAllowedOnCurrentHost()) throw new Error('Guest solar fields are available on staging only')
    const local = storage ?? window.localStorage
    const prefix = guestFieldPrefix(local)
    const scoped: Storage = {
      get length() {
        let count = 0
        for (let i = 0; i < local.length; i++) if ((local.key(i) ?? '').startsWith(prefix)) count++
        return count
      },
      clear() {
        const keys: string[] = []
        for (let i = 0; i < local.length; i++) {
          const key = local.key(i)
          if (key?.startsWith(prefix)) keys.push(key)
        }
        for (const key of keys) local.removeItem(key)
      },
      key(index) {
        const keys: string[] = []
        for (let i = 0; i < local.length; i++) {
          const key = local.key(i)
          if (key?.startsWith(prefix)) keys.push(key)
        }
        return keys[index] ?? null
      },
      getItem(key) { return local.getItem(prefix + key) },
      setItem(key, value) { local.setItem(prefix + key, value) },
      removeItem(key) { local.removeItem(prefix + key) },
    }
    super(scoped)
  }

  override async saveMission(state: GuestField, roverName: string): Promise<void> {
    const old = await this.loadMission(state.id) as GuestField | null
    await super.saveMission({ ...state, landnamPartsRuns: { ...old?.landnamPartsRuns, ...state.landnamPartsRuns } } as GuestField, roverName)
  }

  async recoverParts(site: string, runId: string, planned: Record<string, number>): Promise<Record<string, number> | null> {
    const field = await this.loadMission(site) as GuestField | null
    if (!field) return null
    const identity = readSolarFieldIdentity(field.coreSnapshot)
    if (field.id !== site || !identity || solarFieldId(identity.bodyId, identity.zone) !== site) throw new Error('Saved field belongs to another location')
    const receipt = field.landnamPartsRuns?.['run:' + runId]
    // Earlier receipts recorded only success. The original flight plan fixes
    // the one mineral and amount even if the rover has since spent the parts.
    return receipt === true ? { ...planned } : receipt ?? null
  }

  async receiveParts(site: string, runId: string, cargo: Record<string, number>): Promise<void> {
    const field = await this.loadMission(site) as GuestField | null
    if (!field) throw new Error('The saved landing site is not ready')
    const updated = applyGuestParts(field, runId, cargo)
    if (updated !== field) await this.saveMission(updated, field.rover.spec.name)
    const saved = await this.loadMission(site) as GuestField | null
    if (!saved?.landnamPartsRuns?.['run:' + runId]) throw new Error('Could not save the parts in this browser. Retry before leaving.')
  }
}
