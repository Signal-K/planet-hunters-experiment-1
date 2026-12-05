'use client'

import type { ReactNode } from 'react'
import ScreenFrame from '@/components/layout/frame/ScreenFrame'
import type { ExtractScene } from './scene-types'

export default function SolarSystemMapScene({ scene, top, bottom, overlay, children }: {
  scene: ExtractScene<'solar-system-map'>
  top?: ReactNode
  bottom?: ReactNode
  overlay?: ReactNode
  children: ReactNode
}) {
  return <ScreenFrame surface="solar-system-map" scene={scene} top={top} bottom={bottom} overlay={overlay}>{children}</ScreenFrame>
}
