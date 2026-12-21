import {
  BASE_SCENE_ASSET_MANIFEST,
  BASE_SCENE_PARTS,
  BASE_WORLD_COORDINATES,
  createBaseSite,
  type BaseFacility,
  type BaseSite,
  type BaseSiteObject,
} from '@takeon/base-scene'
import { agencyTier } from '@/lib/agency/construction-translation'
import { ROCKET_MODELS } from '@/lib/data'
import type { Player } from '@/lib/game-types'
import {
  asLoadout,
  BUILDER_SLOTS,
  partIdForSlot,
  type BuilderLoadout,
  type BuilderSlotId,
} from '@/lib/launchpad/rocketBuilder'
import { activeVehicleFor } from '@/lib/launchpad/vehicle'
import { agencyRocket } from '@/lib/rockets'
import { structureSprite } from '@/lib/scene/base-site'

/** One persistent Earth base site for the Workshop room and its launchpad window. */
export const EARTH_BASE_SITE_ID = 'earth-base'
export const EARTH_BASE_SEED = 12612

/** Rocket socket inside the 672×592 gantry sprite. */
const PAD_SOCKET = Object.freeze({ x: 360 / 672, y: 476 / 592 })

const PAD = BASE_WORLD_COORDINATES.launchpad
const ROOM = BASE_WORLD_COORDINATES.workshop
const PAD_PART = BASE_SCENE_PARTS.launchpad
/** Height of the pad facility in world units, from the scene's own width/ratio. */
const PAD_HEIGHT_UNITS = PAD_PART.worldWidth / PAD_PART.w

/** The rocket's persistent pad seat, in site world coordinates. */
export const PAD_SEAT = Object.freeze({
  worldX: PAD.x + PAD_PART.worldWidth * (PAD_SOCKET.x - 0.5),
  worldZ: PAD.z,
  elevation: PAD_HEIGHT_UNITS * (1 - PAD_SOCKET.y),
})

export const ROOM_OBJECT_ID = 'room.workshop'
export const PAD_OBJECT_ID = 'pad.launchpad'
const ROCKET_ROOM_X = 0.77

export type TakeOnView = 'workshop' | 'launchpad'

/** Room-local x (0..1) maps into the interior; portrait narrows the room frame. */
const ROOM_FRAME = {
  landscape: { left: 0, width: 1 },
  portrait: { left: 0.12, width: 0.74 },
}

/** Rack position for each Workshop station, in room coordinates (0..1). */
export const PART_RACK_X: Readonly<Record<BuilderSlotId, number>> = Object.freeze({
  engine: 0.16,
  'fuel-tank': 0.24,
  'cargo-hold': 0.32,
  'mining-laser': 0.40,
  booster: 0.48,
  lander: 0.56,
})

export type TakeOnSiteData = BaseSiteObject & {
  kind?: string
  type?: string
  rocketId?: string
  orientation?: string
  label?: string
  worldX?: number
  worldZ?: number
  elevation?: number
  bias?: number
  attachTo?: string
  attachSlot?: BuilderSlotId
  partId?: string | null
  fitted?: boolean
  roomPlacement?: { roomId: string; x: number }
}

export interface EarthBaseSiteInput {
  rocketId: string
  loadout?: BuilderLoadout | null
  label?: string
}

export function rocketObjectId(rocketId: string): string {
  return `rocket.${rocketId}`
}

export function partObjectId(slotId: BuilderSlotId): string {
  return `part.${slotId}`
}

function partObject(slot: (typeof BUILDER_SLOTS)[number], rocketId: string, partId: string | null): TakeOnSiteData {
  return {
    id: partObjectId(slot.id),
    kind: 'rocket-part',
    partId,
    fitted: !!partId,
    attachTo: rocketObjectId(rocketId),
    attachSlot: slot.id,
    rocketId,
    label: slot.label,
    roomPlacement: { roomId: ROOM_OBJECT_ID, x: PART_RACK_X[slot.id] },
  }
}

function rocketLabel(rocketId: string): string {
  return ROCKET_MODELS.find(model => model.id === rocketId)?.name ?? ROCKET_MODELS[0].name
}

