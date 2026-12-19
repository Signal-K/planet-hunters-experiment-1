import type { ReactNode } from 'react'
import type { RocketTravelSceneParameters } from '@/lib/game-scenes'
import RocketTravelScene from '@/components/game/scenes/RocketTravelScene'
import styles from './SceneFrame.module.css'

/** Travel and surface scenes share measured navigation and operation rows around the world. */
export default function SceneFrame({ scene, header, status, actions, overlay, children }: {
  scene: RocketTravelSceneParameters
  header: ReactNode
  status?: ReactNode
  actions?: ReactNode
  overlay?: ReactNode
  children: ReactNode
}) {
  return <RocketTravelScene scene={scene} chrome="docked"
    top={<div className={styles.header}>{header}</div>}
    bottom={status || actions ? <div className={`inst-dock ${styles.operations}`}>{status}{actions}</div> : undefined}
    overlay={overlay}>
    {children}
  </RocketTravelScene>
}
