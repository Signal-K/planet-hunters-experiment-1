import { isInnerSystemBody } from '@/lib/inner-system'
import { missionLocationGate, hasFlybyMission } from '@/lib/mission-order'
import { communityWorlds } from '@/lib/agency/community'
import type { GameState, Player, StagedRocket } from '@/lib/game-types'
import { hasAgencyUnlock } from '@/lib/agency/construction-translation'
import type { Mission, MineralMeta, RocketConfig, RocketModel, Target } from '@/lib/data/types'
import type { Catalog } from '@/lib/catalog'
import { ROCKET_MODELS, rocketConfigForModel } from '@/lib/data/rockets'
import { isArtifactMineralId } from '@/lib/data/minerals'
import { agencyRocket } from '@/lib/rockets'
import { rocketBuilderStats, asLoadout, type BuilderLoadout } from '@/lib/launchpad/rocketBuilder'
import { equipmentProblem, landerPartId, requiredEquipmentFor, stagedLoadout, vehicleReadiness } from '@/lib/launchpad/vehicle'
import { communityBonusRate } from '@/lib/research/marketplace'
import { travelDurationMs, MISSION_ORBIT_MS } from '@/lib/data/flight'
import { supportsMissionAtTarget } from '@/lib/data/mission-locations'
import { MISSION_ZONES, type MissionZone } from '@/lib/data/mission-zone'
import { supportsSolarField } from '@/lib/takeon/solarField'
import { eligibleOutpostRovers, hasOutpostAtTarget } from '@/lib/systems/MiningSettlementSystem'
import { LANDNAM_TO_TAKEON_MINERAL } from '@/lib/takeon/minerals'
import { marketplaceOrdersForPlan, marketplaceOrder, OUTPOST_KIT } from '@/lib/marketplace'
import { formatCurrency } from '@/lib/format'

export type PlannedWork = 'mine' | 'survey' | 'deliver'
export interface MissionPlan { id: string; targetId: string; work: PlannedWork; mineral: string; amount: number; createdAt: number; zone?: MissionZone; loadRover?: boolean; outpostKit?: boolean }
export interface DeliveryReceipt { targetId: string; cargo: Record<string, number>; at: number; zone?: MissionZone }
export const CONSTRUCTION_PARTS_REQUIREMENTS: Readonly<Record<string, number>> = OUTPOST_KIT

/** Everything a delivery plan puts in the rocket hold. */
export function planCargoManifest(plan: MissionPlan | undefined): Record<string, number> {
  if (!plan || plan.work !== 'deliver') return {}
  if (plan.outpostKit) return { ...CONSTRUCTION_PARTS_REQUIREMENTS }
  return { [plan.mineral]: plan.amount }
}

/** True when a delivery manifest matches the plan exactly. */
export function manifestMatchesPlan(plan: MissionPlan | undefined, manifest: Record<string, number>): boolean {
  if (!plan || plan.work !== 'deliver') return false
  const expected = planCargoManifest(plan)
  const keys = Object.keys(expected)
  return keys.length === Object.keys(manifest).length && keys.every(key => manifest[key] === expected[key])
}

export function isRoverSetupPlan(plan: MissionPlan | undefined, targetId: string, player: Pick<Player, 'outposts'>): boolean {
  return !!plan && plan.work === 'mine' && plan.loadRover === true && plan.targetId === targetId && hasOutpostAtTarget(player, targetId)
}

export function isLoadedRoverReadyForDispatch(plan: MissionPlan | undefined, targetId: string, player: Pick<Player, 'outposts' | 'stagedRockets' | 'selectedStagedRocketId'>): boolean {
  if (!plan || !isRoverSetupPlan(plan, targetId, player)) return false
  const vehicle = eligibleOutpostRovers(player, targetId).find(candidate => candidate.id === player.selectedStagedRocketId)
  return !!vehicle && vehicle.missionId === plan.id
}

export function roverDispatchVehicleLabel(vehicle: Pick<StagedRocket, 'payload' | 'rocketId'>, index = 0, count = 1): string {
  const rocketName = ROCKET_MODELS.find(model => model.id === vehicle.rocketId)?.name ?? 'launch vehicle'
  return `${vehicle.payload?.name ?? 'Surface rover'} · ${rocketName}${count > 1 ? ` · vehicle ${index + 1}` : ''}`
}

