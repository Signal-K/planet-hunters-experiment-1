'use client'

import styles from './LaunchSiteScene.module.css'

/** Explorer's idle components are cut from one authored sprite canvas. Keeping
 * that canvas for all three images preserves the art's measured attachment and
 * nozzle coordinates at every scale. */
export const EXPLORER_LAUNCH_ATTACH = {
  nozzle: { x: 73 / 169, y: 445 / 450 },
  boosterLeft: { x: 20 / 169, y: 445 / 450 },
  boosterRight: { x: 139 / 169, y: 445 / 450 },
} as const

const CORE = '/art/scenes/launchpad/explorer-core.png'
const BOOSTER_LEFT = '/art/scenes/launchpad/explorer-booster-left.png'
const BOOSTER_RIGHT = '/art/scenes/launchpad/explorer-booster-right.png'

export function ExplorerLaunchStack({ separated = false }: { separated?: boolean }) {
  return <>
    <img src={CORE} alt="" className={`${styles.stacked} ${styles.launchCore}`} draggable={false} data-attach-x={EXPLORER_LAUNCH_ATTACH.nozzle.x} />
    {!separated && <>
      <img src={BOOSTER_LEFT} alt="" className={`${styles.stacked} ${styles.launchBooster}`} draggable={false} data-attach-x={EXPLORER_LAUNCH_ATTACH.boosterLeft.x} />
      <img src={BOOSTER_RIGHT} alt="" className={`${styles.stacked} ${styles.launchBooster}`} draggable={false} data-attach-x={EXPLORER_LAUNCH_ATTACH.boosterRight.x} />
    </>}
  </>
}
