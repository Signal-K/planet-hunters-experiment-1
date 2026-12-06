'use client'
import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { LaunchSequenceCanvas } from '@/components/game/LaunchSequenceCanvas'
import { BaseWorldCanvas } from '@/components/game/hub/BaseWorldCanvas'
import LaunchpadPrefab from '@/components/game/LaunchpadPrefab'
import { formatCurrency } from '@/lib/format'
import { rocketModelForConfig, type RocketConfig, type Target } from '@/lib/data'
import { BASE_CAMERA_HOME } from '@/lib/scene/base-camera'
import { kitScale } from '@/lib/scene/base-site'
import { sanitizeEarthBiome, type EarthBiomeId } from '@/lib/scene/base-world'
import { useTimeOfDay } from '@/lib/hooks/useTimeOfDay'
import styles from './RocketBuilderScene.module.css'
import {
  BUILDER_SLOTS,
  allPartsForSlot,
  asLoadout,
  fittedModules,
  installSlot,
  partEffectLabel,
  partIdForSlot,
  rocketBuilderStats,
  type BuilderLoadout,
  type BuilderSlotId,
} from '@/lib/launchpad/rocketBuilder'

interface RocketBuilderSceneProps {
  missionTitle?: string | null
  /** Cargo the job needs. A cargo part that still leaves the rocket short of it is not sold. */
  cargoNeed?: number
  /** Per-mission setup inputs and checks, as declared by its TSX definition. */
  setupParameters?: readonly string[]
  missionPayload?: { type: string; name: string; cargoCost: number; instrumentId?: string }
  target?: Pick<Target, 'id' | 'name' | 'type' | 'archetype'> | null
  /** A physical vehicle is actually staged on the pad, rather than merely a default configuration. */
  hasStagedRocket?: boolean
  rocket: RocketConfig
  installed?: BuilderLoadout | null
  /** Community goal fuel efficiency as a fraction; extends the Range chip (SSL-685). */
  fuelFraction?: number
  missionsDone: number
  towerLabel: string
  launchTestId?: string
  launchDisabled?: boolean
  launchLabel?: string
  onChooseMission: () => void
  onBack?: () => void
  onLaunch: () => void
  onOpenWorkshop?: () => void
  onInstall?: (next: BuilderLoadout, prev: BuilderLoadout) => boolean
  onDismantle?: () => void
  /** Single-rocket review: no mission, customize or dismantle controls, and the review panel owns Launch. */
  review?: boolean
  launching?: boolean
  launchRocketName?: string
  launchRocketSrc?: string
  onLaunchComplete?: () => void
  /** Tutorial player: walk the slots one at a time instead of offering the whole builder. */
  guided?: boolean
  /** Where the rocket is: still a design (blueprint), being built on the pad, or standing ready. With no target the pad is idle. */
  assembly?: AssemblyPhase
  /** The Earth Base landscape selected during onboarding/settings. */
  earthBiome?: EarthBiomeId
}

export type AssemblyPhase = 'design' | 'building' | 'ready'

/** How long the rocket takes to rise on the pad; the route waits this long before the vehicle is bought. */
export const ROLLOUT_MS = 1600

