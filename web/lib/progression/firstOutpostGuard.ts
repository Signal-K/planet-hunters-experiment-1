import { agencyTier } from '@/lib/agency/construction-translation'
import { calibrateOnboardingPayout } from '@/lib/data/payouts'
import { PARTS } from '@/lib/data/parts'
import { ROCKET_MODELS, rocketConfigForModel, rocketPadLevel, rocketUnlocked } from '@/lib/data/rockets'
import { TARGETS } from '@/lib/data/targets'
import type { Mission, Target } from '@/lib/data/types'
import { formatCurrency } from '@/lib/format'
import type { Player, StagedRocket } from '@/lib/game-types'
import { asLoadout, rocketBuilderStats, type BuilderLoadout } from '@/lib/launchpad/rocketBuilder'
import { landerPartId } from '@/lib/launchpad/vehicle'
import { workshopPartPrice } from '@/lib/launchpad/workshop'
import { CONSTRUCTION_PARTS_REQUIREMENTS, constructionShipments } from '@/lib/mission-planner'
import { marketplaceOrder } from '@/lib/marketplace'
import { orbiterComplete, surfaceLandingComplete } from '@/lib/mission-order'
import { clientContractsUnlocked } from '@/lib/progression/playerOutpost'
import { communityBonusRate } from '@/lib/research/marketplace'
import { rocketPrice } from '@/lib/rockets'
import { flybyComplete, locationScanned } from '@/lib/systems/SurveyScanSystem'
import { supportsSolarField } from '@/lib/takeon/solarField'

/** The ordered event steps that unlock the first outpost on a supported body. */
export type FirstOutpostStep = 'scan' | 'flyby' | 'orbiter' | 'lander' | 'parts'

export interface FirstOutpostAdvance {
  targetId: string
  step: FirstOutpostStep
}

export interface FirstOutpostRoute {
  targetId: string
  cost: number
  unitRocketCost: number
  moduleCost: number
  partsFee: number
  nextStep: FirstOutpostStep | null
  uncovered: Record<FirstOutpostStep, number>
}

export interface FirstOutpostPurchaseResult {
  active: boolean
  refusal: string | null
  remainingBefore: number
  remainingAfter: number
  futureIncome: number
  shortfallBefore: number
  shortfallAfter: number
  headroom: number
}

export interface FirstOutpostPurchaseInput {
  player: Player
  /** Net Francs charged now. A negative number is a refund. */
  cost: number
  /** Fit after a Workshop change or an unused-fit check. */
  loadoutAfter?: Player['shipCustomizerParts'] | BuilderLoadout
  /** Rocket purchase that pays for the next mandatory step on a target. */
  advance?: FirstOutpostAdvance
}

const LANDER_MODULE_ID = 'lander-module-t1'

function guardActive(player: Player): boolean {
  return !clientContractsUnlocked(player) && Object.keys(player.outposts ?? {}).length === 0
}

function supportedOutpostTargets(): Target[] {
  return TARGETS.filter(target => (target.type === 'planet' || target.type === 'asteroid')
    && target.id !== 'earth'
    && target.id !== 'venus'
    && target.archetype !== 'gas-giant'
    && !target.id.startsWith('earth-orbit-')
    && !target.id.endsWith('-shower-field')
    && supportsSolarField(target.id))
}

/** Francs still guaranteed from the two-mission onboarding payout floor. */
export function remainingOnboardingIncome(missionsDone = 0): number {
  const done = Math.max(0, Math.floor(Number.isFinite(missionsDone) ? missionsDone : 0))
  let total = 0
  for (let i = done; i <= 1; i++) total += calibrateOnboardingPayout(0, i)
  return total
}

/** The outpost step a paid staged rocket can still fly for this target. */
function stagedRocketStep(vehicle: StagedRocket, targetId: string): FirstOutpostStep | null {
  if (vehicle.targetId !== targetId) return null
  if (vehicle.deliveryTargetId === targetId) return 'parts'
  const id = vehicle.missionId ?? ''
  if (id.startsWith('flyby-')) return 'flyby'
  if (id.startsWith('orbiter-') || vehicle.payload?.instrumentId === 'body-orbiter') return 'orbiter'
  if (id.startsWith('lander-')) return 'lander'
  if (vehicle.payload?.instrumentId === 'planet-scan-satellite'
    || id === 'story-planet-scan-satellite-launch'
    || (vehicle.payload?.type === 'satellite' && !vehicle.payload?.instrumentId)) return 'scan'
  return null
}

