import { LocalSync, type MissionState, type ResourceKey } from '@takeon/engine'
import { isStageGuestAllowedOnCurrentHost } from '@/lib/stage-guest'
import { solarFieldId } from './SolarFieldSync'
import { readSolarFieldIdentity } from './solarFieldIdentity'

type GuestField = MissionState & { landnamPartsRuns?: Record<string, true | Record<string, number>> }
const resources: Readonly<Partial<Record<string, ResourceKey>>> = {
  aluminium: 'iron-plate', silicon: 'silica', nickel: 'titanium',
}

/** Guest launches have no server run. Touchdown persists one unload epoch per
 * flight, including in paused missions, so retrying uses the same field receipt. */
export function guestDeliveryRunId(runId: string | undefined, missionId: string, unloadStartedAt?: number): string {
  if (runId) return runId
  if (!Number.isSafeInteger(unloadStartedAt) || !unloadStartedAt || unloadStartedAt < 0) {
    throw new Error('Delivery run is not saved yet. Pause and retry.')
  }
  return `guest:${missionId}:${unloadStartedAt}`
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
  const used = Object.values(state.rover.cargo).reduce<number>((sum, n) => sum + (n ?? 0), 0)
  const capacity = state.rover.stats.cargoCapacity
  if (!snapshot.rover || !Number.isSafeInteger(used) || used !== state.rover.cargoUsed ||
      !Number.isSafeInteger(capacity) || used + added > capacity) throw new Error('The landing-site rover does not have enough room for these parts')
  const roverCargo = { ...state.rover.cargo }
  for (const [resource, amount] of Object.entries(additions)) roverCargo[resource] = (roverCargo[resource] ?? 0) + amount
  const cargoUsed = used + added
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
    const prefix = 'landnam-stage-guest-solar-v1:'
    super({
      get length() { return 0 }, clear() {}, key() { return null },
      getItem(key) { return local.getItem(prefix + key) },
      setItem(key, value) { local.setItem(prefix + key, value) },
      removeItem(key) { local.removeItem(prefix + key) },
    })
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
