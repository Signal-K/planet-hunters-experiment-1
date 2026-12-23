'use client'

import { useMemo } from 'react'
import styles from './OrbitalScene.module.css'

export type OrbitSceneMode = 'locked' | 'launch' | 'active' | 'practice'

interface OrbitalSceneProps {
  mode: OrbitSceneMode
  /** Stable id for the chosen sky patch (landmark id or sky field id). Seeds the stars and lines. */
  patch: string
  /** True once the telescope is locked on this week's patch (or practice is running). */
  aimed: boolean
  /** True while the aiming control panel is open: on desktop its wide survey viewport replaces the patch screen. */
  chooser?: boolean
}

type StarTone = 'white' | 'cyan' | 'violet' | 'gold'
type TargetTone = 'aimed' | 'search' | 'sim' | 'off'

interface PatchStar {
  x: number
  y: number
  r: number
  tone: StarTone
  bright: boolean
  hero: boolean
  delay: number
}

interface PatchLine {
  key: string
  x1: number
  y1: number
  x2: number
  y2: number
}

const VIEW_W = 400
const VIEW_H = 560
const TARGET_X = 200
const TARGET_Y = 280
const STAR_COUNT = 92
const FIELD_STAR_COUNT = 84

const TONE_COLOR: Record<StarTone, string> = {
  white: '#f6f2ff',
  cyan: '#9fe9ff',
  violet: '#c3b2ff',
  gold: '#ffd77a',
}

