'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { STARTER_ACCENTS, LOCATION_COLOUR_GOALS, accentGradient, locationPalette, locationColourCount, accentColour } from '@/lib/launchpad/workshop'
import type { Player } from '@/lib/game-types'
import type { Target } from '@/lib/data'
import styles from '@/components/game/hub/HubLayout.module.css'

/** Shared agency palette control used from Base settings and customization. */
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