export function playerRocketId(player: Pick<Player, 'shipCustomizerParts'> & Partial<Player>): string {
  return activeVehicleFor(player as Player)?.rocketId ?? agencyRocket(player as Player).id
}

export function earthBaseSiteInputForPlayer(player: Player): EarthBaseSiteInput {
  return {
    rocketId: playerRocketId(player),
    loadout: asLoadout(player.shipCustomizerParts),
  }
}

/** Plain site objects for the Workshop room, Launchpad, rocket and part racks. */
export function buildEarthBaseObjects(input: EarthBaseSiteInput): TakeOnSiteData[] {
  const rocketId = input.rocketId || ROCKET_MODELS[0].id
  const rocketIdOnSite = rocketObjectId(rocketId)
  const installed = asLoadout(input.loadout)
  const rocket: TakeOnSiteData = {
    id: rocketIdOnSite,
    kind: 'rocket',
    rocketId,
    orientation: 'east',
    worldX: PAD_SEAT.worldX,
    worldZ: PAD_SEAT.worldZ,
    elevation: PAD_SEAT.elevation,
    bias: 0,
    roomPlacement: { roomId: ROOM_OBJECT_ID, x: ROCKET_ROOM_X },
    label: input.label ?? rocketLabel(rocketId),
  }
  const parts = BUILDER_SLOTS.map(slot => partObject(slot, rocketId, partIdForSlot(installed, slot) ?? null))
  return [
    { id: ROOM_OBJECT_ID, kind: 'room', type: 'workshop', worldX: ROOM.x, worldZ: ROOM.z, label: 'Workshop bay' },
    { id: PAD_OBJECT_ID, kind: 'launchpad', worldX: PAD.x, worldZ: PAD.z, label: 'Launch pad' },
    rocket,
    ...parts,
  ]
}

export function createEarthBaseSite(input: EarthBaseSiteInput): BaseSite {
  return createBaseSite({ id: EARTH_BASE_SITE_ID, seed: EARTH_BASE_SEED, objects: buildEarthBaseObjects(input) })
}

// One site per game session. The provider reads this so React StrictMode and
// screen switches never call createBaseSite again.
let sessionSite: BaseSite | null = null
let sessionCreateCount = 0

export function sessionEarthBaseSite(input: EarthBaseSiteInput): BaseSite {
  if (!sessionSite) {
    sessionCreateCount += 1
    sessionSite = createEarthBaseSite(input)
  }
  return sessionSite
}

export function sessionEarthBaseSiteCreates(): number {
  return sessionCreateCount
}

export function resetSessionEarthBaseSiteForTests(): void {
  sessionSite = null
  sessionCreateCount = 0
}

function asSiteData(object: BaseSiteObject | undefined): TakeOnSiteData | undefined {
  return object as TakeOnSiteData | undefined
}

export function siteRocket(site: BaseSite): TakeOnSiteData | undefined {
  return site.list().map(asSiteData).find(object => object?.kind === 'rocket')
}

function siteRocketParts(site: BaseSite): TakeOnSiteData[] {
  const rocket = siteRocket(site)
  return site.list()
    .map(asSiteData)
    .filter((object): object is TakeOnSiteData => !!object && object.kind === 'rocket-part' && (!rocket || object.attachTo === rocket.id))
}

/** Slots fitted on the rocket, in site order, for the scene painters. */
export function siteFittedSlots(site: BaseSite): BuilderSlotId[] {
  return siteRocketParts(site)
    .filter(part => part.fitted && !!part.partId && !!part.attachSlot)
    .map(part => part.attachSlot as BuilderSlotId)
}

/** The room and pad as base-scene facilities, read from the site objects. */
export function siteFacilities(site: BaseSite): BaseFacility[] {
  const facilities: BaseFacility[] = []
  for (const raw of site.list()) {
    const object = asSiteData(raw)
    if (!object) continue
    if (object.kind === 'room') {
      facilities.push({ id: object.id, type: object.type ?? 'workshop', label: object.label, worldX: object.worldX, worldZ: object.worldZ })
    } else if (object.kind === 'launchpad') {
      facilities.push({ id: object.id, type: 'launchpad', label: object.label, worldX: object.worldX, worldZ: object.worldZ })
    }
  }
  return facilities
}

