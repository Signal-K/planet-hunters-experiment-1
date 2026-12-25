import { agencyTier } from '@/lib/agency/construction-translation'
import type { Catalog } from '@/lib/catalog'
import { ROCKET_MODELS, rocketConfigForModel, rocketPadLevel, rocketUnlocked } from '@/lib/data/rockets'
import { validateBuild } from '@/lib/data/parts'
import { ROCKET_ASSETS, LAUNCH_ROCKET_SPRITE } from '@/lib/rocket-assets'
import type { BuildCheck, BuildHold, Mission, MissionPayload, RocketConfig, Target } from '@/lib/data'
import type { MissionRunSnapshot, Player, StagedRocket } from '@/lib/game-types'
import { communityBonusRate } from '@/lib/research/marketplace'
import {
  BUILDER_SLOTS,
  allPartsForSlot,
  asLoadout,
  installSlot,
  loadoutBonuses,
  partIdForSlot,
  type BuilderLoadout,
  type BuilderSlotId,
} from './rocketBuilder'

/** Where a vehicle is in its flight. The stack is full; the upper stage has dropped its spent boosters; the lander is on the surface. */
export type VehicleStage = 'stack' | 'upper' | 'lander'

/**
 * One assembled vehicle, carried from the Workshop through the pad, flight and
 * landing. `rocket` and `loadout` are the assembly; `payload`, `targetId` and
 * `deliveryTargetId` are the job it was fitted for. Screens read this instead
 * of re-deriving a vehicle from separate fields.
 */
export interface AssembledVehicle {
  id: string
  rocketId: string
  rocket: RocketConfig
  loadout: BuilderLoadout
  payload: MissionPayload | null
  targetId: string
  deliveryTargetId: string | null
  stage: VehicleStage
  /** The fitted lander module, when one is on the vehicle. */
  landerFitted: boolean
}

/** Earth is the Base, not a body in the target catalogue. A return leg still has to draw and name it. */
export const EARTH_TARGET: Target = {
  id: 'earth',
  name: 'Earth',
  type: 'planet',
  orbit: 1,
  difficulty: 'L1',
  brief: 'Home base and the launchpad.',
  minerals: [],
}

/** Progress at which the side boosters are spent and drop away. 0.28 keeps them through ignition and the lower atmosphere. */
export const BOOSTER_SEPARATION_PROGRESS = 0.28

/** Side boosters are spent after separation, and a return leg never shows them again. */
export function boostersSeparated(input: { stage?: VehicleStage; returning?: boolean; progress: number }): boolean {
  return !!input.returning || (input.stage !== undefined && input.stage !== 'stack') || input.progress >= BOOSTER_SEPARATION_PROGRESS
}

export interface WorkshopSocket {
  /** Percentage across the cutaway (0-100). */
  x: number
  /** Percentage down the cutaway (0-100). */
  y: number
}

/**
 * Measured against the 1200 × 500 Explorer cutaway
 * (`web/public/game/assets/ships/containers/sr1_cutaway.png`). The hull is drawn
 * horizontally: nose left, engine bell right, the two long tanks above and below
 * the mid bay. Only hulls with measured sockets get module hotspots; the other
 * hulls keep their own art and no invented overlays.
 */
export const EXPLORER_SOCKETS: Record<BuilderSlotId, WorkshopSocket> = {
  engine: { x: 94.2, y: 50 },
  'fuel-tank': { x: 58.0, y: 13.0 },
  'cargo-hold': { x: 45.0, y: 50 },
  'mining-laser': { x: 18.0, y: 50 },
  booster: { x: 86.7, y: 17.8 },
  lander: { x: 80.5, y: 46.5 },
}

/** Sockets by hull. No entry means this hull has no measured modular art, so the Workshop must not fake one. */
export const WORKSHOP_SOCKETS: Partial<Record<string, Record<BuilderSlotId, WorkshopSocket>>> = {
  explorer: EXPLORER_SOCKETS,
}

/**
 * The launch art is measured too: the Explorer stack is the 169 × 450 multistage
 * sprite, nozzle at the bottom centre. Prospector and Surveyor use their own
 * exterior art turned to stand upright; no modular stage art is invented for them.
 */
