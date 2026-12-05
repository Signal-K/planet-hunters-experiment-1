import type { ReactNode } from 'react'
import ScreenFrame from './ScreenFrame'
import type { GameSceneParameters } from '@/lib/game-scenes'

/** Board navigation and utilities share a measured row above the visual workspace. */
export default function BoardFrame({ header, children, actions, overlay, scene: providedScene }: {
  header: ReactNode
  children: ReactNode
  actions?: ReactNode
  overlay?: ReactNode
  scene?: GameSceneParameters
}) {
  const scene: GameSceneParameters = providedScene ?? { kind: 'solar-system-map', view: 'inner', selectedLocationId: null }
  return <ScreenFrame surface={scene.kind} scene={scene} chrome="docked" top={header} bottom={actions} overlay={overlay}>
    {children}
  </ScreenFrame>
}