export default function RocketBuilderScene({
  missionTitle,
  cargoNeed,
  setupParameters,
  missionPayload,
  target = null,
  hasStagedRocket = false,
  rocket,
  installed,
  fuelFraction = 0,
  missionsDone,
  towerLabel,
  launchTestId = 'launch-btn',
  launchDisabled = false,
  launchLabel: launchLabelOverride,
  onBack,
  onChooseMission,
  onLaunch,
  onInstall,
  onOpenWorkshop,
  onDismantle,
  review = false,
  launching = false,
  launchRocketName = 'Explorer',
  launchRocketSrc = '',
  onLaunchComplete,
  guided = false,
  assembly = 'ready',
  earthBiome,
}: RocketBuilderSceneProps) {
  const loadout = asLoadout(installed)
  const [selected, setSelected] = useState<BuilderSlotId | null>(null)
  const [notice, setNotice] = useState('')
  // The free Explorer launches as it is. The parts shop is optional, so it stays closed until the player asks for it.
  const [customizing, setCustomizing] = useState(false)
  const showParts = customizing || guided
  const [viewSize, setViewSize] = useState(() => typeof window === 'undefined' ? { w: 1440, h: 900 } : { w: window.innerWidth, h: window.innerHeight })
  useEffect(() => {
    const onResize = () => setViewSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const px = kitScale(viewSize)
  const { grade } = useTimeOfDay()
  const biome = sanitizeEarthBiome(earthBiome)
  // The pad and the cinematic must resolve the physical vehicle from the
  // same config. A display name is copy; it is not a stable visual identity.
  const rocketId = rocketModelForConfig(rocket).id
  const stats = rocketBuilderStats(rocket, loadout, undefined, fuelFraction)
  const fitted = fittedModules(loadout)
  const fittedCount = BUILDER_SLOTS.filter(slot => partIdForSlot(loadout, slot)).length
  const targetLabel = target ? target.name : 'Choose a mission'
  const hasLaunchPlan = Boolean(missionTitle && target)
  const phase: 'idle' | AssemblyPhase = !hasLaunchPlan ? 'idle' : hasStagedRocket ? assembly : 'design'
  const launchLabel = phase === 'building' ? 'Building' : launchLabelOverride ?? (phase === 'design' ? 'Build rocket' : 'Launch')
  const [confirmingDismantle, setConfirmingDismantle] = useState(false)

  // Only what can be fitted today: locked parts and slots with nothing available yet stay out of sight instead of reading as dead ends.
  const available = (slot: (typeof BUILDER_SLOTS)[number]) => allPartsForSlot(slot).filter(part => (part.unlockedAtMissions ?? 0) <= missionsDone || part.id === partIdForSlot(loadout, slot))
  const shownSlots = BUILDER_SLOTS.filter(slot => available(slot).length > 0)
  const guidedSlot = guided ? shownSlots.find(slot => !partIdForSlot(loadout, slot)) ?? null : null
  const firstSlot = shownSlots[0] ?? BUILDER_SLOTS[0]
  const activeSlotId: BuilderSlotId = selected && shownSlots.some(slot => slot.id === selected) ? selected : guidedSlot?.id ?? firstSlot.id
  const activeSlot = BUILDER_SLOTS.find(slot => slot.id === activeSlotId) ?? firstSlot
  const options = available(activeSlot)
  const fittedId = partIdForSlot(loadout, activeSlot)
  const fittedPart = options.find(part => part.id === fittedId)
  const setupStats = [
    { parameter: 'cargoCapacity', stat: 'capacity', label: 'Capacity', value: stats.capacity },
    { parameter: 'maxOrbit', stat: 'range', label: 'Range', value: stats.range },
    { parameter: 'drillTier', stat: 'laser', label: 'Laser', value: stats.laser },
  ].filter(item => !review || !setupParameters || setupParameters.includes(item.parameter))

  // Capacity if this part replaced whatever is in the cargo-hold slot now.
  const capacityWith = (part: (typeof options)[number]) => stats.capacity - Math.floor((fittedPart?.successBonus ?? 0) / 10) + Math.floor(part.successBonus / 10)
  const fitPart = (partId: string, unlockedAt: number) => {
    if (unlockedAt > missionsDone) { setNotice(`Unlocks after ${unlockedAt} missions`); return }
    if (!onInstall) return
    // Paying for a hold that still cannot carry the job is wasted money: say so instead of taking it.
    if (activeSlot.id === 'cargo-hold' && cargoNeed && partId !== fittedId) {
      const part = options.find(candidate => candidate.id === partId)
      if (part && part.price > 0 && capacityWith(part) < cargoNeed) {
        setNotice(`Even with this part the rocket holds ${capacityWith(part)}U and the job needs ${cargoNeed}U. Choose a bigger rocket.`)
        return
      }
    }
    const ok = onInstall(installSlot(loadout, activeSlot, partId), loadout)
    setNotice(ok ? '' : 'Not enough francs for this part')
  }

  return (
    <div
      className={styles.root}
      data-testid="rocket-builder"
      data-launching={launching && onLaunchComplete ? 'true' : undefined}
      data-palette={biome}
      data-mission={missionTitle ?? ''}
      data-guided={guided ? 'true' : 'false'}
      data-assembly={phase}
      data-mission-setup={setupParameters?.join(',')}
      style={{ '--lb-build-ms': `${ROLLOUT_MS}ms` } as CSSProperties}
    >
      <div className={styles.sceneBackdrop} data-testid="rocket-builder-landscape" aria-hidden="true">
        <BaseWorldCanvas px={px} camera={BASE_CAMERA_HOME} time={grade} biome={biome} />
      </div>


      <div className={styles.stage}>
        <div className={styles.actions}>
          {onBack && <button type="button" className={styles.back} data-testid="top-bar-back" aria-label="back" onClick={onBack}>&lsaquo; Back</button>}
          {phase !== 'idle' && !review && <button type="button" className={styles.target} data-testid="rocket-builder-target" data-sync-anchor="" onClick={onChooseMission}>
            <span>{hasLaunchPlan ? 'Change mission' : 'Select mission'}</span>
            <strong>{hasLaunchPlan ? `${missionTitle} · ${targetLabel}` : targetLabel}</strong>
          </button>}
          {!guided && !review && (onInstall || onOpenWorkshop) && <button type="button" className={`${styles.back} ${styles.customize}`} data-testid="builder-customize" aria-expanded={customizing} onClick={() => onOpenWorkshop ? onOpenWorkshop() : setCustomizing(open => !open)}>{customizing ? 'Done' : 'Customize'}</button>}
          {hasStagedRocket && onDismantle && !review && <button type="button" className={styles.dismantle} data-testid="builder-dismantle" onClick={() => setConfirmingDismantle(true)}>Dismantle</button>}
        </div>

        {guided && (
          <p className={styles.guide} data-testid="rocket-builder-guide">
            {guidedSlot
              ? `Step ${fittedCount + 1} of ${BUILDER_SLOTS.length} · Fit your ${guidedSlot.label.toLowerCase()}`
              : 'Rocket ready · Press Launch'}
          </p>
        )}

        <div className={styles.body} data-parts={showParts ? 'open' : 'closed'}>
          <section className={styles.pad} aria-label="Launchpad" data-phase={phase} data-fitted-count={fittedCount}>
            <LaunchpadPrefab towerLabel={towerLabel} onChooseMission={onChooseMission} rocketId={rocketId} showRocket={phase !== 'idle'} />
            {missionPayload && phase !== 'idle' && (
              <aside className={styles.payloadManifest} data-testid="launchpad-payload-manifest">
                <span className={styles.payloadKicker}>PAYLOAD LOADED</span>
                {missionPayload.type === 'satellite' && <img className={styles.payloadArt} src="/art/payloads/planetary-survey-satellite.svg" alt="" />}
                <strong>{missionPayload.name}</strong>
                <span>{missionPayload.type === 'rover' ? `Surface rover · deploy on ${target?.name ?? 'arrival'}` : missionPayload.instrumentId === 'planet-scan-satellite' ? `Scanning satellite · deploy in ${target?.name ?? 'destination'} orbit on arrival` : 'Mission equipment'}</span>
              </aside>
            )}
            {phase === 'idle' && (
              <button type="button" className={styles.choose} data-testid="builder-choose-contract" data-beacon="launchpad-view-contracts" onClick={onChooseMission}>
                <span>Nothing on the pad</span>
                <strong>Choose a mission</strong>
              </button>
            )}
            {(phase === 'building' || phase === 'ready') && setupStats.length > 0 && (
              <details className={styles.stats}><summary>Rocket details</summary><ul className={styles.detailStats} data-testid="rocket-builder-stats" data-capacity={stats.capacity} data-range={stats.range} data-laser={stats.laser}>
                {setupStats.map(item => <li key={item.stat} data-stat={item.stat}><span className={styles.statIcon} aria-hidden="true" /><span className={styles.statCopy}>{item.label}</span><strong>{item.value}</strong><i aria-hidden="true" /></li>)}
              </ul></details>
            )}
            {confirmingDismantle && (
              <div className={styles.dismantleConfirm} role="alert">
                <span>Dismantle this unlaunched rocket?</span>
                <button type="button" onClick={() => { setConfirmingDismantle(false); onDismantle?.() }}>Confirm</button>
                <button type="button" onClick={() => setConfirmingDismantle(false)}>Keep</button>
              </div>
            )}
          </section>

          {hasLaunchPlan && !review && (
            <div className={styles.launchDock}>
              <button type="button" className={styles.launch} data-testid={launchTestId} data-assembly={phase} disabled={launchDisabled || phase === 'building'} onClick={onLaunch}>{launchLabel}</button>
            </div>
          )}

          {showParts && <section className={styles.choices} aria-label="Part choices">
            <div className={styles.tabs} role="tablist" data-testid="rocket-builder-tray">
              {shownSlots.map(slot => {
                const partId = partIdForSlot(loadout, slot)
                const partName = allPartsForSlot(slot).find(part => part.id === partId)?.name
                const lockedByGuide = guided && guidedSlot != null && slot.id !== guidedSlot.id && !partId
                return (
                  <button
                    key={slot.id}
                    type="button"
                    role="tab"
                    aria-selected={activeSlotId === slot.id}
                    className={styles.tab}
                    data-testid={`builder-part-${slot.id}`}
                    data-selected={activeSlotId === slot.id ? 'true' : 'false'}
                    data-part={partId ?? ''}
                    disabled={lockedByGuide}
                    onClick={() => { setSelected(slot.id); setNotice('') }}
                  >
                    <img src={slot.card} alt="" />
                    <span className={styles.tabLabel}>{slot.label}</span>
                    <span className={styles.tabPart}>{partName ?? 'Empty'}</span>
                  </button>
                )
              })}
            </div>

            <div className={styles.optionsHead}>
              <h2>{activeSlot.label}</h2>
              <p>{fittedPart ? `Fitted: ${fittedPart.name}` : 'Nothing fitted yet. Choose a part.'}</p>
            </div>
            <ul className={styles.options} data-testid="rocket-builder-options">
              {options.map(part => {
                const locked = (part.unlockedAtMissions ?? 0) > missionsDone
                const fittedNow = part.id === fittedId
                return (
                  <li key={part.id}>
                    <button
                      type="button"
                      className={styles.option}
                      data-testid={`builder-option-${part.id}`}
                      data-fitted={fittedNow ? 'true' : 'false'}
                      data-locked={locked ? 'true' : 'false'}
                      aria-disabled={locked}
                      onClick={() => fitPart(part.id, part.unlockedAtMissions ?? 0)}
                    >
                      <img src={part.img ?? activeSlot.card} alt="" onError={event => { event.currentTarget.src = activeSlot.card }} />
                      <span className={styles.optionText}>
                        <strong>{part.name}</strong>
                        <span>{part.description}</span>
                      </span>
                      <span className={styles.optionMeta}>
                        <em>{partEffectLabel(activeSlot, part)}{activeSlot.id === 'cargo-hold' && cargoNeed && !fittedNow && capacityWith(part) < cargoNeed ? ` · short of ${cargoNeed}U` : ''}</em>
                        <b>{fittedNow ? 'Fitted' : locked ? `After ${part.unlockedAtMissions} missions` : part.price === 0 ? 'Free' : formatCurrency(part.price, { compact: true })}</b>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
          </section>}
        </div>
      </div>

      {launching && onLaunchComplete && (
        <LaunchSequenceCanvas rocketName={launchRocketName} targetName={target?.name ?? 'orbit'} onComplete={onLaunchComplete} />
      )}
    </div>
  )
}