export interface LaunchArt {
  src: string
  /** Width / height before rotation. */
  aspect: number
  /** Rotate the horizontal exterior art 90° clockwise to stand it up. */
  rotated: boolean
  /** The art shows the full stack with side boosters, so it can separate during ascent. */
  stacked: boolean
  /** Nozzle in display space, as a fraction of the drawn box. */
  nozzle: { x: number; y: number }
  flameWidth: number
  flameHeight: number
}

export const EXPLORER_UPPER_STAGE_FRAME = { x: 44, y: 0, width: 58, height: 166 } as const

export function launchArtFor(rocketId: string | undefined, fallbackImage?: string): LaunchArt {
  const inferredId = Object.entries(ROCKET_ASSETS).find(([, asset]) => asset.exterior === fallbackImage)?.[0]
  const id = rocketId && Object.hasOwn(ROCKET_ASSETS, rocketId) ? rocketId : inferredId ?? 'explorer'
  if (id === 'explorer') {
    return { src: LAUNCH_ROCKET_SPRITE, aspect: 169 / 450, rotated: false, stacked: true, nozzle: { x: 73 / 169, y: 445 / 450 }, flameWidth: .26, flameHeight: .34 }
  }
  const exterior = ROCKET_ASSETS[id as keyof typeof ROCKET_ASSETS].exterior
  return { src: exterior, aspect: id === 'surveyor' ? 2172 / 724 : 496 / 193, rotated: true, stacked: false, nozzle: { x: .5, y: id === 'surveyor' ? 2160 / 2172 : 1 }, flameWidth: .26, flameHeight: .34 }
}

/** Everything a vehicle needs at runtime. Kept in one place so no screen resolves hull art on its own. */
export function vehicleAssetPaths(rocketId: string): string[] {
  const assets = ROCKET_ASSETS[(rocketId as keyof typeof ROCKET_ASSETS)] ?? ROCKET_ASSETS.explorer
  return [
    ...new Set([assets.exterior, assets.upper]),
    assets.blueprint,
    '/game/assets/rockets/parts/lander-module-t1_icon.png',
    LAUNCH_ROCKET_SPRITE,
  ]
}

export function landerPartId(loadout: BuilderLoadout): string | undefined {
  return partIdForSlot(loadout, BUILDER_SLOTS[5])
}

/**
 * The staged vehicle for this exact mission and target. A selection left over
 * from another job never counts as prepared, so changing target cannot reuse
 * the previous rocket or its payload.
 */
export function activeStagedRocket(
  player: Pick<Player, 'stagedRockets' | 'selectedStagedRocketId'>,
  missionId: string | null | undefined,
  targetId: string | null | undefined,
): StagedRocket | undefined {
  if (!missionId || !targetId) return undefined
  const forJob = (vehicle: StagedRocket) => vehicle.missionId === missionId && vehicle.targetId === targetId
  return player.stagedRockets?.find(vehicle => vehicle.id === player.selectedStagedRocketId && forJob(vehicle))
    ?? player.stagedRockets?.find(forJob)
}

export function assembledVehicle(input: {
  id: string
  rocketId: string
  rocket: RocketConfig
  loadout: BuilderLoadout
  payload?: MissionPayload | null
  targetId: string
  deliveryTargetId?: string | null
  stage?: VehicleStage
}): AssembledVehicle {
  return {
    id: input.id,
    rocketId: input.rocketId,
    rocket: input.rocket,
    loadout: input.loadout,
    payload: input.payload ?? null,
    targetId: input.targetId,
    deliveryTargetId: input.deliveryTargetId ?? null,
    stage: input.stage ?? 'stack',
    landerFitted: !!landerPartId(input.loadout),
  }
}

/**
 * The loadout a staged vehicle owns. A vehicle pins its fit when it rolls onto
 * the pad, so later Workshop edits cannot change a rocket that is already
 * fuelled and waiting. Older saves without a pin fall back to the current fit.
 */
export function stagedLoadout(staged: Pick<StagedRocket, 'loadout'>, player: Pick<Player, 'shipCustomizerParts'>): BuilderLoadout {
  return asLoadout(staged.loadout ?? player.shipCustomizerParts)
}

/** Pin the current Workshop fit onto a staged vehicle. */
export function pinStagedLoadout(staged: StagedRocket, loadout: BuilderLoadout): StagedRocket {
  return { ...staged, loadout: asLoadout(loadout) }
}

