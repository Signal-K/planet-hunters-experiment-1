import { MINERAL_META } from '@/lib/data'

/**
 * Construction marketplace fee.
 *
 * The first outpost no longer receives a free supply kit. When a delivery
 * plan needs more of a mineral than the Surface Silo holds, the missing units
 * are ordered from the marketplace and paid for at launch. The fee is a share
 * of the mineral's book value, so common structural ore stays cheap while
 * rarer alloy metals cost more.
 */
export const MARKETPLACE_FEE_RATE = 0.05

/** One complete outpost kit, shipped in a single rocket hold. */
export const OUTPOST_KIT = { aluminium: 4, silicon: 4, nickel: 2 } as const

export interface MarketplaceOrder {
  mineral: string
  requested: number
  fromSilo: number
  missing: number
  fee: number
}

export interface MarketplacePlan {
  work: string
  mineral: string
  amount: number
  outpostKit?: boolean
}

/** Francs charged for one missing unit of a mineral. */
export function marketplaceUnitFee(mineral: string): number {
  const price = MINERAL_META[mineral]?.price ?? 0
  return Math.round(price * MARKETPLACE_FEE_RATE)
}

/** How many units come from the silo and how many are bought, with the fee for the bought units. */
export function marketplaceOrder(mineral: string, amount: number, stash?: Record<string, number>): MarketplaceOrder {
  const requested = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0))
  const held = Math.max(0, Math.floor(stash?.[mineral] ?? 0))
  const fromSilo = Math.min(requested, held)
  const missing = requested - fromSilo
  return { mineral, requested, fromSilo, missing, fee: missing * marketplaceUnitFee(mineral) }
}

/** Marketplace orders needed by a delivery plan. Mining and survey plans buy nothing. */
export function marketplaceOrdersForPlan(plan: MarketplacePlan | null | undefined, stash?: Record<string, number>): MarketplaceOrder[] {
  if (!plan || plan.work !== 'deliver') return []
  if (plan.outpostKit) {
    return Object.entries(OUTPOST_KIT)
      .map(([mineral, amount]) => marketplaceOrder(mineral, amount, stash))
      .filter(order => order.missing > 0)
  }
  if (!plan.mineral || !(plan.amount > 0)) return []
  const order = marketplaceOrder(plan.mineral, plan.amount, stash)
  return order.missing > 0 ? [order] : []
}

export function marketplaceFeeForPlan(plan: MarketplacePlan | null | undefined, stash?: Record<string, number>): number {
  return marketplaceOrdersForPlan(plan, stash).reduce((sum, order) => sum + order.fee, 0)
}

/** Short player-facing description of a marketplace order. */
export function marketplaceOrderLabel(order: MarketplaceOrder, mineralName?: string): string {
  return `${order.missing} ${mineralName ?? order.mineral}`
}