const STAR_TONES: readonly StarTone[] = ['white', 'white', 'white', 'cyan', 'cyan', 'violet', 'violet', 'gold']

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

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function buildPatch(seedText: string): { stars: PatchStar[]; lines: PatchLine[] } {
  const seed = hashString(`ph-sky-patch:${seedText}`)
  const rnd = (index: number) => seeded(seed, index)
  const stars: PatchStar[] = []

  for (let i = 0; i < STAR_COUNT; i += 1) {
    const bright = rnd(i * 6 + 2) > 0.87
    stars.push({
      x: round1(10 + rnd(i * 6) * 380),
      y: round1(10 + rnd(i * 6 + 1) * 540),
      r: Number((bright ? 1.8 + rnd(i * 6 + 3) * 1.3 : 0.55 + rnd(i * 6 + 3) * 0.85).toFixed(2)),
      tone: STAR_TONES[Math.floor(rnd(i * 6 + 4) * STAR_TONES.length)],
      bright,
      hero: false,
      delay: Number((rnd(i * 6 + 5) * 5).toFixed(2)),
    })
  }

  // A connected constellation around the target, kept inside the band that
  // shows on phones, plus a few outer stars for tall desktop viewports.
  const anchors: PatchStar[] = []
  for (let i = 0; i < 9; i += 1) {
    const angle = (i / 9) * Math.PI * 2 + (rnd(400 + i) - 0.5) * 0.55
    const rx = 46 + rnd(420 + i) * 106
    const ry = 30 + rnd(440 + i) * 82
    anchors.push({
      x: round1(Math.max(34, Math.min(366, TARGET_X + Math.cos(angle) * rx))),
      y: round1(Math.max(182, Math.min(378, TARGET_Y + Math.sin(angle) * ry))),
      r: Number((2.1 + rnd(460 + i) * 1.3).toFixed(2)),
      tone: STAR_TONES[Math.floor(rnd(480 + i) * 4)],
      bright: true,
      hero: false,
      delay: Number((rnd(500 + i) * 5).toFixed(2)),
    })
  }
  for (let i = 0; i < 4; i += 1) {
    const onLeft = rnd(520 + i) > 0.5
    anchors.push({
      x: round1(onLeft ? 36 + rnd(540 + i) * 86 : 278 + rnd(540 + i) * 86),
      y: round1(rnd(560 + i) > 0.5 ? 92 + rnd(580 + i) * 62 : 428 + rnd(580 + i) * 62),
      r: Number((1.8 + rnd(620 + i) * 0.9).toFixed(2)),
      tone: 'white',
      bright: true,
      hero: false,
      delay: Number((rnd(600 + i) * 5).toFixed(2)),
    })
  }
  const hero: PatchStar = { x: TARGET_X, y: TARGET_Y, r: 3.2, tone: 'gold', bright: true, hero: true, delay: 0.4 }

  const lines: PatchLine[] = []
  const seen = new Set<string>()
  const addLink = (a: PatchStar, b: PatchStar) => {
    const first = a.x < b.x || (a.x === b.x && a.y <= b.y) ? a : b
    const second = first === a ? b : a
    const key = `${first.x},${first.y}-${second.x},${second.y}`
    if (seen.has(key)) return
    seen.add(key)
    lines.push({ key, x1: first.x, y1: first.y, x2: second.x, y2: second.y })
  }
  const nearestTo = (point: PatchStar, pool: PatchStar[], count: number) => pool
    .filter(other => other !== point)
    .map(other => ({ other, distance: Math.hypot(point.x - other.x, point.y - other.y) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count)
  for (const anchor of anchors) {
    for (const { other } of nearestTo(anchor, anchors, 2)) addLink(anchor, other)
  }
  for (const { other } of nearestTo(hero, anchors, 3)) addLink(hero, other)

  return {
    stars: [...stars, ...anchors, hero],
    lines,
  }
}

function buildFieldStars(): Array<{ x: number; y: number; r: number; o: number; tone: StarTone }> {
  const seed = hashString('ph-deep-field')
  return Array.from({ length: FIELD_STAR_COUNT }, (_, index) => ({
    x: Number((seeded(seed, index * 4) * 1440).toFixed(1)),
    y: Number((seeded(seed, index * 4 + 1) * 900).toFixed(1)),
    r: Number((0.5 + seeded(seed, index * 4 + 2) * 0.9).toFixed(2)),
    o: Number((0.16 + seeded(seed, index * 4 + 3) * 0.42).toFixed(2)),
    tone: STAR_TONES[Math.floor(seeded(seed, index * 4 + 3) * STAR_TONES.length)],
  }))
}

const FIELD_STARS = buildFieldStars()

function EarthLimb() {
  return (
    <svg className={styles.earth} viewBox="0 0 900 900" aria-hidden="true">
      <defs>
        <radialGradient id="ph-earth-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#58d0ea" stopOpacity="0" />
          <stop offset="0.83" stopColor="#58d0ea" stopOpacity="0" />
          <stop offset="0.862" stopColor="#9de7ef" stopOpacity="0.34" />
          <stop offset="0.91" stopColor="#58d0ea" stopOpacity="0.1" />
          <stop offset="1" stopColor="#58d0ea" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="ph-earth-ocean" cx="34%" cy="26%" r="86%">
          <stop offset="0" stopColor="#1f4f78" />
          <stop offset="0.3" stopColor="#123456" />
          <stop offset="0.62" stopColor="#0a2038" />
          <stop offset="0.86" stopColor="#050f1d" />
          <stop offset="1" stopColor="#020710" />
        </radialGradient>
        <linearGradient id="ph-earth-shade" x1="0.12" y1="0.08" x2="0.92" y2="0.94">
          <stop offset="0.3" stopColor="#01040b" stopOpacity="0" />
          <stop offset="0.66" stopColor="#01040b" stopOpacity="0.46" />
          <stop offset="0.94" stopColor="#01040b" stopOpacity="0.9" />
        </linearGradient>
        <clipPath id="ph-earth-clip">
          <circle cx="450" cy="450" r="390" />
        </clipPath>
      </defs>
      <circle cx="450" cy="450" r="470" fill="url(#ph-earth-halo)" />
      <g clipPath="url(#ph-earth-clip)">
        <circle cx="450" cy="450" r="390" fill="url(#ph-earth-ocean)" />
        <g className={styles.land}>
          <path d="M232 252 C300 206 380 220 422 268 C462 316 506 332 500 394 C494 452 442 470 412 520 C382 568 324 562 292 524 C252 474 200 430 196 352 C192 300 204 274 232 252 Z" />
          <path d="M520 560 C566 530 640 540 668 590 C690 632 660 692 602 696 C548 700 510 662 506 618 C504 590 506 574 520 560 Z" />
          <path d="M156 612 C188 590 232 600 242 640 C248 676 214 704 176 692 C144 680 134 636 156 612 Z" />
        </g>
        <g className={styles.clouds}>
          <path d="M112 362 C214 322 330 338 420 372 C502 402 590 396 682 430 C610 448 520 440 450 420 C360 396 258 402 158 390 Z" />
          <path d="M246 482 C338 452 430 462 520 492 C600 518 662 512 724 542 C640 558 560 548 490 528 C420 510 330 512 258 502 Z" />
          <path d="M398 236 C470 212 562 224 644 250 C592 268 510 262 448 250 Z" />
          <path d="M120 602 C190 580 262 592 320 618 C254 628 186 624 126 618 Z" />
          <path d="M556 344 C610 326 670 332 720 354 C668 366 612 364 560 358 Z" />
        </g>
        <circle cx="450" cy="450" r="390" fill="url(#ph-earth-shade)" />
        <g className={styles.cityLights}>
          <circle cx="618" cy="676" r="1.7" />
          <circle cx="646" cy="652" r="1.3" />
          <circle cx="694" cy="612" r="1.8" />
          <circle cx="712" cy="648" r="1.2" />
          <circle cx="574" cy="716" r="1.5" />
          <circle cx="668" cy="702" r="1.1" />
          <circle cx="742" cy="586" r="1.4" />
          <circle cx="596" cy="742" r="1.1" />
          <circle cx="634" cy="716" r="1.6" />
        </g>
      </g>
      <circle cx="450" cy="450" r="390" fill="none" stroke="#9de7ef" strokeWidth="2.4" opacity="0.5" />
      <circle cx="450" cy="450" r="397" fill="none" stroke="#58d0ea" strokeWidth="2.2" opacity="0.2" />
    </svg>
  )
}

function TelescopeArt() {
  return (
    <svg viewBox="0 0 460 330" className={styles.telescopeSvg} aria-hidden="true">
      <defs>
        <linearGradient id="ph-scope-hull" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbf8ee" />
          <stop offset="0.52" stopColor="#d5d9d0" />
          <stop offset="1" stopColor="#8b9fa9" />
        </linearGradient>
        <linearGradient id="ph-scope-wing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1c4a76" />
          <stop offset="1" stopColor="#081a30" />
        </linearGradient>
        <linearGradient id="ph-scope-hood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#efeade" />
          <stop offset="0.55" stopColor="#bcc5c0" />
          <stop offset="1" stopColor="#7b909c" />
        </linearGradient>
      </defs>
      <g transform="rotate(-13 230 170)">
        <rect x="150" y="28" width="178" height="66" rx="5" fill="url(#ph-scope-wing)" stroke="#040a14" strokeWidth="4" />
        <g stroke="#58d0ea" strokeWidth="1.2" opacity="0.42">
          <line x1="150" y1="50" x2="328" y2="50" />
          <line x1="150" y1="72" x2="328" y2="72" />
          <line x1="178" y1="28" x2="178" y2="94" />
          <line x1="206" y1="28" x2="206" y2="94" />
          <line x1="234" y1="28" x2="234" y2="94" />
          <line x1="262" y1="28" x2="262" y2="94" />
          <line x1="290" y1="28" x2="290" y2="94" />
          <line x1="318" y1="28" x2="318" y2="94" />
        </g>
        <path d="M156 32 L206 32 L176 90 L156 90 Z" fill="#9de7ef" opacity="0.16" />
        <rect x="220" y="90" width="28" height="38" fill="#7f95a1" stroke="#040a14" strokeWidth="3" />

        <g transform="translate(190 216)">
          <rect x="0" y="0" width="106" height="22" rx="4" fill="#d9d5c8" stroke="#040a14" strokeWidth="3" />
          <line x1="26" y1="3" x2="26" y2="19" stroke="#2b4d6b" strokeWidth="2" />
          <line x1="53" y1="3" x2="53" y2="19" stroke="#2b4d6b" strokeWidth="2" />
          <line x1="80" y1="3" x2="80" y2="19" stroke="#2b4d6b" strokeWidth="2" />
        </g>

        <rect x="118" y="124" width="228" height="90" rx="30" fill="url(#ph-scope-hull)" stroke="#040a14" strokeWidth="4.5" />
        <rect x="172" y="124" width="16" height="90" fill="#2f6f9f" opacity="0.92" />
        <rect x="248" y="124" width="10" height="90" fill="#58d0ea" opacity="0.85" />
        <rect x="306" y="124" width="10" height="90" fill="#2f6f9f" opacity="0.92" />
        <rect x="136" y="132" width="190" height="9" rx="4.5" fill="#ffffff" opacity="0.38" />
        <rect x="152" y="188" width="172" height="16" rx="4" fill="#0d1f33" opacity="0.86" />
        <line x1="164" y1="196" x2="312" y2="196" stroke="#9de7ef" strokeWidth="2" strokeDasharray="4 6" opacity="0.8" />

        <path d="M118 126 L62 104 L62 234 L118 212 Z" fill="url(#ph-scope-hood)" stroke="#040a14" strokeWidth="4.5" strokeLinejoin="round" />
        <ellipse cx="62" cy="169" rx="21" ry="65" fill="#050c16" stroke="#040a14" strokeWidth="4.5" />
        <ellipse cx="62" cy="169" rx="13" ry="49" fill="#0a2138" stroke="#58d0ea" strokeWidth="2.5" opacity="0.9" />
        <ellipse cx="62" cy="169" rx="7" ry="28" fill="#061320" />

        <rect x="342" y="126" width="22" height="86" rx="8" fill="#8ea3af" stroke="#040a14" strokeWidth="4" />
        <rect x="352" y="142" width="6" height="54" rx="3" fill="#244a6a" />

        <rect x="148" y="103" width="30" height="24" rx="6" fill="#d9dfdb" stroke="#040a14" strokeWidth="3.5" />
        <circle cx="163" cy="107" r="6" fill="#58d0ea" stroke="#040a14" strokeWidth="2.5" />
        <rect x="192" y="110" width="20" height="18" rx="5" fill="#cbd5d3" stroke="#040a14" strokeWidth="3" />

        <line x1="322" y1="126" x2="368" y2="64" stroke="#040a14" strokeWidth="4" />
        <g transform="rotate(-24 378 58)">
          <ellipse cx="378" cy="58" rx="38" ry="17" fill="#efe9da" stroke="#040a14" strokeWidth="3.5" />
          <ellipse cx="378" cy="58" rx="26" ry="10" fill="#cdd6d2" />
          <line x1="378" y1="58" x2="408" y2="40" stroke="#040a14" strokeWidth="2.5" />
          <circle cx="409" cy="39" r="5" fill="#f2c24c" stroke="#040a14" strokeWidth="2.5" />
        </g>

        <circle className={styles.beacon} cx="330" cy="119" r="5.5" fill="#f2c24c" stroke="#040a14" strokeWidth="2" />
        <circle cx="300" cy="221" r="3.5" fill="#58d0ea" />
      </g>
    </svg>
  )
}

export default function OrbitalScene({ mode, patch, aimed, chooser = false }: OrbitalSceneProps) {
  const { stars, lines } = useMemo(() => buildPatch(patch), [patch])
  const tone: TargetTone = mode === 'locked'
    ? 'off'
    : mode === 'practice'
      ? 'sim'
      : aimed
        ? 'aimed'
        : 'search'
  const showCraft = mode !== 'locked'

  return (
    <div className={styles.scene} data-testid="planet-hunters-scene" data-scene-mode={mode} data-target-tone={tone} data-chooser={chooser ? 'true' : 'false'} aria-hidden="true">
      <div className={styles.backdrop} />
      <svg className={styles.fieldStars} viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
        {FIELD_STARS.map((star, index) => (
          <circle key={index} cx={star.x} cy={star.y} r={star.r} fill={TONE_COLOR[star.tone]} opacity={star.o} />
        ))}
      </svg>

      <div className={styles.patch} data-tone={tone}>
        <div className={styles.sky}>
          <svg className={styles.chart} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="xMidYMid slice">
            <defs>
              <radialGradient id="ph-patch-glow" cx="50%" cy="50%" r="58%">
                <stop offset="0" stopColor="#241458" stopOpacity="0.72" />
                <stop offset="0.48" stopColor="#140c32" stopOpacity="0.42" />
                <stop offset="1" stopColor="#060410" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="#060410" />
            <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="url(#ph-patch-glow)" />
            {[50, 100, 150, 200, 250, 300, 350].map(x => (
              <line key={`gx-${x}`} x1={x} x2={x} y1={0} y2={VIEW_H} className={styles.grid} />
            ))}
            {[40, 100, 160, 220, 280, 340, 400, 460, 520].map(y => (
              <line key={`gy-${y}`} x1={0} x2={VIEW_W} y1={y} y2={y} className={styles.grid} />
            ))}
            <line x1={TARGET_X} x2={TARGET_X} y1={0} y2={VIEW_H} className={styles.axis} />
            <line x1={0} x2={VIEW_W} y1={TARGET_Y} y2={TARGET_Y} className={styles.axis} />
            <g className={styles.chartInner}>
              <circle cx={TARGET_X} cy={TARGET_Y} r={128} className={styles.rangeRing} />
              <circle cx={TARGET_X} cy={TARGET_Y} r={196} className={styles.rangeRing} />

              <g className={styles.webGlow}>
                {lines.map(line => <line key={line.key} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />)}
              </g>
              <g className={styles.web}>
                {lines.map(line => <line key={line.key} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />)}
              </g>

              {stars.map((star, index) => (
                <g
                  key={index}
                  className={star.bright ? styles.twinkle : undefined}
                  style={{ color: TONE_COLOR[star.tone], animationDelay: `${star.delay}s` }}
                  opacity={star.bright ? 1 : 0.76}
                >
                  {star.bright && <circle cx={star.x} cy={star.y} r={Number((star.r * 3.4).toFixed(2))} className={styles.halo} />}
                  <circle cx={star.x} cy={star.y} r={star.r} fill="currentColor" />
                  {star.hero && (
                    <path
                      d={`M${star.x} ${star.y - 16} L${star.x + 2.8} ${star.y - 2.8} L${star.x + 16} ${star.y} L${star.x + 2.8} ${star.y + 2.8} L${star.x} ${star.y + 16} L${star.x - 2.8} ${star.y + 2.8} L${star.x - 16} ${star.y} L${star.x - 2.8} ${star.y - 2.8} Z`}
                      fill="currentColor"
                    />
                  )}
                </g>
              ))}

              {tone !== 'off' && (
                <g className={styles.target} data-tone={tone}>
                  <circle cx={TARGET_X} cy={TARGET_Y} r={62} className={styles.ringOuter} />
                  <circle cx={TARGET_X} cy={TARGET_Y} r={36} className={styles.ringInner} />
                  <g className={styles.ticks}>
                    <line x1={128} y1={TARGET_Y} x2={166} y2={TARGET_Y} />
                    <line x1={234} y1={TARGET_Y} x2={272} y2={TARGET_Y} />
                    <line x1={TARGET_X} y1={206} x2={TARGET_X} y2={244} />
                    <line x1={TARGET_X} y1={316} x2={TARGET_X} y2={354} />
                  </g>
                  <path d={`M${TARGET_X} ${TARGET_Y - 20} L${TARGET_X + 20} ${TARGET_Y} L${TARGET_X} ${TARGET_Y + 20} L${TARGET_X - 20} ${TARGET_Y} Z`} className={styles.diamond} />
                  {tone !== 'aimed' && (
                    <g className={styles.sweep}>
                      <line x1={TARGET_X} y1={TARGET_Y} x2={TARGET_X} y2={TARGET_Y - 210} className={styles.sweepLine} />
                    </g>
                  )}
                </g>
              )}
            </g>
          </svg>
        </div>

        <EarthLimb />

        {showCraft && (
          <div className={styles.craftSlot} data-offline={mode === 'launch'}>
            <TelescopeArt />
          </div>
        )}

        <span className={styles.corner} data-corner="tl" />
        <span className={styles.corner} data-corner="tr" />
        <span className={styles.corner} data-corner="bl" />
        <span className={styles.corner} data-corner="br" />
      </div>

      <div className={styles.vignette} />
    </div>
  )
}
