// Landnam game data — the rocket models a player can buy.
//
// Players purchase a rocket per mission. Explorer is always free; Prospector
// and above cost Francs and require mission history.
//
// Explorer and Prospector are the canonical runtime identifiers. Legacy sr*
// strings are accepted only at compatibility boundaries for old room layouts
// and asset filenames; they are not model ids or player-facing copy.

import type { RocketConfig, RocketModel } from './types'
import type { Player } from '../game-types'
import { ROCKET_PRICES } from './economy'
import { ROCKET_ASSETS } from '../rocket-assets'

export const ROCKET_IDS = {
  explorer: 'explorer',
  prospector: 'prospector',
  surveyor: 'surveyor',
  unannounced4: 'unannounced-4',
  unannounced5: 'unannounced-5',
} as const

export const ROCKET_MODELS: RocketModel[] = [
  {
    id: ROCKET_IDS.explorer,
    name: 'Explorer',
    tier: 1,
    costFrancs: 0,
    missionsRequired: 0,
    locked: false,
    stats: { cargo: 6, maxOrbit: 5, drillTier: 1 },
    purpose: 'Starter rocket for small jobs near Earth: up to 6U cargo, orbit 5 and laser T1.',
    img: ROCKET_ASSETS.explorer.exterior,
    unlockHint: 'Available from the start',
  },
  {
    id: ROCKET_IDS.prospector,
    name: 'Prospector',
    tier: 2,
    costFrancs: ROCKET_PRICES.prospector,
    missionsRequired: 1,
    locked: false,
    stats: { cargo: 10, maxOrbit: 7, drillTier: 2 },
    purpose: 'Mid-size hauler for heavier cargo and longer trips: up to 10U, orbit 7 and laser T2.',
    img: ROCKET_ASSETS.prospector.exterior,
    unlockHint: 'Unlocks after M1',
  },
  {
    // Tier 3 opens the last stretch of the first hour: the heavy frame, A3 drive
    // and plasma drill, with the cargo and orbit to reach Jupiter and Europa.
    // "Surveyor" is a working name until Liam picks the final one.
    id: ROCKET_IDS.surveyor,
    name: 'Surveyor',
    tier: 3,
    costFrancs: ROCKET_PRICES.surveyor,
    missionsRequired: 6,
    locked: false,
    stats: { cargo: 18, maxOrbit: 9, drillTier: 3 },
    purpose: 'Heavy rocket for the largest holds and outer-system jobs: up to 18U, orbit 9 and laser T3.',
    img: ROCKET_ASSETS.surveyor.exterior,
    unlockHint: 'Unlocks after 6 missions',
  },
  {
    id: ROCKET_IDS.unannounced4,
    name: 'Unannounced',
    tier: 4,
    costFrancs: 0,
    missionsRequired: 999,
    locked: true,
    stats: { cargo: 0, maxOrbit: 0, drillTier: 0 },
    purpose: 'Reserved for a future launch class.',
    img: '/parts/basic_hull_t1.png',
    unlockHint: 'Coming soon',
  },
  {
    id: ROCKET_IDS.unannounced5,
    name: 'Unannounced',
    tier: 5,
    costFrancs: 0,
    missionsRequired: 999,
    locked: true,
    stats: { cargo: 0, maxOrbit: 0, drillTier: 0 },
    purpose: 'Reserved for a future launch class.',
    img: '/parts/basic_hull_t1.png',
    unlockHint: 'Coming soon',
  },
]

/** Launchpad level that can host each rocket: the bigger hulls need a bigger pad (SSL-693). Unannounced tiers 4 and 5 wait for level 3. */
const ROCKET_PAD_LEVEL: Record<string, number> = {
  [ROCKET_IDS.explorer]: 1,
  [ROCKET_IDS.prospector]: 1,
  [ROCKET_IDS.surveyor]: 2,
  [ROCKET_IDS.unannounced4]: 3,
  [ROCKET_IDS.unannounced5]: 3,
}

export function rocketPadLevel(rocket: Pick<RocketModel, 'id'>): number {
  return ROCKET_PAD_LEVEL[rocket.id] ?? 1
}

/** The smallest unlocked rocket whose hold fits `cargo` units, so a cargo hold can name its fix. */
export function smallestRocketHolding(cargo: number, missionsDone: number, launchpadLevel = 3): { name: string; cargo: number } | null {
  const fit = ROCKET_MODELS
    .filter(m => !m.locked && m.missionsRequired <= missionsDone && rocketPadLevel(m) <= launchpadLevel && m.stats.cargo >= cargo)
    .sort((a, b) => a.stats.cargo - b.stats.cargo)[0]
  return fit ? { name: fit.name, cargo: fit.stats.cargo } : null
}

const ROCKET_MODEL_BY_CHASSIS: Record<string, string> = {
  'hull-mk1': ROCKET_IDS.explorer,
  'hull-mk2': ROCKET_IDS.prospector,
  'hull-mk3': ROCKET_IDS.surveyor,
}

export function rocketModelForConfig(rocket: Pick<RocketConfig, 'chassis'> | null | undefined): RocketModel {
  const id = rocket ? ROCKET_MODEL_BY_CHASSIS[rocket.chassis] : undefined
  return ROCKET_MODELS.find(model => model.id === id) ?? ROCKET_MODELS[0]
}

/**
 * Return the canonical unibody loadout for a purchasable model. Keeping this
 * mapping beside the model catalogue means choosing a vehicle updates both
 * the purchase record and the assembly/debrief systems, rather than only
 * changing the label shown in the selector.
 */
export function rocketConfigForModel(model: Pick<RocketModel, 'id'> | null | undefined): RocketConfig {
  switch (model?.id) {
    case ROCKET_IDS.prospector:
      return { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' }
    case ROCKET_IDS.surveyor:
      return { chassis: 'hull-mk3', propulsion: 'ion-a3', drill: 'plasma-t3' }
    case ROCKET_IDS.explorer:
    default:
      return { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' }
  }
}

export function rocketDisplayForConfig(rocket: Pick<RocketConfig, 'chassis'> | null | undefined): {
  name: string
  img: string
} {
  const model = rocketModelForConfig(rocket)
  return { name: model.name, img: model.img }
}

/** Resolve an old catalog identifier without reintroducing it into runtime data. */
export function canonicalRocketId(id: string): string {
  return LEGACY_ROCKET_IDS[id as keyof typeof LEGACY_ROCKET_IDS] ?? id
}

const LEGACY_ROCKET_IDS = {
  sr1: ROCKET_IDS.explorer,
  sr2: ROCKET_IDS.prospector,
  sr3: ROCKET_IDS.surveyor,
  'unannounced-3': ROCKET_IDS.surveyor,
  sr4: ROCKET_IDS.unannounced4,
  sr5: ROCKET_IDS.unannounced5,
} as const

/** Blueprint id a rocket researched early is stored under (player.unlockedBlueprints). */
export function rocketResearchId(rocketId: string): string {
  return `rocket:${rocketId}`
}

/** A rocket the player can build: announced, and either its mission count is met or it was researched. */
export function rocketUnlocked(rocket: Pick<RocketModel, 'id' | 'locked' | 'missionsRequired'>, player: Pick<Player, 'missionsDone' | 'unlockedBlueprints'>): boolean {
  if (rocket.locked) return false
  return rocket.missionsRequired <= (player.missionsDone ?? 0) || !!player.unlockedBlueprints?.includes(rocketResearchId(rocket.id))
}