/** The loadout of the vehicle in hand: the active run, then the selected staged rocket, then the Workshop fit. */
export function vehicleLoadout(player: Player): BuilderLoadout {
  return activeVehicleFor(player)?.loadout ?? asLoadout(player.shipCustomizerParts)
}

/** True when the vehicle in hand carries the fitted lander. */
export function vehicleLanderFitted(player: Player): boolean {
  return activeVehicleFor(player)?.landerFitted ?? !!landerPartId(asLoadout(player.shipCustomizerParts))
}

/** The vehicle a staged record stands for, with the loadout pinned to that vehicle. */
export function assembledVehicleFromStaged(staged: StagedRocket, player: Pick<Player, 'shipCustomizerParts'>): AssembledVehicle {
  return assembledVehicle({
    id: staged.id,
    rocketId: staged.rocketId,
    rocket: staged.rocket,
    loadout: stagedLoadout(staged, player),
    payload: staged.payload ?? null,
    targetId: staged.targetId,
    deliveryTargetId: staged.deliveryTargetId ?? null,
    stage: staged.stage ?? 'stack',
  })
}

/** The current run's vehicle first, then the selected staged vehicle. Old saves fall back cleanly. */
export function activeVehicleFor(player: Player): AssembledVehicle | null {
  if (player.activeVehicle) return player.activeVehicle
  const staged = player.stagedRockets?.find(vehicle => vehicle.id === player.selectedStagedRocketId)
  return staged ? assembledVehicleFromStaged(staged, player) : null
}

/** The vehicle as it is at launch, with the job it is fitted for. */
export function launchVehicle(
  staged: StagedRocket,
  player: Pick<Player, 'shipCustomizerParts'>,
  mission: Mission,
  target: Pick<Target, 'id'>,
  deliveryTargetId?: string | null,
): AssembledVehicle {
  return assembledVehicle({
    id: staged.id,
    rocketId: staged.rocketId,
    rocket: staged.rocket,
    loadout: stagedLoadout(staged, player),
    payload: staged.payload ?? mission.payload ?? null,
    targetId: target.id,
    deliveryTargetId: deliveryTargetId ?? staged.deliveryTargetId ?? null,
    stage: 'stack',
  })
}

export type RequiredEquipment = 'lander'

/**
 * A mission that puts a crewed lander on a surface needs one fitted. Orbital
 * payloads (satellites, probes, exoplanet flybys) do not. A custom plan with a
 * landing zone is a surface job even when the catalogue mission is generic.
 */
export function requiredEquipmentFor(mission: Mission): RequiredEquipment[] {
  const required: RequiredEquipment[] = []
  if (mission.requires.lander || mission.payload?.type === 'rover' || mission.customPlan?.zone !== undefined) required.push('lander')
  return required
}

export function equipmentProblem(equipment: RequiredEquipment): string {
  return equipment === 'lander'
    ? 'Fit a lander module in the Workshop before this surface mission can launch.'
    : 'Fit the required equipment before launch.'
}

export interface VehicleReadiness {
  ok: boolean
  problems: string[]
  holds: BuildHold[]
  missingEquipment: RequiredEquipment[]
  check: BuildCheck
}

/**
 * The one launch check. It counts the assembled vehicle's own parts and the
 * fitted loadout, then adds any required equipment that is not on the vehicle.
 * Nothing that spends funds or cargo may run before this returns `ok`.
 */
export function vehicleReadiness(input: {
  mission: Mission
  target: Target
  vehicle: Pick<AssembledVehicle, 'rocket' | 'loadout' | 'landerFitted'>
  player: Pick<Player, 'missionsDone' | 'agencyLevels' | 'communityBonus' | 'placed' | 'controlBuilt'>
  catalog: Pick<Catalog, 'parts'>
}): VehicleReadiness {
  const check = validateBuild({
    mission: input.mission,
    target: input.target,
    rocket: input.vehicle.rocket,
    parts: input.catalog.parts,
    loadoutBonus: loadoutBonuses(input.vehicle.loadout),
    fuelFraction: communityBonusRate(input.player).fuel,
    launchpadLevel: agencyTier(input.player, 'launch'),
  })
  const missingEquipment = requiredEquipmentFor(input.mission).filter(equipment => equipment === 'lander' && !input.vehicle.landerFitted)
  const problems = [...check.problems, ...missingEquipment.map(equipmentProblem)]
  return { ok: problems.length === 0, problems, holds: check.holds ?? [], missingEquipment, check }
}

