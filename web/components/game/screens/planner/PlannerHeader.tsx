'use client'

import styles from '../MissionPlannerScreen.module.css'

export function PlannerHeader({ embedded, onBack }: { embedded: boolean; onBack: () => void }) {
  return <header className={styles.header}>
    <button className="ln-btn ln-btn--ghost" onClick={onBack}>{embedded ? '‹ Location missions' : '‹ Mission board'}</button>
    <div><span>YOUR PROGRAM / FLIGHT PLANNING</span><h1>Plan your mission</h1></div>
  </header>
}
