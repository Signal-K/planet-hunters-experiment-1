import { layoutBaseFacilities, type BaseFacility, type BaseFacilityLayout } from '@takeon/base-scene'
import { agencyTier, type AgencyLevelId } from '@/lib/agency/construction-translation'
import type { Player } from '@/lib/game-types'
import { sanitizeEarthBiome, type EarthBiomeId } from '@/lib/scene/base-world'

/** Seed shared by every view of the Earth Base, so the Hub and the launch site use one layout. */
export const BASE_ENVIRONMENT_SEED = 12612

/** The player fields that choose the Base layout, biome and building levels. */
export type BaseEnvironmentPlayer = Partial<Pick<Player, 'placed' | 'agencyLevels' | 'earthBiome'>>

const BASE_FACILITY_TYPES: Record<string, string> = {
  launchpad: 'launchpad', hangar: 'workshop', 'control-station': 'control', 'surface-silo': 'storage',
}
const KIND_LEVEL: Record<string, AgencyLevelId | undefined> = {
  launchpad: 'launch', hangar: 'rocket-discounts', 'control-station': 'data-hub', 'surface-silo': 'ore-storage',
}
const FACILITY_LABEL: Record<string, string> = {
  launchpad: 'Launchpad', hangar: 'Workshop', 'control-station': 'Agency hub', 'surface-silo': 'Surface storage',
}

/** Placed Base facilities with their levels, like the Hub. The agency landmark stands with the launchpad. */
export function baseFacilitiesFor(player?: BaseEnvironmentPlayer | null): BaseFacility[] {
  const placed = new Set(player?.placed ?? [])
  if (placed.has('launchpad')) placed.add('control-station')
  return Object.entries(BASE_FACILITY_TYPES)
    .filter(([kind]) => placed.has(kind))
    .map(([id, type]) => ({
      id,
      type,
      level: KIND_LEVEL[id] ? agencyTier(player ?? {}, KIND_LEVEL[id]!) : 1,
      label: FACILITY_LABEL[id],
    }))
}

/** Facility positions for a viewport. Same seed and camera as the Hub screen. */
export function baseLayoutFor(width: number, height: number, facilities: BaseFacility[]): BaseFacilityLayout[] {
  return layoutBaseFacilities(width, height, facilities, { seed: BASE_ENVIRONMENT_SEED })
}

/** Base landscape choice, falling back to the starter steppe. */
export function baseBiomeFor(player?: Pick<Player, 'earthBiome'> | null): EarthBiomeId {
  return sanitizeEarthBiome(player?.earthBiome)
}
