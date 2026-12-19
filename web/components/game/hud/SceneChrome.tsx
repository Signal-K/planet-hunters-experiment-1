import type { ReactNode } from 'react'
import styles from './SceneChrome.module.css'

/**
 * The one set of controls for full-bleed scenes (pointing, landing, delivery):
 * a flat instrument row of pills, a status plate bottom-left, and a chunky
 * key deck bottom-right. Scenes compose these; they do not restyle them.
 */

export function SceneTop({ onBack, children, testId }: { onBack: () => void; children?: ReactNode; testId?: string }) {
  return (
    <div className={styles.top}>
      <button type="button" className={`inst-key inst-key--ghost inst-key--compact ${styles.back}`} data-testid={testId} onClick={onBack}>BACK</button>
      {children}
    </div>
  )
}

/** `syncAnchor` puts the sync chip in the row just before this pill, on screens with no francs chip or help button. */
export function ScenePill({ children, align, testId, tone, syncAnchor }: { children: ReactNode; align?: 'end'; testId?: string; tone?: 'cyan' | 'white'; syncAnchor?: boolean }) {
  return <span className={styles.pill} data-align={align} data-tone={tone ?? 'cyan'} data-testid={testId} data-sync-anchor={syncAnchor ? '' : undefined}>{children}</span>
}

export function SceneCard({ children, label, solo }: { children: ReactNode; label: string; solo?: boolean }) {
  return <section className={`inst-plate ${styles.card}`} data-solo={solo || undefined} aria-label={label}>{children}</section>
}

export function SceneMeter({ kicker, value, readout, pct, caption, captionValue, testId }: {
  kicker: string; value: string; readout?: string; pct: number; caption: string; captionValue: string; testId?: string
}) {
  return (
    <>
      <div className={styles.row}><span className={styles.kicker}><i className="inst-lamp" data-state={pct >= 100 ? 'done' : 'on'} aria-hidden="true" />{kicker}</span><span className={styles.mono}>{value}</span></div>
      <div className="inst-gauge-track" role="progressbar" aria-label={`${kicker} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}><div className="inst-gauge-fill" style={{ width: `${pct}%` }} /></div>
      <div className={styles.row} data-muted><span>{caption}</span><strong className={styles.mono} data-testid={testId}>{captionValue}</strong></div>
      {readout && <span className={styles.sr}>{readout}</span>}
    </>
  )
}

export function SceneActions({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={className ? `${styles.actions} ${className}` : styles.actions}>{children}</div>
}

export function ScenePrimary({ children, disabled, onClick, testId }: { children: ReactNode; disabled?: boolean; onClick?: () => void; testId?: string }) {
  return <button type="button" className={`inst-key inst-key--primary ${styles.primary}`} data-testid={testId} disabled={disabled} onClick={onClick}><span className="inst-key__lamp" aria-hidden="true" />{children}</button>
}

export function SceneGhost({ children, onClick, testId }: { children: ReactNode; onClick?: () => void; testId?: string }) {
  return <button type="button" className={`inst-key inst-key--ghost ${styles.ghost}`} data-testid={testId} onClick={onClick}><span className="inst-key__lamp" aria-hidden="true" />{children}</button>
}

/** Dark edge shading shared by every full-bleed scene. */
export function SceneVignette() {
  return <div className={styles.vignette} aria-hidden="true" />
}

/** A short list inside a card: cargo rows, a fee line, a hold readout. */
export function SceneRows({ children, testId }: { children: ReactNode; testId?: string }) {
  return <div className={styles.rows} data-testid={testId}>{children}</div>
}

export function SceneRow({ label, value, swatch, sub }: { label: string; value: string; swatch?: string; sub?: string }) {
  return (
    <div className={styles.listRow}>
      {swatch && <i className={styles.swatch} style={{ background: swatch }} />}
      <span className={styles.listLabel}>{label}{sub && <small>{sub}</small>}</span>
      <strong>{value}</strong>
    </div>
  )
}

export function SceneNote({ children }: { children: ReactNode }) {
  return <p className={styles.note} role="status">{children}</p>
}

export function SceneMeterHead({ kicker, value }: { kicker: string; value: string }) {
  return <div className={styles.row}><span className={styles.kicker}><i className="inst-lamp" data-state="on" aria-hidden="true" />{kicker}</span><span className={styles.mono}>{value}</span></div>
}
