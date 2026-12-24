'use client'

import { useEffect, useRef } from 'react'
import { ROCKET_ASSETS } from '@/lib/rocket-assets'
import styles from './ScrapSequenceCanvas.module.css'

export const RECOVERY_DURATION_MS = 2800

interface Props {
  rocketImageSrc?: string
  rocketName?: string
  onComplete: () => void
}

/** A short, illustrative teardown of the actual flown craft. This is only a
 * scene transition; the mission settlement still owns every inventory change. */
export function ScrapSequenceCanvas({ rocketImageSrc = ROCKET_ASSETS.explorer.exterior, rocketName = 'Rocket', onComplete }: Props) {
  const complete = useRef(onComplete)
  complete.current = onComplete
  const finished = useRef(false)
  const skip = useRef<HTMLButtonElement>(null)
  const finish = () => {
    if (finished.current) return
    finished.current = true
    complete.current()
  }

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    skip.current?.focus()
    const timer = window.setTimeout(finish, RECOVERY_DURATION_MS)
    return () => { window.clearTimeout(timer); if (previous?.isConnected) previous.focus() }
  }, [])

  return <section className={styles.recovery} data-testid="scrap-sequence-stage" role="dialog" aria-modal="true" aria-labelledby="recovery-title" aria-describedby="recovery-description">
    <div className={styles.scene} aria-hidden="true">
      <div className={styles.light} />
      <div className={styles.vehicle}>
        {['nose', 'hull', 'engine'].map(part => <img key={part} src={rocketImageSrc} alt="" className={`${styles.stage} ${styles[part]}`} />)}
      </div>
      <div className={styles.scanline} />
    </div>
    <div className={styles.message}>
      <p className={styles.eyebrow}>Stage recovery</p>
      <h2 id="recovery-title">Dismantling {rocketName}</h2>
      <p id="recovery-description">The single-use hull is retired. Recoverable materials go to Earth storage when you settle the mission, if space is available.</p>
      <div className={styles.progress} aria-hidden="true"><span /></div>
      <button ref={skip} type="button" className="ln-btn ln-btn--secondary" data-testid="scrap-sequence-skip-btn" onClick={finish}>Skip recovery</button>
    </div>
  </section>
}
