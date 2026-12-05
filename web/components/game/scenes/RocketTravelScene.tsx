'use client'

import type { ReactNode } from 'react'
import ScreenFrame from '@/components/layout/frame/ScreenFrame'
import type { RocketTravelSceneParameters } from '@/lib/game-scenes'

export default function RocketTravelScene({ scene, chrome, top, bottom, overlay, children }: {
  scene: RocketTravelSceneParameters
  chrome?: 'floating' | 'docked'
  top?: ReactNode
  bottom?: ReactNode
  overlay?: ReactNode
  children: ReactNode
}) {
  return <ScreenFrame surface="rocket-travel" scene={scene} chrome={chrome} top={top} bottom={bottom} overlay={overlay}>{children}</ScreenFrame>
}