/** What stops a player buying this hull for this job. A null result means the purchase can go ahead. */
export function vehiclePurchaseBlock(input: {
  mission: Mission
  target: Target
  modelId: string
  player: Pick<Player, 'missionsDone' | 'unlockedBlueprints' | 'agencyLevels' | 'communityBonus' | 'placed' | 'controlBuilt' | 'shipCustomizerParts'>
  catalog: Pick<Catalog, 'parts'>
  /** Custom Workshop builds still need unlock and pad level, but not mission fit. */
  allowUnfit?: boolean
}): string | null {
  const model = ROCKET_MODELS.find(candidate => candidate.id === input.modelId)
  if (!model) return 'That rocket blueprint is no longer available.'
  if (!rocketUnlocked(model, input.player)) return 'That rocket is not unlocked yet.'
  if (rocketPadLevel(model) > agencyTier(input.player, 'launch')) return `That rocket needs Launchpad level ${rocketPadLevel(model)}.`
  if (input.allowUnfit) return null
  const rocket = rocketConfigForModel(model)
  if (input.mission.payload?.type === 'rover') rocket.drill = 'cargo-module-t1'
  const readiness = vehicleReadiness({
    mission: input.mission,
    target: input.target,
    vehicle: { rocket, loadout: asLoadout(input.player.shipCustomizerParts), landerFitted: !!landerPartId(asLoadout(input.player.shipCustomizerParts)) },
    player: input.player,
    catalog: input.catalog,
  })
  return readiness.ok ? null : readiness.problems[0] ?? 'This rocket cannot fly the selected mission.'
}

/** One destination rule for flight and landing. A return leg always shows Earth, never the body the player left. */
export function transitDestination(
  targets: readonly Target[],
  input: { targetId: string | null; deliveryTargetId?: string | null; headingToDelivery?: boolean; returningToEarth?: boolean },
): Target | null {
  if (input.returningToEarth) return EARTH_TARGET
  if (input.headingToDelivery && input.deliveryTargetId) {
    return targets.find(target => target.id === input.deliveryTargetId) ?? null
  }
  return input.targetId ? targets.find(target => target.id === input.targetId) ?? null : null
}

/** The highest-tier loadout a mission count can unlock. Used to prove a mission has at least one flyable fit. */
export function fullestLoadout(missionsDone = Number.MAX_SAFE_INTEGER): BuilderLoadout {
  let loadout: BuilderLoadout = {}
  for (const slot of BUILDER_SLOTS) {
    const part = allPartsForSlot(slot).filter(candidate => (candidate.unlockedAtMissions ?? 0) <= missionsDone).at(-1)
    if (part) loadout = installSlot(loadout, slot, part.id)
  }
  return loadout
}

/** Models that can fly a mission with a given loadout. Locked models are included: this is a catalogue check. */
export function rocketModelsForMission(
  mission: Mission,
  target: Target,
  loadout: BuilderLoadout,
  catalog: Pick<Catalog, 'parts'>,
): string[] {
  return ROCKET_MODELS
    .filter(model => !model.locked)
    .filter(model => {
      const rocket = rocketConfigForModel(model)
      if (mission.payload?.type === 'rover') rocket.drill = 'cargo-module-t1'
      return validateBuild({
        mission,
        target,
        rocket,
        parts: catalog.parts,
        loadoutBonus: loadoutBonuses(loadout),
        launchpadLevel: 3,
      }).ok && (requiredEquipmentFor(mission).includes('lander') ? !!landerPartId(loadout) : true)
    })
    .map(model => model.id)
}

/** Carry the stage state through a paused run. */
export function snapshotVehicle(vehicle: AssembledVehicle | undefined): AssembledVehicle | undefined {
  return vehicle ? { ...vehicle } : undefined
}

export function restoredVehicle(snapshot: MissionRunSnapshot): AssembledVehicle | undefined {
  return snapshot.activeVehicle ? { ...snapshot.activeVehicle } : undefined
}
