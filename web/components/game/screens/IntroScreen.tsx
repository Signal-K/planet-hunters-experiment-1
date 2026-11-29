'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { BaseWorldCanvas } from '@/components/game/hub/BaseWorldCanvas'
import { PRODUCT_WORDMARK } from '@/lib/brand'
import { formatCurrency } from '@/lib/format'
import { useViewSize } from '@/lib/hooks/useViewSize'
import { homeCenter, kitScale } from '@/lib/scene/base-site'
import { BIOME_PITCH, INTRO_COPY } from '@/lib/scene/biome-pitch'
import { EARTH_BIOMES, sanitizeEarthBiome, type EarthBiomeId } from '@/lib/scene/base-world'

import { STARTER_ACCENTS, LOCATION_COLOUR_GOALS, accentGradient, locationPalette, locationColourCount, accentColour } from '@/lib/launchpad/workshop'
import type { Player } from '@/lib/game-types'
import type { Target } from '@/lib/data'
import styles from '@/components/game/hub/HubLayout.module.css'

interface IntroScreenProps {
  onBegin: (biome?: EarthBiomeId, accent?: string) => void
  returning?: boolean
  missionsDone?: number
  totalEarned?: number
  awaitingRemoteState?: boolean
  /** The saved landscape, shown behind a returning player's resume screen. */
  savedBiome?: string
}

