'use client'

import type { ReactNode } from 'react'
import type { GameSceneParameters } from '@/lib/game-scenes'
import PlanetSurfaceScene from '@/components/game/scenes/PlanetSurfaceScene'
import SolarSystemMapScene from '@/components/game/scenes/SolarSystemMapScene'
import RocketTravelScene from '@/components/game/scenes/RocketTravelScene'

/** Slots a layout type accepts. Per-type props are added as each type gets
 * its own chrome (SSL-35 follow-up PRs). */
export interface LayoutSlots {
  top?: ReactNode
  bottom?: ReactNode
  overlay?: ReactNode
  children: ReactNode
}

/**
 * Route-driven scene parent. Child routes can change while keeping the same
 * world scene mounted; only a change of scene kind remounts the parent.
 */
export function SurfaceLayout({ scene, ...slots }: LayoutSlots & { scene: GameSceneParameters }) {
  switch (scene.kind) {
    case 'planet-surface': return <PlanetSurfaceScene scene={scene} {...slots} />
    case 'solar-system-map': return <SolarSystemMapScene scene={scene} {...slots} />
    case 'rocket-travel': return <RocketTravelScene scene={scene} {...slots} />
  }
}
