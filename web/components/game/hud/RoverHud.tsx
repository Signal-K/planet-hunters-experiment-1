'use client'

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { HUD_MENU_ORDER, HUD_MOVE_SLOTS, orderContextActions, type HudAction } from '@/lib/rover/roverHud'
import styles from './RoverHud.module.css'

export type { HudAction } from '@/lib/rover/roverHud'

export interface HudStep {
  id: string
  label: string
  state: 'done' | 'active' | 'wait' | 'hold'
  value?: string
}

export interface HudResourceItem {
  id: string
  label: string
  short: string
  tone: string
  amount: number
}

export interface HudResources {
  label?: string
  items: HudResourceItem[]
  used: number
  capacity: number
  emptyLabel?: string
  testId?: string
}

export interface HudMovement {
  onMove?: (dir: 0 | 1 | 2 | 3) => void
  disabled?: boolean
  /** Visible explanation when movement is unavailable. */
  reason?: string
  /** Transient message, for example after a refused move. */
  note?: string
}

export interface HudMenuExtra {
  id: string
  label: string
  onSelect: () => void
  disabled?: boolean
  reason?: string
  testId?: string
}

export interface HudMenu {
  backLabel?: string
  onBack: () => void
  backDisabled?: boolean
  backTestId?: string
  /** Compact help copy shown inside the secondary menu. */
  help?: ReactNode
  /** Cargo breakdown shown inside the secondary menu. */
  cargo?: ReactNode
  onToggleView?: () => void
  viewDisabledReason?: string
  viewLabel?: string
  /** State-specific actions after the four shared entries. */
  extra?: HudMenuExtra[]
}

export interface HudContext {
  /** World tile to project each frame. */
  anchor?: { x: number; y: number } | null
  /** Projection from TakeOnMount.tileScreenPosition. */
  project?: (x: number, y: number) => { x: number; y: number } | null
  actions: readonly (HudAction | null | undefined)[]
  /** Explanation shown in place beside the actions. */
  status?: string
  statusTestId?: string
  markerTone?: 'target' | 'warn'
  ariaLabel?: string
}

export interface HudSave {
  state: 'idle' | 'saving' | 'saved' | 'error'
  testId?: string
}

export interface RoverHudProps {
  label: string
  title: string
  lamp?: 'on' | 'active' | 'done' | 'warn' | 'off'
  steps?: HudStep[]
  stepsTestId?: string
  status?: string
  statusTestId?: string
  /** Compact state badge or notice inside the top-left progress panel. */
  notice?: ReactNode
  save?: HudSave
  menu: HudMenu
  minimap: ReactNode
  movement: HudMovement
  /** Hold readout. Omit only on automatic stages with no rover hold to show. */
  resources?: HudResources
  context?: HudContext
  children: ReactNode
  testId?: string
  className?: string
}

const DEFAULT_HELP = (
  <ul className={styles.helpList}>
    <li>Move: D-pad, arrow keys or W A S D. Tap the ground to drive there.</li>
    <li>Drill: E or Space. Scan: X.</li>
    <li>Progress saves as you work, and resumes when you come back.</li>
  </ul>
)

/**
 * One state-driven HUD for every post-landing surface scene. The scene fills
 * the screen. Fixed pieces: mission progress and the single menu button
 * top-left, minimap top-right, four movement slots bottom-left, hold readout
 * bottom-right, and up to three world-anchored context actions at the target.
 */
