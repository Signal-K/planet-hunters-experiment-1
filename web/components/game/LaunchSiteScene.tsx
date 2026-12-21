'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import { launchArtFor, EXPLORER_UPPER_STAGE_FRAME } from '@/lib/launchpad/vehicle'
import { useTimeOfDay } from '@/lib/hooks/useTimeOfDay'
import { baseBiomeFor, baseFacilitiesFor, baseLayoutFor, type BaseEnvironmentPlayer } from '@/lib/scene/base-environment'
import FlameCanvas from '@/components/fx/FlameCanvas'
import { ExplorerLaunchStack } from './ExplorerLaunchStack'
import { HUB_ROCKET_BOX, HubTerrainScene } from './hub/HubTerrainScene'
import styles from './LaunchSiteScene.module.css'

/** On portrait screens the briefing sheet covers the lower half of the Hub. Showing one and a half
 * Hub screens, bottom-aligned, keeps the pad and its ground above the sheet at the Hub's own width and scale. */
const PORTRAIT_SCENE_HEIGHT = 1.45

interface LaunchSiteSceneProps {
  /** Player whose Base is shown. The launch site uses the same layout as the Hub. */
  player?: BaseEnvironmentPlayer | null
  modelId?: string
  rocketImage?: string
  upper?: boolean
  burning?: boolean
  ascent?: number
  /** Show the mission rocket on the pad. False when no rocket is built. */
  showRocket?: boolean
}

/**
 * The Hub's Earth Base seen from the launch site. The terrain, biome, time of
 * day and facility layout are the Hub's own, with the mission rocket on the pad.
 */
export function LaunchSiteScene({ player, modelId, rocketImage, upper = false, burning = false, ascent = 0, showRocket = true }: LaunchSiteSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const { grade: timeGrade } = useTimeOfDay()
  const facilities = useMemo(() => baseFacilitiesFor(player), [player])
  const biome = baseBiomeFor(player)

  useEffect(() => {
    const element = rootRef.current
    if (!element) return
    const update = () => {
      const width = element.clientWidth || window.innerWidth || 1280
      const height = element.clientHeight || window.innerHeight || 720
      setSize(current => current.width === width && current.height === height ? current : { width, height })
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const portrait = size.width > 0 && size.width < size.height * 0.78
  const sceneHeight = Math.round(portrait ? size.height * PORTRAIT_SCENE_HEIGHT : size.height)
  const crop = sceneHeight - size.height
  const layout = useMemo(() => baseLayoutFor(size.width, sceneHeight, facilities), [size.width, sceneHeight, facilities])
  const pad = layout.find(item => item.id === 'launchpad')
  const art = launchArtFor(modelId, rocketImage)
  const upperStage = upper && art.stacked
  const nozzle = upperStage
    ? { x: (EXPLORER_UPPER_STAGE_FRAME.x + EXPLORER_UPPER_STAGE_FRAME.width / 2) / 169, y: EXPLORER_UPPER_STAGE_FRAME.height / 450 }
    : art.nozzle
  // The rocket stands in the Hub's own pad rocket box, so the Hub and the launch site share one footprint.
  const length = pad ? pad.height * HUB_ROCKET_BOX.height : 0
  const domWidth = length * (art.rotated ? 1 / art.aspect : art.aspect)
  const anchorX = pad ? pad.x + pad.width * (HUB_ROCKET_BOX.left + HUB_ROCKET_BOX.width / 2) : 0
  const anchorY = pad ? pad.y + pad.height * (HUB_ROCKET_BOX.top + HUB_ROCKET_BOX.height) : 0
  const left = anchorX - nozzle.x * domWidth
  const top = anchorY - nozzle.y * length
  const showRocketOnPad = showRocket && !!pad && length > 0

  return <div ref={rootRef} className={styles.site} data-testid="launch-site-scene" aria-hidden="true">
    <div className={styles.view} style={crop > 0 ? { top: -crop, bottom: 'auto', height: sceneHeight } : undefined}>
      <HubTerrainScene facilities={facilities} layout={layout} biome={biome} time={timeGrade} />
      {showRocketOnPad && <div className={styles.rocket} data-stage={upperStage ? 'upper' : 'stack'} style={{ left, top, width: domWidth, height: length, '--rocket-length': `${length}px`, '--rocket-width': `${domWidth}px`, transform: `translateY(-${ascent * (top + length * 0.65)}px)` } as React.CSSProperties}>
        {burning && <div className={styles.flame} style={{ left: `${nozzle.x * 100}%`, top: `calc(${nozzle.y * 100}% - 1px)`, width: `${art.flameWidth * 100}%`, height: `${art.flameHeight * 100}%` }}>
          <FlameCanvas className={styles.flameCanvas} widthRatio={0.6} power={1.15} seed={3} />
        </div>}
        {upperStage
          ? <div className={styles.upperStage}><img src={art.src} alt="" className={styles.upperStageImage} /></div>
          : art.stacked
            ? <ExplorerLaunchStack />
            : <img src={art.src} alt="" className={art.rotated ? styles.rotated : styles.stacked} draggable={false} />}
      </div>}
    </div>
  </div>
}
