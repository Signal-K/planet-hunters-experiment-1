import type { MissionState } from '@takeon/engine'
import type { MissionZone } from '@/lib/data/mission-zone'
import { MOON_OUTPOST_STRUCTURE_COSTS } from './sandbox'
import { readSolarFieldIdentity } from './solarFieldIdentity'

/** Use the rules frozen into this field when it was generated, including older saves. */
export function outpostConstruction(state: MissionState | null, zone: MissionZone) {
  const identity = readSolarFieldIdentity(state?.coreSnapshot)
  if (state && (!identity?.bodyId || identity.zone !== zone || state.id !== `solar:${identity.bodyId}:${zone}`)) throw new Error('Saved field belongs to another landing site')
  const snapshot = state?.coreSnapshot ? JSON.parse(state.coreSnapshot) : undefined
  const cost = state ? snapshot?.config?.rules?.structures?.['habitat-frame']?.cost : MOON_OUTPOST_STRUCTURE_COSTS['habitat-frame']
  const glassRecipe = snapshot?.config?.rules?.recipes?.find((r: { id: string }) => r.id === 'glass')
  const silicaPerGlass = state ? glassRecipe?.input?.silica : 2
  if (!cost || !['iron-plate', 'glass', 'titanium'].every(id => Number.isSafeInteger(cost[id]) && cost[id] > 0) ||
      Object.keys(cost).length !== 3 || !Number.isSafeInteger(silicaPerGlass) || silicaPerGlass < 1 || (state && glassRecipe?.output?.amount !== 1)) throw new Error('Could not read the saved foundation recipe')
  const cargo = state?.rover.cargo ?? {}
  const plates = cargo['iron-plate'] ?? 0, glass = cargo.glass ?? 0, silica = cargo.silica ?? 0, titanium = cargo.titanium ?? 0
  // Solar Moon fields upgrade older saved raw-iron power recipes on load.
  const powerCost = MOON_OUTPOST_STRUCTURE_COSTS['solar-array']
  if (!powerCost || !Object.entries(powerCost).length || !Object.values(powerCost).every(n => typeof n === 'number' && Number.isSafeInteger(n) && n > 0)) throw new Error('Could not read the saved power recipe')
  const power = Object.entries(powerCost as Record<string, number>).map(([resource, required]) => {
    const available = cargo[resource] ?? 0
    return { resource, required, available, short: Math.max(0, required - available) }
  })
  const hasPower = !!state?.structures.some(s => s.type === 'solar-array' || s.type === 'generator')
  const frame = !!state?.structures.some(s => s.type === 'habitat-frame')
  const habitat = !!state?.structures.some(s => s.type === 'habitat')
  return { cost, power, hasPower, plates, glass, silica, titanium, silicaPerGlass, frame, habitat,
    prepared: plates >= cost['iron-plate'] && glass >= cost.glass && titanium >= cost.titanium,
    shortages: {
      aluminium: Math.max(0, cost['iron-plate'] - plates),
      silicon: Math.max(0, (cost.glass - glass) * silicaPerGlass - silica),
      nickel: Math.max(0, cost.titanium - titanium),
    },
  }
}

const DELIVERED_KIT_LABELS: Record<string, string> = {
  'iron-plate': 'Aluminium',
  silica: 'Silicon',
  titanium: 'Nickel',
  glass: 'Glass',
}

/** Player-facing material name. A delivered kit keeps the names used on the cargo manifest. */
export function outpostCargoLabel(resource: string, deliveredOnly = false): string {
  if (deliveredOnly && resource in DELIVERED_KIT_LABELS) return DELIVERED_KIT_LABELS[resource]
  return resource.replace(/-/g, ' ')
}

/**
 * Delivered fields cannot drill more silica. Fusing the silica reserved for the
 * solar array would leave the foundation without power and lock the outpost.
 */
export function glassFusionLocked(input: {
  silica: number
  silicaPerGlass: number
  powerSilica: number
  hasPower: boolean
  deliveredOnly: boolean
}): boolean {
  if (!input.deliveredOnly || input.hasPower) return false
  const reserve = Math.max(0, input.powerSilica)
  return input.silica >= input.silicaPerGlass && input.silica - input.silicaPerGlass < reserve
}

/** Backwards-compatible name for the original Moon-only helper. */
export const moonConstruction = outpostConstruction