export function roomObjectX(placement: { x: number } | undefined, portrait: boolean, width: number): number {
  const frame = portrait ? ROOM_FRAME.portrait : ROOM_FRAME.landscape
  const x = placement?.x ?? ROCKET_ROOM_X
  return (frame.left + x * frame.width) * width
}

/** Update the rocket object; changing hull replaces the rocket id on the same site, never a new site. */
export function setSiteRocket(site: BaseSite, rocketId: string, label?: string): boolean {
  const current = siteRocket(site)
  const nextLabel = label ?? rocketLabel(rocketId)
  if (current?.rocketId === rocketId) {
    if (current.label === nextLabel) return false
    site.update(current.id, { label: nextLabel })
    return true
  }
  const nextId = rocketObjectId(rocketId)
  const orientation = current?.orientation ?? 'east'
  if (current) site.remove(current.id)
  site.place({
    id: nextId,
    kind: 'rocket',
    rocketId,
    orientation,
    worldX: PAD_SEAT.worldX,
    worldZ: PAD_SEAT.worldZ,
    elevation: PAD_SEAT.elevation,
    bias: 0,
    roomPlacement: { roomId: ROOM_OBJECT_ID, x: ROCKET_ROOM_X },
    label: nextLabel,
  })
  for (const raw of site.list()) {
    const part = asSiteData(raw)
    if (part?.kind === 'rocket-part') site.update(part.id, { attachTo: nextId, rocketId })
  }
  return true
}

/** Fit or remove one part on the site. Returns true only when the part changed. */
export function setSiteFitted(site: BaseSite, slotId: BuilderSlotId, partId: string | null): boolean {
  const id = partObjectId(slotId)
  const current = asSiteData(site.get(id))
  if (!current) return false
  const nextPartId = partId || null
  if ((current.partId ?? null) === nextPartId && current.fitted === !!nextPartId) return false
  site.update(id, { fitted: !!nextPartId, partId: nextPartId })
  return true
}

/** Mirror a saved loadout onto the site parts, updating only what changed. */
export function syncSiteLoadout(site: BaseSite, loadout: BuilderLoadout | null | undefined): boolean {
  const installed = asLoadout(loadout)
  const rocket = siteRocket(site)
  const fallbackRocketId = rocket?.rocketId ?? ROCKET_MODELS[0].id
  let changed = false
  for (const slot of BUILDER_SLOTS) {
    const partId = partIdForSlot(installed, slot) ?? null
    const current = asSiteData(site.get(partObjectId(slot.id)))
    if (current && (current.partId ?? null) === partId && current.fitted === !!partId) continue
    if (!current) {
      site.place(partObject(slot, fallbackRocketId, partId))
    } else {
      site.update(current.id, { fitted: !!partId, partId })
    }
    changed = true
  }
  return changed
}

/** Set the hull and fit together, returning true when the site changed. */
export function syncSiteVehicle(site: BaseSite, rocketId?: string, loadout?: BuilderLoadout | null, label?: string): boolean {
  let changed = false
  if (rocketId && setSiteRocket(site, rocketId, label)) changed = true
  if (loadout && syncSiteLoadout(site, loadout)) changed = true
  return changed
}

/** Level-specific structure sprites like HubScreen, with the base manifest as fallback. */
export function baseSceneAssetPaths(player?: Pick<Player, 'placed' | 'agencyLevels'> | null): Record<string, string> {
  const launchLevel = player ? agencyTier(player, 'launch') : 1
  const hangarLevel = player ? agencyTier(player, 'rocket-discounts') : 1
  return {
    ...BASE_SCENE_ASSET_MANIFEST,
    workshop: structureSprite('hangar', hangarLevel)?.src ?? BASE_SCENE_ASSET_MANIFEST.workshop,
    gantry: structureSprite('launchpad', launchLevel)?.src ?? BASE_SCENE_ASSET_MANIFEST.gantry,
  }
}