export default function RoverHud({
  label, title, lamp = 'on', steps, stepsTestId, status, statusTestId, notice, save,
  menu, minimap, movement, resources, context, children, testId, className,
}: RoverHudProps) {
  const baseId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const topLeftRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const menuPanelRef = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPanel, setMenuPanel] = useState<'help' | 'cargo' | null>(null)
  const restoreFocusRef = useRef(false)
  const closeMenu = useCallback((restoreFocus = false) => {
    restoreFocusRef.current = restoreFocus
    setMenuOpen(false)
    setMenuPanel(null)
  }, [])
  useEffect(() => {
    if (menuOpen || !restoreFocusRef.current) return
    restoreFocusRef.current = false
    menuButtonRef.current?.focus()
  }, [menuOpen])
  const toggleMenu = useCallback(() => {
    setMenuOpen(open => {
      if (open) setMenuPanel(null)
      return !open
    })
  }, [])
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); closeMenu(true) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeMenu, menuOpen])
  useEffect(() => {
    if (!menuOpen) return
    const fit = () => {
      const panel = menuPanelRef.current
      const topLeft = topLeftRef.current
      if (!panel || !topLeft) return
      const available = window.innerHeight - topLeft.getBoundingClientRect().bottom - 16
      panel.style.maxHeight = `${Math.max(88, Math.min(500, Math.floor(available)))}px`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [closeMenu, menuOpen, notice, status, steps])

  const actions = orderContextActions(context?.actions ?? [])
  const movementDisabled = movement.disabled || !movement.onMove
  const movementCaption = movementDisabled ? movement.reason : movement.note
  const moveReasonId = `${baseId}-move-reason`
  const savingLabel = save?.state === 'saving' ? 'Saving…' : save?.state === 'saved' ? 'Saved' : save?.state === 'error' ? 'Save failed' : null
  const resourcesLabel = resources?.label ?? 'Hold'

  const runMenu = useCallback((action: () => void) => {
    closeMenu()
    action()
  }, [closeMenu])
  const fixedItems: Array<{ key: typeof HUD_MENU_ORDER[number]; label: string; onClick?: () => void; disabled?: boolean; detail?: string; expanded?: boolean; testId: string }> = [
    { key: 'back', label: menu.backLabel ?? 'Back', onClick: menu.onBack ? () => runMenu(menu.onBack!) : undefined, disabled: menu.backDisabled, testId: menu.backTestId ?? 'hud-menu-back' },
    {
      key: 'help', label: 'Help',
      onClick: () => setMenuPanel(panel => panel === 'help' ? null : 'help'),
      expanded: menuPanel === 'help', testId: 'hud-menu-help',
    },
    {
      key: 'view', label: menu.viewLabel ?? 'Change view',
      onClick: menu.onToggleView ? () => runMenu(menu.onToggleView!) : undefined,
      disabled: !menu.onToggleView,
      detail: menu.onToggleView ? undefined : (menu.viewDisabledReason ?? 'View switching is not available on this stage.'),
      testId: 'hud-menu-view',
    },
    {
      key: 'cargo', label: 'Cargo',
      onClick: () => setMenuPanel(panel => panel === 'cargo' ? null : 'cargo'),
      expanded: menuPanel === 'cargo', testId: 'hud-menu-cargo',
    },
  ]
  // Keep the shared menu order explicit: Back, Help, Change view, Cargo, then state-specific actions.
  const baseOrder = HUD_MENU_ORDER.map(key => fixedItems.find(item => item.key === key)!).filter(Boolean)

  return <div ref={rootRef} className={[styles.hud, className].filter(Boolean).join(' ')} role="region" aria-label={label} data-testid={testId ?? 'rover-hud'}>
    <div className={styles.scene}>{children}</div>

    <section ref={topLeftRef} className={styles.topLeft} aria-label="Mission progress">
      <div className={styles.titleRow}>
        <span className={styles.title} title={title}><i className="inst-lamp" data-state={lamp} aria-hidden="true" /><span>{title}</span></span>
        <button
          ref={menuButtonRef}
          type="button"
          className={styles.menuButton}
          data-testid="hud-menu"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-haspopup="true"
          aria-expanded={menuOpen}
          aria-controls={`${baseId}-menu`}
          onClick={toggleMenu}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" /></svg>
        </button>
      </div>
      {steps && steps.length > 0 && <ol className={styles.steps} aria-label="Progress" data-testid={stepsTestId}>
        {steps.map(step => <li key={step.id} className={styles.step} data-state={step.state}>
          <span className={styles.stepLabel}>{step.label}</span>
          {step.value && <small>{step.value}</small>}
        </li>)}
      </ol>}
      {status && <p className={styles.status} role="status" aria-live="polite" data-testid={statusTestId}>{status}</p>}
      {notice && <div className={styles.noticeSlot}>{notice}</div>}
      {savingLabel && <span className={styles.savePill} data-state={save?.state} data-testid={save?.testId} role="status">{savingLabel}</span>}
      {menuOpen && <div ref={menuPanelRef} id={`${baseId}-menu`} className={styles.menuPanel} role="group" aria-label="Menu" data-testid="hud-menu-panel">
        {baseOrder.map(item => <div key={item.key} className={styles.menuItem}>
          <button
            type="button"
            className={styles.menuEntry}
            data-testid={item.testId}
            disabled={item.disabled}
            aria-expanded={item.expanded}
            onClick={item.onClick}
          >
            {item.label}
          </button>
          {item.detail && item.disabled && <span className={styles.menuReason}>{item.detail}</span>}
        </div>)}
        {(menu.extra ?? []).map(item => <div key={item.id} className={styles.menuItem}>
          <button type="button" className={styles.menuEntry} data-testid={item.testId} disabled={item.disabled} onClick={() => runMenu(item.onSelect)}>{item.label}</button>
          {item.reason && item.disabled && <span className={styles.menuReason}>{item.reason}</span>}
        </div>)}
        {menuPanel === 'help' && <div className={styles.menuInfo} data-testid="hud-menu-help-panel">
          {menu.help ?? DEFAULT_HELP}
        </div>}
        {menuPanel === 'cargo' && <div className={styles.menuInfo} data-testid="hud-menu-cargo-panel">
          {menu.cargo ?? <p className={styles.menuCopy}>No cargo on this stage.</p>}
        </div>}
      </div>}
    </section>

    <div className={styles.topRight} aria-label="Site minimap">{minimap}</div>

    <div className={styles.bottomLeft} data-testid="hud-dpad">
      {movementCaption && <p id={moveReasonId} className={styles.moveCaption} role="status">{movementCaption}</p>}
      <div className={styles.dpad} role="group" aria-label={movementDisabled ? `Move rover — ${movement.reason ?? 'movement unavailable'}` : 'Move rover'} aria-describedby={movementCaption ? moveReasonId : undefined}>
        {HUD_MOVE_SLOTS.map(slot => <button
          key={slot.id}
          type="button"
          data-dir={slot.id}
          data-testid={`move-${slot.id}`}
          className={styles.padKey}
          aria-label={slot.label}
          disabled={movementDisabled}
          onClick={() => movement.onMove?.(slot.moveDir)}
        ><span aria-hidden="true">{slot.arrow}</span></button>)}
        <span className={styles.padHub} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="3.2" fill="currentColor" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" /></svg>
        </span>
      </div>
    </div>

    {resources && <section className={styles.bottomRight} aria-label={resourcesLabel} data-testid={resources.testId ?? 'hud-resources'}>
      <div className={styles.resHead}>
        <span className={styles.resLabel}>{resourcesLabel}</span>
        <span className={styles.resCount} data-testid="hud-capacity">{resources.used}/{resources.capacity}</span>
      </div>
      <div className={styles.resItems}>
        {resources.items.length > 0 ? resources.items.map(item => <span key={item.id} className={styles.resItem} title={`${item.label} ${item.amount}`}>
          <span className={styles.resGlyph} style={{ background: item.tone }} aria-hidden="true" />
          <span className={styles.resShort} aria-hidden="true">{item.short}</span>
          <b>{item.amount}</b>
          <span className={styles.srOnly}>{item.label}</span>
        </span>) : <span className={styles.resEmpty}>{resources.emptyLabel ?? 'Empty'}</span>}
      </div>
    </section>}

    {context && <WorldContext context={context} actions={actions} baseId={baseId} />}
    {savingLabel === 'Save failed' && <span className={styles.srOnly} role="alert">Save failed. Use the retry action.</span>}
  </div>
}

function WorldContext({ context, actions, baseId }: {
  context: HudContext
  actions: ReturnType<typeof orderContextActions>
  baseId: string
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const markerRef = useRef<HTMLDivElement>(null)
  const clusterRef = useRef<HTMLDivElement>(null)
  const projectRef = useRef(context.project)
  projectRef.current = context.project
  const anchor = context.anchor
  const hasAnchor = !!anchor && !!context.project
  const showCluster = actions.length > 0 || !!context.status

  useEffect(() => {
    const host = rootRef.current?.parentElement ?? null
    let raf = 0
    const place = () => {
      raf = requestAnimationFrame(place)
      const marker = markerRef.current
      const cluster = clusterRef.current
      const project = projectRef.current
      const point = anchor && project ? project(anchor.x, anchor.y) : null
      const bounds = host?.getBoundingClientRect()
      const W = bounds?.width || window.innerWidth || 360
      const H = bounds?.height || window.innerHeight || 640
      const topLeft = bounds?.top ?? 0
      // Keep the action cluster clear of the fixed movement pad and hold readout.
      const ch = cluster?.offsetHeight || 96
      const dpad = host?.querySelector<HTMLElement>('[data-testid="hud-dpad"]')
      const dpadTop = dpad ? dpad.getBoundingClientRect().top - topLeft : null
      const reserveBottom = dpadTop !== null && dpadTop > 0 ? Math.max(148, H - dpadTop + 8) : 148
      const maxTop = Math.max(8, H - ch - reserveBottom)
      const onScreen = !!point && Number.isFinite(point.x) && Number.isFinite(point.y) && point.x >= -60 && point.y >= -60 && point.x <= W + 60 && point.y <= H + 60
      if (!onScreen || !point) {
        if (marker) marker.style.opacity = '0'
        if (cluster) {
          // Keep contextual actions reachable even when the target cannot be projected.
          const cw = cluster.offsetWidth || 220
          const x = Math.max(10, Math.min(Math.max(10, W - cw - 10), W / 2 - cw / 2))
          const y = Math.max(8, Math.min(maxTop, H * 0.62))
          cluster.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
          cluster.style.opacity = '1'
        }
        return
      }
      if (marker) {
        marker.style.opacity = '1'
        marker.style.transform = `translate3d(${point.x}px, ${point.y}px, 0) translate(-50%, -50%)`
      }
      if (cluster) {
        const cw = cluster.offsetWidth || 220
        const margin = 10
        let x = Math.min(W - cw - margin, Math.max(margin, point.x - cw / 2))
        const preferAbove = point.y > H * 0.48
        let y = preferAbove ? point.y - 34 - ch : point.y + 34
        y = Math.max(8, Math.min(maxTop, y))
        const pad = 28
        const overlaps = (cx: number, cy: number) => point.x > cx - pad && point.x < cx + cw + pad && point.y > cy - pad && point.y < cy + ch + pad
        if (overlaps(x, y)) {
          const altY = preferAbove ? Math.min(maxTop, point.y + 34) : Math.max(8, point.y - 34 - ch)
          if (!overlaps(x, altY) && altY >= 8 && altY <= maxTop) y = altY
          else {
            const right = point.x + 32
            const left = point.x - cw - 32
            if (right + cw <= W - margin) x = right
            else if (left >= margin) x = left
          }
        }
        cluster.style.opacity = '1'
        cluster.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
      }
    }
    raf = requestAnimationFrame(place)
    return () => cancelAnimationFrame(raf)
  }, [anchor?.x, anchor?.y, actions.length, context.status, hasAnchor])

  return <div ref={rootRef} className={styles.worldLayer}>
    {hasAnchor && <div
      ref={markerRef}
      className={styles.marker}
      data-testid="context-marker"
      data-tone={context.markerTone ?? 'target'}
      aria-hidden="true"
      style={{ opacity: 0 }}
    >
      <span className={styles.markerRing} />
      <span className={styles.markerCore} />
    </div>}
    {showCluster && <div
      ref={clusterRef}
      className={styles.context}
      role="group"
      aria-label={context.ariaLabel ?? 'Actions at target'}
      data-testid="context-actions"
      style={{ opacity: 0 }}
    >
      {context.status && <p className={styles.contextStatus} role="status" aria-live="polite" data-testid={context.statusTestId}>{context.status}</p>}
      {actions.length > 0 && <div className={styles.contextButtons}>
        {actions.map(action => {
          const reasonId = `${baseId}-action-reason-${action.id}`
          const disabled = !!action.disabled || !!action.busy
          return <div key={action.id} className={styles.contextAction} data-slot={action.slot}>
            <button
              type="button"
              className={styles.contextButton}
              data-testid={action.testId}
              data-slot={action.slot}
              data-action-id={action.id}
              aria-label={action.ariaLabel}
              aria-busy={action.busy || undefined}
              aria-describedby={disabled && action.reason ? reasonId : undefined}
              disabled={disabled}
              onClick={action.onSelect}
            >{action.label}</button>
            {disabled && action.reason && <span id={reasonId} className={styles.actionReason}>{action.reason}</span>}
          </div>
        })}
      </div>}
    </div>}
  </div>
}