export default function IntroScreen({
  onBegin,
  returning = false,
  missionsDone = 0,
  totalEarned = 0,
  awaitingRemoteState = false,
  savedBiome,
}: IntroScreenProps) {
  const [accent, setAccent] = useState('blue')
  const [step, setStep] = useState<'colour' | 'landscape'>('colour')
  const [biome, setBiome] = useState<EarthBiomeId>('mountains')
  const shown = returning || awaitingRemoteState ? sanitizeEarthBiome(savedBiome) : biome
  // The backdrop is the base world itself, framed on the empty launch pad, and follows the picked landscape.
  const view = useViewSize()
  // The intro always plays under the deep dusk grade, never the bright daytime sky.
  const grade = 'dusk' as const
  const px = kitScale(view)
  const camX = view.w / 2 - homeCenter([], view.w / px) * px
  return (
    <div className="game-screen intro-screen theme-blueprint" data-biome={shown}>
      <div className="intro-world" aria-hidden="true" style={{ '--px': `${px}px`, '--hub-ground': '20%' } as CSSProperties}>
        <BaseWorldCanvas px={px} camera={{ x: camX, y: 0, zoom: 1 }} time={grade} biome={shown} />
      </div>
      <div className="intro-content" data-mode={awaitingRemoteState ? 'restoring' : returning ? 'returning' : 'new'}>
        <div className="intro-head">
          <h1 className="intro-title" data-testid="intro-title">{PRODUCT_WORDMARK}</h1>
          {awaitingRemoteState ? (
            <>
              <p className="intro-subtitle">Restoring your mission data&hellip;</p>
              <div className="intro-reconnecting-indicator" aria-label="Connecting to backend">
                <span /><span /><span />
              </div>
            </>
          ) : returning ? (
            <p className="intro-subtitle">{`Missions completed: ${missionsDone} · Total earned: ${formatCurrency(totalEarned, { compact: true })}`}</p>
          ) : (
            <>
              <h2 className="intro-heading">{step === 'colour' ? 'Make it your agency' : INTRO_COPY.heading}</h2>
              <p className="intro-subtitle">{step === 'colour' ? 'Start with 16 colours. Exploration earns more.' : INTRO_COPY.lede}</p>
            </>
          )}
        </div>
        {!awaitingRemoteState && (
          <div className="intro-panel">
            {!returning && step === 'colour' && <AgencyColourPicker value={accent} onChange={setAccent} />}
            {!returning && step === 'landscape' && (
              <fieldset className="base-biome-choice" data-testid="base-biome-choice">
                <legend className="intro-legend">Landscape</legend>
                {EARTH_BIOMES.map(id => {
                  const pitch = BIOME_PITCH[id]
                  return (
                    <button
                      key={id}
                      type="button"
                      className="base-biome-option"
                      aria-pressed={biome === id}
                      data-testid={`base-biome-${id}`}
                      data-biome={id}
                      onClick={() => setBiome(id)}
                    >
                      <span className="base-biome-name">{pitch.label}</span>
                      <span className="base-biome-tagline">{pitch.tagline}</span>
                      <span className="base-biome-trait">{pitch.trait}</span>
                    </button>
                  )
                })}
              </fieldset>
            )}
            {!returning && step === 'landscape' && <p className="intro-note">{INTRO_COPY.note}</p>}
            {!returning && step === 'landscape' && <button className="intro-begin-btn" onClick={() => setStep('colour')}>Back to colours</button>}
            <button className="intro-begin-btn" onClick={() => { if (!returning && step === 'colour') setStep('landscape'); else onBegin(returning ? undefined : biome, returning ? undefined : accent) }} data-testid="intro-begin-btn" data-beacon="intro-begin">
              {returning ? 'RESUME OPERATIONS' : step === 'colour' ? 'CHOOSE LANDSCAPE' : 'ESTABLISH BASE'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/** Shared onboarding/base picker. The preview is the actual Takeon rover painter. */
export function AgencyColourPicker({ value, onChange, player, targets = [] }: { value: string; onChange: (id: string) => void; player?: Player; targets?: Target[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [location, setLocation] = useState('')
  const target = targets.find(t => t.id === location)
  const count = player && target ? locationColourCount(player, target.id) : 0
  const colour = accentColour({ ...player, agencyAccent: { id: value, updatedAt: 0 } }, targets)
  useEffect(() => {
    let cancelled = false
    void import('@takeon/engine').then(engine => {
      const ctx = canvasRef.current?.getContext('2d')
      if (!ctx || cancelled) return
      const spec = { ...engine.defaultSpec(), color: colour }
      const stats = engine.computeStats(spec)
      const rover = { spec, stats, pos: {x:0,y:0}, renderPos: {x:0,y:0}, facing: 0, battery: stats.batteryCapacity, fuel:0, durability:stats.durabilityMax, cargo:{}, cargoUsed:0, moveT:0, moveFrom:null, mining:null } satisfies import('@takeon/engine').RoverState
      const paint = engine.roverPaintContext(rover, 1, 0, 0)
      ctx.clearRect(0,0,520,260); ctx.save(); ctx.translate(260,190); ctx.scale(6 * paint.flip,6)
      engine.explorationRoverPart({ bodyColors: () => accentGradient({ ...player, agencyAccent: { id: value, updatedAt: 0 } }, targets) }).draw(ctx,paint); ctx.restore()
    })
    return () => { cancelled = true }
  }, [colour, value, player, targets])
  return <div className={styles.colourPicker}>
    <canvas ref={canvasRef} width={520} height={260} className={styles.roverPreview} role="img" aria-label="Takeon rover in your agency colour" />
    <p className={styles.colourLabel}>Agency accent · {value.replace(':', ' · ')}</p>
    <div className={styles.swatches} role="group" aria-label="16 starter colours">
      {Object.entries(STARTER_ACCENTS).map(([id, hex]) => <button key={id} type="button" aria-label={id} title={id} aria-pressed={value === id} onClick={() => onChange(id)} style={{ '--swatch': hex } as CSSProperties}><span /></button>)}
    </div>
    {player && <details className={styles.locationColours}><summary>Colours from exploration</summary>
      <label>Location<select aria-label="Colour location" value={location} onChange={e => setLocation(e.target.value)}><option value="">Choose a location</option>{targets.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      {target && <><div className={styles.gradient} style={{ background: `linear-gradient(90deg, ${locationPalette(target).join(',')})` }} aria-label={`${target.name} five-colour gradient`} />
        <div className={styles.locationSwatches}>{locationPalette(target).map((hex, index) => <button key={index} type="button" disabled={index >= count} aria-label={`${target.name} colour ${index + 1}${index >= count ? ', locked' : ''}`} aria-pressed={value === `${target.id}:${index}`} onClick={() => onChange(`${target.id}:${index}`)} style={{ '--swatch': hex } as CSSProperties}><span />{index < count ? 'Choose' : index === 0 ? 'Scan' : `${LOCATION_COLOUR_GOALS[index]} missions`}</button>)}</div>
        <button type="button" disabled={count < 5} aria-pressed={value === `${target.id}:gradient`} onClick={() => onChange(`${target.id}:gradient`)}>{count === 5 ? 'Use location gradient' : 'Gradient · earn all five colours'}</button>
        <p>{count} / 5 earned · Scan, then complete missions here.</p></>}
    </details>}
  </div>
}
