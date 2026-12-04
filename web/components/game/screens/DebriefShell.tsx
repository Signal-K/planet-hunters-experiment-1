'use client'

import type { ReactNode } from 'react'
import BoardFrame from '@/components/layout/frame/BoardFrame'
import DestinationLandscape from '@/components/game/screens/DestinationLandscape'
import type { Target } from '@/lib/data'
import { UI_ZONES } from '@/lib/ui-zones'
import styles from './DebriefScreen.module.css'

/** Shared scene frame; mission-specific results and settlement live in its slots. */
export default function DebriefShell({ target, cargo, header, overlay, children, postContent }: {
  target: Target
  cargo: { id: string; units: number }[]
  header: ReactNode
  overlay: ReactNode
  children: ReactNode
  postContent?: ReactNode
}) {
  return (
    <div className={`game-screen debrief-game ${styles.screen}`}>
      <DestinationLandscape
        className={styles.vista}
        variant="scene"
        target={{ id: target.id, type: target.type, archetype: target.archetype ?? null }}
        cargo={cargo}
      />
      <BoardFrame header={header} overlay={overlay}>
        <article className={styles.workspace} data-ui-zone={UI_ZONES.screenContent}>
          {children}
        </article>
        {postContent}
      </BoardFrame>
    </div>
  )
}
