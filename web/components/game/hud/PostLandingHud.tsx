'use client'

import type { ReactNode } from 'react'
import styles from './PostLandingHud.module.css'

export interface HudStep {
  id: string
  label: string
  state: 'done' | 'active' | 'wait' | 'hold'
  value?: string
}

/**
 * The shared post-landing surface layout. The scene owns the full screen.
 * One header card sits top-left, the minimap sits top-right, and one control
 * card sits bottom-left. The bottom-right stays clear.
 */
export default function PostLandingHud({ topLeft, minimap, bottomLeft, overlay, children }: {
  topLeft: ReactNode
  minimap: ReactNode
  bottomLeft: ReactNode
  overlay?: ReactNode
  children: ReactNode
}) {
  return <div className={styles.hud} data-testid="post-landing-hud">
    <div className={styles.scene}>{children}</div>
    <div className={styles.topLeft} data-testid="post-landing-top-left">{topLeft}</div>
    <div className={styles.topRight} data-testid="post-landing-top-right">{minimap}</div>
    <div className={styles.bottomLeft} data-testid="post-landing-bottom-left">{bottomLeft}</div>
    {overlay != null && <div className={styles.overlay}>{overlay}</div>}
  </div>
}

/** One consistent top-left card: back, screen title, help, and optional steps. */
export function HudHeader({ back, onBack, title, lamp = 'on', busy, disabled, help, backTestId, children }: {
  back: string
  onBack: () => void
  title: string
  lamp?: 'on' | 'active' | 'done' | 'warn' | 'off'
  busy?: boolean
  disabled?: boolean
  help?: ReactNode
  backTestId?: string
  children?: ReactNode
}) {
  return <section className={styles.headerCard} aria-label="Screen header">
    <div className={styles.headerRow}>
      <button type="button" className={`ln-btn ln-btn--secondary ${styles.back}`} data-testid={backTestId} onClick={onBack} disabled={disabled} aria-busy={busy || undefined}>{back}</button>
      <span className={styles.headerTitle} title={title}><i className="inst-lamp" data-state={lamp} aria-hidden="true" />{title}</span>
      {help != null && <span className={styles.helpSlot}>{help}</span>}
    </div>
    {children}
  </section>
}

/** One consistent instrument card. Use it for the bottom-left status and controls. */
export function HudPanel({ label, children, testId, className }: {
  label: string
  children: ReactNode
  testId?: string
  className?: string
}) {
  return <section className={className ? `${styles.panel} ${className}` : styles.panel} aria-label={label} data-testid={testId}>
    <span className={styles.panelLabel}>{label}</span>
    {children}
  </section>
}

export function HudActions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>
}

export function HudSteps({ steps, testId }: { steps: HudStep[]; testId?: string }) {
  const stateFor = (state: HudStep['state']) => state === 'wait' ? 'todo' : state === 'hold' ? 'active' : state
  return <ol className={`inst-steps ${styles.steps}`} aria-label="Steps" data-testid={testId}>
    {steps.map(step => <li key={step.id} className={`inst-step ${styles.step}`} data-state={stateFor(step.state)}>
      <span>{step.label}</span>
      {step.value && <small>{step.value}</small>}
    </li>)}
  </ol>
}