/** The plan opened by the Mission Board's explicit outpost action. */
export function outpostMissionPlan(target: Target): MissionPlan | null {
  if (target.id === 'venus' || !supportsSolarField(target.id)) return null
  return { id: 'self-plan-outpost-draft', targetId: target.id, work: 'mine', mineral: target.minerals[0] ?? '', amount: 1, createdAt: 0, zone: 'prime' }
}
export function sanitizeMissionPlans(raw: unknown): Record<string, MissionPlan> {
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(Object.entries(raw).filter(([id, value]) => {
    const p = value as MissionPlan
    return p && id === p.id && /^self-plan-[a-zA-Z0-9-]+$/.test(id) && typeof p.targetId === 'string' && typeof p.mineral === 'string'
      && ['mine', 'survey', 'deliver'].includes(p.work) && Number.isInteger(p.amount) && p.amount >= 1 && p.amount <= (p.work === 'survey' ? 24 : 999)
      && Number.isFinite(p.createdAt) && (p.loadRover === undefined || typeof p.loadRover === 'boolean')
      && (p.outpostKit === undefined || typeof p.outpostKit === 'boolean')
  }).map(([id, value]) => {
    const plan = value as MissionPlan
    if (plan.zone !== undefined && !MISSION_ZONES.includes(plan.zone)) {
      const { zone: _invalid, ...legacy } = plan
      return [id, legacy]
    }
    return [id, plan]
  }))
}
export function missionFromPlan(plan: MissionPlan, target: Target, minerals: Record<string, MineralMeta>): Mission {
  const meta = minerals[plan.mineral]
  const cargo = planCargoManifest(plan)
  const units = plan.work === 'deliver'
    ? Object.entries(cargo).reduce((total, [id, amount]) => total + amount * (minerals[id]?.cargoUnits ?? 1), 0)
    : plan.amount * (meta?.cargoUnits ?? 1)
  const verb = plan.work === 'mine' ? 'Mine' : plan.work === 'survey' ? 'Survey' : 'Deliver to'
  return {
    id: plan.id, customPlan: plan,
    title: plan.work === 'deliver' && plan.zone
      ? plan.outpostKit ? `Ship outpost kit to ${target.name} · ${plan.zone} site` : `Ship ${meta?.name ?? plan.mineral} to ${target.name} · ${plan.zone} site`
      : `${verb} ${target.name}`,
    brief: plan.work === 'survey'
      ? `Leave a probe in orbit to map ${plan.amount} sectors.`
      : plan.work === 'deliver'
        ? plan.outpostKit
          ? `Carry the complete outpost kit — 4 aluminium, 4 silicon and 2 nickel — from Earth to the saved ${plan.zone ?? 'landing'} landing site at ${target.name}. The kit loads into the rocket hold and builds the foundation on landing.`
          : plan.zone ? `Carry ${plan.amount} ${meta?.name ?? plan.mineral} from Earth to the saved ${plan.zone} landing site at ${target.name}. Site storage will hold the parts for construction.` : `Carry ${plan.amount} ${meta?.name ?? plan.mineral} from your Surface Silo to your forward cache at ${target.name}. Cargo loads at launch.`
        : `Mine what you find at ${target.name} and bring your haul home.`,
    tag: 'PROGRAM', category: plan.work === 'mine' ? 'free-mining' : 'explore', difficulty: target.difficulty,
    locked: false, sequence: 99, targetId: target.id,
    ...(plan.work === 'deliver' ? { deliveryTargetId: target.id } : {}),
    ...(plan.work === 'survey' ? { payload: { type: 'satellite' as const, name: `Survey probe · ${plan.amount} sectors`, cargoCost: 0, instrumentId: 'survey-probe' as const } } : {}),
    ...(plan.work === 'mine' && plan.loadRover ? { payload: { type: 'rover' as const, name: 'TakeOn surface rover', cargoCost: 0 } } : {}),
    ...(plan.work !== 'mine' ? { programReward: { researchXP: 0, outcome: plan.work === 'survey' ? `Probe in orbit at ${target.name} · mapping ${plan.amount} sectors` : plan.outpostKit ? `Outpost kit delivered to the saved ${plan.zone ?? 'landing'} construction site at ${target.name}` : plan.zone ? `${plan.amount} ${meta?.name ?? plan.mineral} delivered to the saved ${plan.zone} construction site at ${target.name}` : `${plan.amount} ${meta?.name ?? plan.mineral} delivered to your forward cache at ${target.name}` } } : {}),
    requires: { minerals: cargo, cargo_min: plan.work === 'deliver' ? (plan.outpostKit ? Object.keys(cargo).length : units) : 1, drill_tier: 1, max_orbit: target.orbit },
    payout: { francs: 0, affinity: 0 },
  }
}
/** Resolve a saved plan that is not shown as a normal catalog mission (survey or visual outpost kit) for launch review. */
export function missionForSavedPlan(plan: MissionPlan | undefined, catalog: Pick<Catalog, 'targets' | 'minerals'>): Mission | null {
  if (!plan || (plan.work !== 'survey' && !(plan.work === 'deliver' && plan.outpostKit))) return null
  const target = catalog.targets.find(item => item.id === plan.targetId)
  return target ? missionFromPlan(plan, target, catalog.minerals) : null
}
export function plannerTargets(player: Player, catalog: Catalog, work: PlannedWork): Target[] {
  const fitted = asLoadout(player.shipCustomizerParts)
  const landerFitted = !!landerPartId(fitted)
  const range = Math.max(0, ...plannerRockets(player).map(model => rocketBuilderStats(rocketConfigForModel(model), fitted, catalog.parts, communityBonusRate(player).fuel).range))
  const confirmed = work === 'survey' ? communityWorlds(player.agencyCommunity) : []
  const baseTargets = work === 'survey'
    ? catalog.targets.filter(target => isInnerSystemBody(target.id))
    : catalog.targets.filter(target => target.type === 'asteroid' || (target.type === 'planet'
      && target.id !== 'earth' && !target.id.startsWith('earth-orbit-')
      && !target.id.endsWith('-shower-field') && !target.id.startsWith('discovered-')))
  const targets = [...baseTargets, ...confirmed]
  return targets.filter(target => target.minerals.length > 0 && ['asteroid', 'planet', 'exoplanet'].includes(target.type) && target.orbit <= range
    && supportsMissionAtTarget(missionFromPlan({ id: 'self-plan-range', targetId: target.id, work, mineral: '', amount: 1, createdAt: 0 }, target, catalog.minerals), target)
    && (work === 'survey' || target.id !== 'venus')
    // The pad's own launch rule: hull, fitted loadout and any required equipment.
    && plannerRockets(player).some(model => vehicleReadiness({
      mission: missionFromPlan({ id: 'self-plan-range', targetId: target.id, work, mineral: '', amount: 1, createdAt: 0 }, target, catalog.minerals),
      target,
      vehicle: { rocket: rocketConfigForModel(model), loadout: fitted, landerFitted },
      player, catalog,
    }).ok)).sort((a, b) => a.orbit - b.orbit || a.name.localeCompare(b.name))
}
export function plannerMinerals(player: Player, target: Target | undefined, catalog: Catalog, work: PlannedWork): string[] {
  if (work === 'survey') return []
  return Object.keys(catalog.minerals).filter(id => !isArtifactMineralId(id) && (catalog.minerals[id].cargoUnits ?? 1) > 0 && (work === 'mine' ? target?.minerals.includes(id) : true))
}
export function planQuote(plan: MissionPlan, player: Player, catalog: Catalog) {
  const target = plannerTargets(player, catalog, plan.work).find(target => target.id === plan.targetId)
  const issues: string[] = []
  if (!player.explorationUnlocked) issues.push('Finish training to plan your own mission.')
  if (!target) issues.push('Choose a reachable destination for this work.')
  if (target) {
    const gate = missionLocationGate(player, { id: plan.id, customPlan: plan, targetId: target.id, deliveryTargetId: plan.work === 'deliver' ? target.id : undefined }, target.id, hasFlybyMission(catalog, target.id), target.name)
    if (gate) issues.push(gate.line)
  }

  if (plan.zone !== undefined && (plan.work === 'survey' || !supportsSolarField(plan.targetId))) issues.push('This landing site is only available for supported surface destinations.')
  if (plan.zone !== undefined && plan.work === 'deliver' && !LANDNAM_TO_TAKEON_MINERAL[plan.mineral]) issues.push('Choose cargo supported by the surface rover.')
  if (plan.zone !== undefined && plan.work === 'deliver' && player.landedSites?.[plan.targetId] && player.landedSites[plan.targetId].zone !== plan.zone) issues.push('Choose the same site where the lander touched down.')
  if (plan.zone !== undefined && plan.work === 'deliver' && player.landedSites?.[plan.targetId] && !['aluminium', 'silicon', 'nickel'].includes(plan.mineral)) issues.push('Choose aluminium, silicon or nickel for the habitat foundation shipment.')
  if (plan.outpostKit && plan.work === 'deliver' && plan.zone !== undefined && player.landedSites?.[plan.targetId]?.zone === plan.zone) {
    const delivered = constructionShipments(player, plan.targetId, plan.zone)
    const existing = Object.values(delivered).reduce((sum, amount) => sum + amount, 0)
    const manifestUnits = Object.values(planCargoManifest(plan)).reduce((sum, amount) => sum + amount, 0)
    if (constructionPartsDelivered(player, plan.targetId, plan.zone)) issues.push(`The ${plan.zone} site already has all the parts it needs for construction.`)
    // The landing-site rover holds 10 units. The full kit is 10 units, so it can
    // only be unloaded into an empty site hold; existing stock blocks the kit.
    else if (existing > 0) issues.push(`This site already holds ${existing} construction units. The full kit needs ${manifestUnits} free hold slots; ship only the remaining parts instead.`)
  }
  if (!plan.outpostKit && plan.zone !== undefined && plan.work === 'deliver' && player.landedSites?.[plan.targetId]?.zone === plan.zone && Object.prototype.hasOwnProperty.call(CONSTRUCTION_PARTS_REQUIREMENTS, plan.mineral)) {
    const delivered = constructionShipments(player, plan.targetId, plan.zone)[plan.mineral] ?? 0
    const remaining = Math.max(0, (CONSTRUCTION_PARTS_REQUIREMENTS[plan.mineral] ?? 0) - delivered)
    const name = catalog.minerals[plan.mineral]?.name ?? plan.mineral
    if (remaining <= 0) issues.push(`The ${plan.zone} site already has all the ${name} it needs for construction.`)
    else if (plan.amount !== remaining) issues.push(`This site needs ${remaining} ${name} for construction. Load all ${remaining} in one shipment.`)
  }
  if (plan.work !== 'mine' && (!Number.isInteger(plan.amount) || plan.amount < 1 || plan.amount > (plan.work === 'survey' ? 24 : 999))) issues.push(plan.work === 'survey' ? 'Choose 1–24 sectors.' : 'Choose a whole amount from 1 to 999.')
  if (plan.work === 'deliver' && !plannerMinerals(player, target, catalog, plan.work).includes(plan.mineral)) issues.push('Choose available ore for this work.')
  const marketplaceOrders = marketplaceOrdersForPlan(plan, player.stash)
  const marketplaceFee = marketplaceOrders.reduce((sum, order) => sum + order.fee, 0)
  if (marketplaceFee > (player.francs ?? 0)) issues.push(`Marketplace order costs ${formatCurrency(marketplaceFee, { compact: true })}; you have ${formatCurrency(player.francs ?? 0, { compact: true })}.`)
  if (plan.work === 'survey' && !hasAgencyUnlock(player, 'data-hub')) issues.push('Build the control station to launch a survey probe.')
  if (plan.work === 'survey' && player.probes?.[plan.targetId]) issues.push('A probe already orbits this body.')
  const mission = target ? missionFromPlan(plan, target, catalog.minerals) : null
  const fit = planFit(player, plan)
  const missingLander = !!mission && requiredEquipmentFor(mission).includes('lander') && !fit.landerFitted
  if (missingLander) issues.push(equipmentProblem('lander'))
  const candidates = fit.rocket ? (fit.model ? [fit.model] : []) : plannerRockets(player)
  const models = mission && target ? candidates.filter(model => vehicleReadiness({
    mission, target,
    // A vehicle already on the pad is judged exactly as the pad will judge it.
    vehicle: { rocket: fit.rocket ?? rocketConfigForModel(model), loadout: fit.loadout, landerFitted: fit.landerFitted },
    player, catalog,
  }).ok) : []
  // Say the one thing that is missing: a lander is more actionable than the hull list.
  if (mission && !models.length && !missingLander) issues.push(`No available rocket fits: ${mission.requires.cargo_min} U cargo, orbit ${target!.orbit}, laser T${mission.requires.drill_tier}.`)
  return { target, mission, issues, rocket: models[0], marketplaceOrders, marketplaceFee,
    outboundMs: target ? travelDurationMs(target, MISSION_ORBIT_MS) : 0 }
}
/** Load from Earth exactly at launch, after all launch guards. Plans never reserve ore. */
export function loadPlannedCargo(state: GameState, mission: Mission, hasFlyby = true): GameState | null {
  const plan = mission.customPlan
  if (!plan) return state
  if (!state.player.explorationUnlocked || state.player.activeMission || (state.screen !== 'fab' && state.screen !== 'launchpad' && !(state.screen === 'rocket-buy' && state.player.stagedRockets?.some(vehicle => vehicle.id === state.player.selectedStagedRocketId && vehicle.location === 'launchpad')))) return null
  if (missionLocationGate(state.player, mission, plan.targetId, hasFlyby)) return null
  if (plan.work === 'survey' && !hasAgencyUnlock(state.player, 'data-hub')) return null
  if (plan.work === 'survey' && state.player.probes?.[plan.targetId]) return null
  const stash = { ...(state.player.stash ?? {}) }
  let francs = state.player.francs ?? 0
  const manifest = planCargoManifest(plan)
  if (plan.work === 'deliver') {
    const orders = Object.entries(manifest).map(([mineral, amount]) => marketplaceOrder(mineral, amount, stash))
    const fee = orders.reduce((sum, order) => sum + order.fee, 0)
    if (fee > francs) return null
    francs -= fee
    const afterStash = { ...stash }
    for (const order of orders) afterStash[order.mineral] = Math.max(0, (afterStash[order.mineral] ?? 0) - order.fromSilo)
    Object.assign(stash, afterStash)
  }
  return { ...state, deliveryTargetId: mission.deliveryTargetId ?? null, lastCargo: plan.work === 'deliver' ? manifest : null, deliveredCargo: null,
    player: { ...state.player, francs, stash, headingToDelivery: plan.work === 'deliver', returningToEarth: false, debriefPending: false, cargoSettledOffworld: false, homeDeliveryPending: false } }
}
export function sanitizeDeliveryReceipts(raw: Player['deliveryReceipts']): NonNullable<Player['deliveryReceipts']> {
  return Object.fromEntries(Object.entries(raw ?? {}).filter(([, receipt]) => receipt && typeof receipt.targetId === 'string' && Number.isFinite(receipt.at) && receipt.cargo && Object.values(receipt.cargo).every(n => Number.isFinite(n) && Number.isInteger(n) && n > 0) && (receipt.zone === undefined || MISSION_ZONES.includes(receipt.zone))))
}
export function deliveryCache(player: Pick<Player, 'deliveryReceipts'>, targetId: string): Record<string, number> {
  const cargo: Record<string, number> = {}
  for (const receipt of Object.values(player.deliveryReceipts ?? {})) if (receipt.targetId === targetId) for (const [id, n] of Object.entries(receipt.cargo)) cargo[id] = (cargo[id] ?? 0) + n
  return cargo
}