/** Cheapest hull the player can currently build and fly to this orbit with the given fit. */
function cheapestReachableRocket(player: Player, loadout: BuilderLoadout, target: Target): number | null {
  const pad = agencyTier(player, 'launch')
  const fuel = communityBonusRate(player).fuel
  let best: number | null = null
  for (const model of ROCKET_MODELS) {
    if (model.locked || !rocketUnlocked(model, player) || rocketPadLevel(model) > pad) continue
    const stats = rocketBuilderStats(rocketConfigForModel(model), loadout, PARTS, fuel)
    if (stats.range < target.orbit) continue
    const price = rocketPrice(model, player, {})
    if (best === null || price < best) best = price
  }
  return best
}

/** Minimum remaining Francs to take each supported body from its current state to a finished outpost. */
export function firstOutpostRoutes(player: Player, loadoutOverride?: BuilderLoadout): FirstOutpostRoute[] {
  const loadout = loadoutOverride ?? asLoadout(player.shipCustomizerParts)
  const landerFitted = !!landerPartId(loadout)
  const moduleCost = workshopPartPrice(LANDER_MODULE_ID, player)
  const routes: FirstOutpostRoute[] = []

  for (const target of supportedOutpostTargets()) {
    const unitRocketCost = cheapestReachableRocket(player, loadout, target)
    if (unitRocketCost === null) continue

    const scanned = locationScanned(player, target.id)
    const flybyDone = flybyComplete(player, target.id)
    const landed = surfaceLandingComplete(player, target.id)
    const orbitDone = landed || orbiterComplete(player, target.id)

    let missingByMineral: Record<string, number>
    if (!landed) {
      missingByMineral = { ...CONSTRUCTION_PARTS_REQUIREMENTS }
    } else {
      const zone = player.landedSites?.[target.id]?.zone
      const shipments = zone
        ? constructionShipments(player, target.id, zone)
        : Object.values(player.deliveryReceipts ?? {})
          .filter(receipt => receipt.targetId === target.id)
          .reduce<Record<string, number>>((sum, receipt) => {
            for (const [mineral, amount] of Object.entries(receipt.cargo ?? {})) sum[mineral] = (sum[mineral] ?? 0) + amount
            return sum
          }, {})
      missingByMineral = Object.fromEntries(Object.entries(CONSTRUCTION_PARTS_REQUIREMENTS)
        .map(([mineral, required]) => [mineral, Math.max(0, required - (shipments[mineral] ?? 0))] as const)
        .filter(([, remaining]) => remaining > 0))
    }
    const missingParts = Object.keys(missingByMineral).length
    // Missing construction units are bought from the marketplace at launch.
    const partsFee = Object.entries(missingByMineral).reduce((sum, [mineral, units]) => sum + marketplaceOrder(mineral, units, player.stash).fee, 0)

    const need: Record<FirstOutpostStep, number> = {
      scan: scanned ? 0 : 1,
      flyby: flybyDone ? 0 : 1,
      orbiter: orbitDone ? 0 : 1,
      lander: landed ? 0 : 1,
      // The complete outpost kit flies in one rocket hold.
      parts: missingParts > 0 ? 1 : 0,
    }
    const paid: Record<FirstOutpostStep, number> = { scan: 0, flyby: 0, orbiter: 0, lander: 0, parts: 0 }
    for (const vehicle of player.stagedRockets ?? []) {
      const step = stagedRocketStep(vehicle, target.id)
      if (step) paid[step]++
    }
    const uncovered = {
      scan: Math.max(0, need.scan - paid.scan),
      flyby: Math.max(0, need.flyby - paid.flyby),
      orbiter: Math.max(0, need.orbiter - paid.orbiter),
      lander: Math.max(0, need.lander - paid.lander),
      parts: Math.max(0, need.parts - paid.parts),
    }
    const rockets = Object.values(uncovered).reduce((sum, count) => sum + count, 0)
    const nextStep = need.scan ? 'scan'
      : need.flyby ? 'flyby'
      : need.orbiter ? 'orbiter'
      : need.lander ? 'lander'
      : need.parts > 0 ? 'parts'
      : null

    const needsModule = (!landed || missingParts > 0) && !landerFitted
    routes.push({
      targetId: target.id,
      cost: rockets * unitRocketCost + (needsModule ? moduleCost : 0) + partsFee,
      unitRocketCost,
      moduleCost: needsModule ? moduleCost : 0,
      partsFee,
      nextStep,
      uncovered,
    })
  }
  return routes
}

