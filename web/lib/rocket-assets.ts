export const LAUNCH_ROCKET_SPRITE = '/art/scenes/launchpad/launchpad-rocket-multistage.png'
/** Upper-stage frame within the launch artwork; boosters and lower stages stay on the pad/ascent. */
export const ORBIT_ROCKET_FRAME = { x: 44, y: 0, width: 64, height: 164 } as const

/**
 * The only runtime mapping between a canonical rocket and its art. All
 * surfaces deliberately resolve through this map so a new body cannot drift
 * between mining, launchpad, blueprint, transit, and menu treatments.
 */
export const ROCKET_ASSETS = {
  explorer: {
    exterior: '/game/assets/rockets/launch/explorer-exterior.png',
    upper: '/game/assets/rockets/launch/explorer-upper.png',
    blueprint: '/game/assets/ships/containers/sr1_cutaway.png',
  },
  surveyor: {
    exterior: '/game/assets/ships/ship_surveyor.png',
    upper: '/game/assets/ships/ship_surveyor.png',
    blueprint: '/game/assets/ships/containers/surveyor_cutaway.png',
  },
  prospector: {
    exterior: '/game/assets/rockets/launch/prospector-exterior.png',
    upper: '/game/assets/rockets/launch/prospector-upper.png',
    blueprint: '/game/assets/ships/containers/sr2_cutaway.png',
  },
} as const

export type RocketAssetId = keyof typeof ROCKET_ASSETS