export function constructionShipments(player: Pick<Player, 'deliveryReceipts'>, targetId: string, zone: MissionZone): Record<string, number> {
  const delivered: Record<string, number> = {}
  for (const receipt of Object.values(player.deliveryReceipts ?? {})) {
    if (receipt.targetId !== targetId || receipt.zone !== zone) continue
    for (const [mineral, amount] of Object.entries(receipt.cargo)) delivered[mineral] = (delivered[mineral] ?? 0) + amount
  }
  return delivered
}
export function constructionPartsDelivered(player: Pick<Player, 'deliveryReceipts'>, targetId: string, zone: MissionZone): boolean {
  const delivered = constructionShipments(player, targetId, zone)
  return Object.entries(CONSTRUCTION_PARTS_REQUIREMENTS).every(([mineral, amount]) => (delivered[mineral] ?? 0) >= amount)
}

function plannerRockets(player: Player): RocketModel[] {
  return [agencyRocket(player)]
}

interface PlanFit {
  loadout: BuilderLoadout
  landerFitted: boolean
  /** The pad vehicle's hull, when one is already prepared for this plan. */
  rocket: RocketConfig | null
  model: RocketModel | null
}

/**
 * The fit the saved plan will launch with. When the plan's vehicle is already on
 * the pad, its pinned hull and loadout win; a hangar or new vehicle will take the
 * bench fit when it rolls out. This keeps the planner and the pad on one rule.
 */
function planFit(player: Player, plan: MissionPlan): PlanFit {
  const padVehicle = player.stagedRockets?.find(vehicle => vehicle.location === 'launchpad'
    && vehicle.missionId === plan.id && vehicle.targetId === plan.targetId)
  const loadout = padVehicle ? stagedLoadout(padVehicle, player) : asLoadout(player.shipCustomizerParts)
  return {
    loadout,
    landerFitted: !!landerPartId(loadout),
    rocket: padVehicle?.rocket ?? null,
    model: padVehicle ? ROCKET_MODELS.find(model => model.id === padVehicle.rocketId) ?? null : null,
  }
}
