'use client'

import type { ReactNode } from 'react'
import ScreenFrame from '@/components/layout/frame/ScreenFrame'
import type { ExtractScene } from './scene-types'

export default function PlanetSurfaceScene({ scene, top, bottom, overlay, children }: {
  scene: ExtractScene<'planet-surface'>
  top?: ReactNode
  bottom?: ReactNode
  overlay?: ReactNode
  children: ReactNode
}) {
  return <ScreenFrame surface="planet-surface" scene={scene} top={top} bottom={bottom} overlay={overlay}>{children}</ScreenFrame>
}
