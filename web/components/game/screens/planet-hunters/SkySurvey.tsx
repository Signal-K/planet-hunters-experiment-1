'use client'

import { useMemo, useRef, useState } from 'react'
import type React from 'react'
import type { PlanetHunterSector } from '@/lib/planet-hunters'
import { TOTAL_FIELDS, formatDec, formatRa } from '@/lib/research/sky-map'
import styles from './SkySurvey.module.css'

interface SkySurveyProps {
  sectors: PlanetHunterSector[]
  fieldsMapped: number
  onAim: (aim: { ra: number; dec: number }) => void
}

type StarTone = 'white' | 'cyan' | 'violet' | 'gold'

const TONE_CLASS: Record<StarTone, string> = {
  white: styles.starWhite,
  cyan: styles.starCyan,
  violet: styles.starViolet,
  gold: styles.starGold,
}

const TONES: readonly StarTone[] = ['white', 'white', 'cyan', 'white', 'violet', 'gold']

function hashString(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function seeded(seed: number, index: number): number {
  let h = seed ^ Math.imul(index + 1, 0x374b9eb9)
  h ^= h >>> 16
  h = Math.imul(h, 0x2205c0b1)
  h ^= h >>> 15
  h = Math.imul(h, 0x846ca68b)
  h ^= h >>> 16
  return (h >>> 0) / 0xffffffff
}

const round1 = (value: number) => Math.round(value * 10) / 10

interface SkyStar {
  x: number
  y: number
  r: number
  o: number
  tone: StarTone
}

const SKY_W = 1200
const SKY_H = 680

// Fixed backdrop stars for the survey scene, the same on every render.
const SKY_STARS: SkyStar[] = (() => {
  const seed = hashString('ph-survey-sky')
  return Array.from({ length: 86 }, (_, index) => ({
    x: round1(seeded(seed, index * 5) * SKY_W),
    y: round1(seeded(seed, index * 5 + 1) * SKY_H),
    r: round1(0.6 + seeded(seed, index * 5 + 2) * 1.5),
    o: round1(0.22 + seeded(seed, index * 5 + 3) * 0.55),
    tone: TONES[Math.floor(seeded(seed, index * 5 + 4) * 4)],
  }))
})()

// A few faint chart lines that run behind the whole survey scene.
const SKY_LINKS: Array<[number, number, number, number]> = [
  [84, 132, 210, 206],
  [210, 206, 322, 152],
  [322, 152, 438, 244],
  [438, 244, 548, 188],
  [640, 96, 748, 168],
  [748, 168, 868, 112],
  [868, 112, 982, 204],
  [982, 204, 1104, 148],
  [120, 500, 238, 436],
  [238, 436, 356, 514],
  [356, 514, 468, 452],
  [716, 512, 838, 448],
  [838, 448, 954, 540],
  [954, 540, 1082, 470],
]

interface ClusterStar {
  x: number
  y: number
  r: number
  tone: StarTone
}

interface Cluster {
  stars: ClusterStar[]
  links: Array<[ClusterStar, ClusterStar]>
}

const HERO_X = 100
const HERO_Y = 58

// Each sky sector is drawn as its own small constellation around a target star.
function buildCluster(seedText: string): Cluster {
  const seed = hashString(`ph-survey-sector:${seedText}`)
  const rnd = (index: number) => seeded(seed, index)
  const hero: ClusterStar = { x: HERO_X, y: HERO_Y, r: 3.4, tone: 'gold' }
  const others: ClusterStar[] = []
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2 + (rnd(i * 5) - 0.5) * 0.9
    const dist = 30 + rnd(i * 5 + 1) * 34
    others.push({
      x: round1(HERO_X + Math.cos(angle) * dist),
      y: round1(HERO_Y + Math.sin(angle) * dist * 0.62),
      r: round1(1.7 + rnd(i * 5 + 2) * 1.3),
      tone: TONES[Math.floor(rnd(i * 5 + 3) * TONES.length)],
    })
  }
  const links: Array<[ClusterStar, ClusterStar]> = []
  const nearest = others
    .map(star => ({ star, distance: Math.hypot(star.x - hero.x, star.y - hero.y) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3)
  for (const { star } of nearest) links.push([hero, star])
  links.push([others[0], others[2]], [others[1], others[3]], [others[3], others[4]])
  return { stars: [hero, ...others], links }
}

export default function SkySurvey({ sectors, fieldsMapped, onAim }: SkySurveyProps) {
  const clusters = useMemo(
    () => Object.fromEntries(sectors.map(sector => [sector.landmark.id, buildCluster(sector.landmark.id)])),
    [sectors],
  )
  const firstOpenId = sectors.find(sector => !sector.scanned)?.landmark.id ?? sectors[0]?.landmark.id ?? null
  const [hotId, setHotId] = useState<string | null>(null)
  const targetRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const hot = sectors.find(sector => sector.landmark.id === hotId)
    ?? sectors.find(sector => sector.landmark.id === firstOpenId)
    ?? sectors[0]
  const scannedCount = sectors.filter(sector => sector.scanned).length

  if (!hot) return null

  const movePointer = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? -1
        : event.key === 'Home'
          ? -index
          : event.key === 'End'
            ? sectors.length - 1 - index
            : 0
    if (step === 0) return
    event.preventDefault()
    const next = (index + step + sectors.length) % sectors.length
    const nextId = sectors[next].landmark.id
    setHotId(nextId)
    targetRefs.current[nextId]?.focus()
  }

  return (
    <div className={styles.scene} data-testid="planet-hunters-aim-viewport" data-hot={hot.landmark.id}>
      <svg className={styles.sky} viewBox={`0 0 ${SKY_W} ${SKY_H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id="ph-survey-nebula" cx="32%" cy="38%" r="62%">
            <stop offset="0" stopColor="#3a1f86" stopOpacity="0.55" />
            <stop offset="0.45" stopColor="#1d114d" stopOpacity="0.32" />
            <stop offset="1" stopColor="#05040f" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ph-survey-blue" cx="82%" cy="74%" r="55%">
            <stop offset="0" stopColor="#1c4c78" stopOpacity="0.4" />
            <stop offset="1" stopColor="#05040f" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width={SKY_W} height={SKY_H} fill="#05040f" />
        <rect width={SKY_W} height={SKY_H} fill="url(#ph-survey-nebula)" />
        <rect width={SKY_W} height={SKY_H} fill="url(#ph-survey-blue)" />
        <path className={styles.milky} d="M-40 580 C 240 440 470 480 690 310 C 860 176 1040 196 1240 92" />
        {SKY_LINKS.map(([x1, y1, x2, y2], index) => (
          <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} className={styles.skyLink} />
        ))}
        {SKY_STARS.map((star, index) => (
          <circle key={index} cx={star.x} cy={star.y} r={star.r} opacity={star.o} className={TONE_CLASS[star.tone]} />
        ))}
      </svg>

      <svg className={styles.grid} viewBox="0 0 960 420" preserveAspectRatio="none" aria-hidden="true">
        {[120, 240, 360, 480, 600, 720, 840].map(x => (
          <line key={`x-${x}`} x1={x} x2={x} y1={0} y2={420} className={x === 480 ? styles.gridMajor : styles.gridLine} />
        ))}
        {[70, 140, 210, 280, 350].map(y => (
          <line key={`y-${y}`} x1={0} x2={960} y1={y} y2={y} className={y === 210 ? styles.gridMajor : styles.gridLine} />
        ))}
      </svg>

      <span className={styles.sweep} aria-hidden="true" />
      <span className={styles.corner} data-corner="tl" aria-hidden="true" />
      <span className={styles.corner} data-corner="tr" aria-hidden="true" />
      <span className={styles.corner} data-corner="bl" aria-hidden="true" />
      <span className={styles.corner} data-corner="br" aria-hidden="true" />

      <div className={styles.bar}>
        <span className={styles.barTitle}>PH-1 · Sky survey</span>
        <span className={styles.coverage} data-testid="planet-hunters-aim-coverage">
          {sectors.map(sector => (
            <i key={sector.landmark.id} data-lit={sector.scanned} aria-hidden="true" />
          ))}
          <span>{scannedCount}/{sectors.length} scanned</span>
          <span className={styles.fieldCount} data-testid="planet-hunters-aim-fields">{fieldsMapped}/{TOTAL_FIELDS} fields</span>
        </span>
      </div>

      <ul className={styles.sectors} aria-label="Sky sectors">
        {sectors.map(({ landmark, scanned, scanTotal, scanFresh }, index) => {
          const cluster = clusters[landmark.id]
          const isHot = hot.landmark.id === landmark.id
          return (
            <li key={landmark.id} className={styles.sectorCell}>
              <button
                ref={el => { targetRefs.current[landmark.id] = el }}
                type="button"
                className={styles.sector}
                data-testid={`planet-hunters-aim-${landmark.id}`}
                data-scanned={scanned ? 'true' : 'false'}
                data-hot={isHot ? 'true' : 'false'}
                aria-label={`${scanned ? 'Scanned' : 'Open'} sector ${index + 1}: ${landmark.name}, ${formatRa(landmark.ra)}, ${formatDec(landmark.dec)}. Weekly scan covers ${scanTotal} fields, ${scanFresh} new`}
                onPointerEnter={() => setHotId(landmark.id)}
                onFocus={() => setHotId(landmark.id)}
                onClick={() => onAim({ ra: landmark.ra, dec: landmark.dec })}
                onKeyDown={event => movePointer(event, index)}
              >
                <span className={styles.clusterWrap} aria-hidden="true">
                  <svg className={styles.cluster} viewBox="0 0 200 120" preserveAspectRatio="xMidYMid meet">
                    <g className={styles.links}>
                      {cluster.links.map(([a, b], linkIndex) => (
                        <line key={linkIndex} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                      ))}
                    </g>
                    {cluster.stars.map((star, starIndex) => (
                      <circle key={starIndex} cx={star.x} cy={star.y} r={star.r} className={TONE_CLASS[star.tone]} />
                    ))}
                    <g className={styles.reticle}>
                      <circle cx={HERO_X} cy={HERO_Y} r={34} className={styles.ringOuter} />
                      <circle cx={HERO_X} cy={HERO_Y} r={20} className={styles.ringInner} />
                      <path d="M100 36 L122 58 L100 80 L78 58 Z" className={styles.diamond} />
                      <line x1={HERO_X} y1={12} x2={HERO_X} y2={26} />
                      <line x1={HERO_X} y1={90} x2={HERO_X} y2={104} />
                      <line x1={54} y1={HERO_Y} x2={68} y2={HERO_Y} />
                      <line x1={132} y1={HERO_Y} x2={146} y2={HERO_Y} />
                    </g>
                  </svg>
                  {scanned && <span className={styles.scanMesh} />}
                </span>
                <span className={styles.sectorMeta}>
                  <span className={styles.sectorState}>
                    <i className={styles.stateDot} aria-hidden="true" />
                    {scanned ? 'Scanned' : 'Open'}
                  </span>
                  <span className={styles.sectorNum}>{String(index + 1).padStart(2, '0')}</span>
                </span>
                <span className={styles.sectorName}>{landmark.name}</span>
                <span className={styles.sectorCoords}>{formatRa(landmark.ra)} · {formatDec(landmark.dec)}</span>
              </button>
            </li>
          )
        })}
      </ul>

      <div className={styles.axis} aria-hidden="true">
        <span>RA 00h</span>
        <span>Dec +90° north to −90° south</span>
        <span>RA 24h</span>
      </div>

      <div className={styles.readout} data-testid="planet-hunters-aim-pointer" data-scanned={hot.scanned ? 'true' : 'false'}>
        <span className={styles.readoutLamp} aria-hidden="true" />
        <span className={styles.readoutKick}>Pointing at</span>
        <strong className={styles.readoutName}>{hot.landmark.name}</strong>
        <span className={styles.readoutMeta}>{formatRa(hot.landmark.ra)} · {formatDec(hot.landmark.dec)}</span>
        <span className={styles.readoutState}>{hot.scanned ? 'Scanned' : 'Open'}</span>
        <span className={styles.footprint} data-testid="planet-hunters-aim-scan" data-fresh={hot.scanFresh}>
          <span className={styles.footprintKick}>Weekly scan</span>
          <span className={styles.footprintCells} aria-hidden="true">
            {Array.from({ length: hot.scanTotal }, (_, cell) => (
              <i key={cell} data-new={cell >= hot.scanTotal - hot.scanFresh} />
            ))}
          </span>
          <span className={styles.footprintText}>
            {hot.scanFresh > 0
              ? `${hot.scanFresh} new field${hot.scanFresh === 1 ? '' : 's'} of ${hot.scanTotal}`
              : `All ${hot.scanTotal} fields mapped`}
          </span>
        </span>
        <p className={styles.readoutNote}>
          {hot.scanned
            ? hot.scanFresh > 0
              ? 'Already charted. This patch still has unmapped fields around it.'
              : 'Already charted. Every field in this patch is mapped, so aim elsewhere to scan more sky.'
            : hot.landmark.note}
        </p>
        <p className={styles.readoutHint}>Click or tap a sector to aim PH-1. Each weekly scan maps a 3 by 3 patch of sky fields. Arrow keys move the pointer; Enter aims.</p>
      </div>
    </div>
  )
}