/** The first-outpost step a mission advances, when it is the next step on its target. */
export function firstOutpostRocketAdvance(
  player: Player,
  mission: Mission | null | undefined,
  targetId: string | null | undefined,
): FirstOutpostAdvance | undefined {
  if (!mission || !targetId || !guardActive(player)) return undefined
  const routes = firstOutpostRoutes(player)
  const route = routes.find(candidate => candidate.targetId === targetId)
  if (!route?.nextStep) return undefined

  let step: FirstOutpostStep | null = null
  if (mission.id.startsWith('flyby-')) step = 'flyby'
  else if (mission.id.startsWith('orbiter-') || mission.payload?.instrumentId === 'body-orbiter') step = 'orbiter'
  else if (mission.id.startsWith('lander-') || mission.requires.lander) step = 'lander'
  else if (mission.customPlan?.work === 'deliver' && mission.customPlan.zone !== undefined) step = 'parts'
  else if (mission.payload?.instrumentId === 'planet-scan-satellite'
    || (mission.payload?.type === 'satellite' && !mission.payload?.instrumentId)) step = 'scan'

  return step && route.uncovered[step] > 0 ? { targetId, step } : undefined
}

/**
 * Check whether a purchase before the first outpost makes the funding gap worse.
 * Mandatory steps that leave the gap unchanged stay available; optional spending
 * is allowed only while the account can still afford the remaining outpost steps.
 */
export function checkFirstOutpostPurchase(input: FirstOutpostPurchaseInput): FirstOutpostPurchaseResult {
  const { player } = input
  const inactive: FirstOutpostPurchaseResult = {
    active: false, refusal: null, remainingBefore: 0, remainingAfter: 0,
    futureIncome: 0, shortfallBefore: 0, shortfallAfter: 0, headroom: 0,
  }
  if (!guardActive(player)) return inactive

  const cost = Number.isFinite(input.cost) ? input.cost : 0
  const francs = Number.isFinite(player.francs) ? player.francs : 0
  const futureIncome = remainingOnboardingIncome(player.missionsDone ?? 0)
  const routesBefore = firstOutpostRoutes(player)
  const remainingBefore = routesBefore.length ? Math.min(...routesBefore.map(route => route.cost)) : 0

  const loadoutAfter = input.loadoutAfter ? asLoadout(input.loadoutAfter) : undefined
  const routesAfter = loadoutAfter ? firstOutpostRoutes(player, loadoutAfter) : routesBefore
  let remainingAfter = routesAfter.length ? Math.min(...routesAfter.map(route => route.cost)) : 0
  if (input.advance && cost > 0) {
    const route = routesAfter.find(candidate => candidate.targetId === input.advance!.targetId)
    if (route && route.uncovered[input.advance.step] > 0) {
      remainingAfter = Math.min(remainingAfter, Math.max(0, route.cost - route.unitRocketCost))
    }
  }

  const shortfallBefore = remainingBefore - (francs + futureIncome)
  const shortfallAfter = remainingAfter - (francs - cost + futureIncome)
  const shortfallWorse = shortfallAfter > 0 && shortfallAfter > shortfallBefore
  const refusal = shortfallWorse
    ? `This choice would leave you ${formatCurrency(Math.ceil(shortfallAfter), { compact: true })} short of finishing your first outpost. You still need ${formatCurrency(Math.ceil(remainingAfter), { compact: true })} for the remaining outpost steps.`
    : null
  return {
    active: true,
    refusal,
    remainingBefore,
    remainingAfter,
    futureIncome,
    shortfallBefore,
    shortfallAfter,
    headroom: Math.max(0, francs + futureIncome - remainingBefore),
  }
}

/** Shortcut for callers that only need the refusal message. */
export function firstOutpostPurchaseRefusal(input: FirstOutpostPurchaseInput): string | null {
  return checkFirstOutpostPurchase(input).refusal
}

/**
 * Check a free change to a paid rocket's job or fit (re-aim, loadout switch).
 * Francs do not move, so the route cost before and after decides whether the
 * change leaves the account short of its first outpost.
 */
export function firstOutpostReaimRefusal(before: Player, after: Player): string | null {
  if (!guardActive(before)) return null
  const futureIncome = remainingOnboardingIncome(before.missionsDone ?? 0)
  const routesBefore = firstOutpostRoutes(before)
  const routesAfter = firstOutpostRoutes(after)
  const remainingBefore = routesBefore.length ? Math.min(...routesBefore.map(route => route.cost)) : 0
  const remainingAfter = routesAfter.length ? Math.min(...routesAfter.map(route => route.cost)) : 0
  const shortfallBefore = remainingBefore - (before.francs + futureIncome)
  const shortfallAfter = remainingAfter - (before.francs + futureIncome)
  if (shortfallAfter <= 0 || shortfallAfter <= shortfallBefore) return null
  return `This choice would leave you ${formatCurrency(Math.ceil(shortfallAfter), { compact: true })} short of finishing your first outpost. You still need ${formatCurrency(Math.ceil(remainingAfter), { compact: true })} for the remaining outpost steps.`
}
