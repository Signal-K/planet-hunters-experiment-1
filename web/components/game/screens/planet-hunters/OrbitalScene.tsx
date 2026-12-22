'use client'

import styles from './OrbitalScene.module.css'

export type OrbitSceneMode = 'locked' | 'launch' | 'active' | 'practice'

const STAR_COUNT = 118

function fract(seed: number): number {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return value - Math.floor(value)
}

const STARS = Array.from({ length: STAR_COUNT }, (_, index) => {
  const seed = index + 1
  const bright = fract(seed * 3.17) > 0.87
  const warm = fract(seed * 5.71) > 0.9
  return {
    cx: Number((fract(seed * 1.37) * 1440).toFixed(1)),
    cy: Number((fract(seed * 2.11) * 900).toFixed(1)),
    r: Number((bright ? 1.45 + fract(seed * 4.3) * 0.9 : 0.55 + fract(seed * 4.3) * 0.8).toFixed(2)),
    bright,
    warm,
    delay: Number((fract(seed * 7.3) * 6).toFixed(2)),
  }
})

function EarthLimb() {
  return (
    <svg className={styles.earth} viewBox="0 0 900 900" aria-hidden="true">
      <defs>
        <radialGradient id="ph-earth-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#58d0ea" stopOpacity="0" />
          <stop offset="0.8" stopColor="#58d0ea" stopOpacity="0" />
          <stop offset="0.838" stopColor="#9de7ef" stopOpacity="0.5" />
          <stop offset="0.89" stopColor="#58d0ea" stopOpacity="0.16" />
          <stop offset="1" stopColor="#58d0ea" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="ph-earth-ocean" cx="34%" cy="26%" r="86%">
          <stop offset="0" stopColor="#5aa9d9" />
          <stop offset="0.28" stopColor="#2a71a8" />
          <stop offset="0.58" stopColor="#13406f" />
          <stop offset="0.82" stopColor="#0a2647" />
          <stop offset="1" stopColor="#06162c" />
        </radialGradient>
        <linearGradient id="ph-earth-shade" x1="0.12" y1="0.08" x2="0.92" y2="0.94">
          <stop offset="0.34" stopColor="#020812" stopOpacity="0" />
          <stop offset="0.68" stopColor="#020812" stopOpacity="0.42" />
          <stop offset="0.94" stopColor="#020812" stopOpacity="0.86" />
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
      <circle cx="450" cy="450" r="390" fill="none" stroke="#bdf4ff" strokeWidth="2.6" opacity="0.85" />
      <circle cx="450" cy="450" r="396" fill="none" stroke="#58d0ea" strokeWidth="2.4" opacity="0.32" />
    </svg>
  )
}

function TelescopeArt() {
  return (
    <svg viewBox="0 0 460 330" className={styles.telescopeSvg} aria-hidden="true">
      <defs>
        <linearGradient id="ph-scope-hull" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbf8ee" />
          <stop offset="0.52" stopColor="#dde0d6" />
          <stop offset="1" stopColor="#9fb2bb" />
        </linearGradient>
        <linearGradient id="ph-scope-wing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#215687" />
          <stop offset="1" stopColor="#0a2039" />
        </linearGradient>
        <linearGradient id="ph-scope-hood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3efe4" />
          <stop offset="0.55" stopColor="#c6cec9" />
          <stop offset="1" stopColor="#8498a3" />
        </linearGradient>
      </defs>
      <g transform="rotate(-13 230 170)">
        <rect x="150" y="28" width="178" height="66" rx="5" fill="url(#ph-scope-wing)" stroke="#06101d" strokeWidth="4" />
        <g stroke="#58d0ea" strokeWidth="1.2" opacity="0.5">
          <line x1="150" y1="50" x2="328" y2="50" />
          <line x1="150" y1="72" x2="328" y2="72" />
          <line x1="178" y1="28" x2="178" y2="94" />
          <line x1="206" y1="28" x2="206" y2="94" />
          <line x1="234" y1="28" x2="234" y2="94" />
          <line x1="262" y1="28" x2="262" y2="94" />
          <line x1="290" y1="28" x2="290" y2="94" />
          <line x1="318" y1="28" x2="318" y2="94" />
        </g>
        <path d="M156 32 L206 32 L176 90 L156 90 Z" fill="#9de7ef" opacity="0.18" />
        <rect x="220" y="90" width="28" height="38" fill="#7f95a1" stroke="#06101d" strokeWidth="3" />

        <g transform="translate(190 216)">
          <rect x="0" y="0" width="106" height="22" rx="4" fill="#d9d5c8" stroke="#06101d" strokeWidth="3" />
          <line x1="26" y1="3" x2="26" y2="19" stroke="#2b4d6b" strokeWidth="2" />
          <line x1="53" y1="3" x2="53" y2="19" stroke="#2b4d6b" strokeWidth="2" />
          <line x1="80" y1="3" x2="80" y2="19" stroke="#2b4d6b" strokeWidth="2" />
        </g>

        <rect x="118" y="124" width="228" height="90" rx="30" fill="url(#ph-scope-hull)" stroke="#06101d" strokeWidth="4.5" />
        <rect x="172" y="124" width="16" height="90" fill="#2f6f9f" opacity="0.92" />
        <rect x="248" y="124" width="10" height="90" fill="#58d0ea" opacity="0.85" />
        <rect x="306" y="124" width="10" height="90" fill="#2f6f9f" opacity="0.92" />
        <rect x="136" y="132" width="190" height="9" rx="4.5" fill="#ffffff" opacity="0.4" />
        <rect x="152" y="188" width="172" height="16" rx="4" fill="#132a43" opacity="0.8" />
        <text x="238" y="200" textAnchor="middle" className={styles.hullText}>PH-1</text>

        <path d="M118 126 L62 104 L62 234 L118 212 Z" fill="url(#ph-scope-hood)" stroke="#06101d" strokeWidth="4.5" strokeLinejoin="round" />
        <ellipse cx="62" cy="169" rx="21" ry="65" fill="#050c16" stroke="#06101d" strokeWidth="4.5" />
        <ellipse cx="62" cy="169" rx="13" ry="49" fill="#0a2138" stroke="#58d0ea" strokeWidth="2.5" opacity="0.9" />
        <ellipse cx="62" cy="169" rx="7" ry="28" fill="#061320" />

        <rect x="342" y="126" width="22" height="86" rx="8" fill="#8ea3af" stroke="#06101d" strokeWidth="4" />
        <rect x="352" y="142" width="6" height="54" rx="3" fill="#244a6a" />

        <rect x="148" y="103" width="30" height="24" rx="6" fill="#d9dfdb" stroke="#06101d" strokeWidth="3.5" />
        <circle cx="163" cy="107" r="6" fill="#58d0ea" stroke="#06101d" strokeWidth="2.5" />
        <rect x="192" y="110" width="20" height="18" rx="5" fill="#cbd5d3" stroke="#06101d" strokeWidth="3" />

        <line x1="322" y1="126" x2="368" y2="64" stroke="#06101d" strokeWidth="4" />
        <g transform="rotate(-24 378 58)">
          <ellipse cx="378" cy="58" rx="38" ry="17" fill="#efe9da" stroke="#06101d" strokeWidth="3.5" />
          <ellipse cx="378" cy="58" rx="26" ry="10" fill="#cdd6d2" />
          <line x1="378" y1="58" x2="408" y2="40" stroke="#06101d" strokeWidth="2.5" />
          <circle cx="409" cy="39" r="5" fill="#f2c24c" stroke="#06101d" strokeWidth="2.5" />
        </g>

        <circle className={styles.beacon} cx="330" cy="119" r="5.5" fill="#f2c24c" stroke="#06101d" strokeWidth="2" />
        <circle cx="300" cy="221" r="3.5" fill="#58d0ea" />
      </g>
    </svg>
  )
}

export default function OrbitalScene({ mode }: { mode: OrbitSceneMode }) {
  const showTelescope = mode !== 'locked'
  return (
    <div className={styles.scene} data-testid="planet-hunters-scene" data-scene-mode={mode} aria-hidden="true">
      <div className={styles.deepSpace} />
      <svg className={styles.stars} viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
        {STARS.map((star, index) => (
          <circle
            key={index}
            cx={star.cx}
            cy={star.cy}
            r={star.r}
            className={`${styles.star} ${star.bright ? styles.starBright : ''} ${star.warm ? styles.starWarm : ''}`}
            style={star.bright ? { animationDelay: `${star.delay}s` } : undefined}
          />
        ))}
        <g className={styles.sparkle}>
          <path d="M1030 116 L1036 134 L1054 140 L1036 146 L1030 164 L1024 146 L1006 140 L1024 134 Z" />
          <circle cx="1030" cy="140" r="3.6" />
        </g>
        <g className={`${styles.sparkle} ${styles.sparkleWarm}`}>
          <path d="M226 78 L230 92 L244 96 L230 100 L226 114 L222 100 L208 96 L222 92 Z" />
          <circle cx="226" cy="96" r="2.6" />
        </g>
      </svg>
      <div className={styles.milky} />
      <EarthLimb />
      {showTelescope && (
        <div className={styles.telescopeWrap} data-offline={mode === 'launch'}>
          <TelescopeArt />
        </div>
      )}
      {(mode === 'launch' || mode === 'practice') && (
        <span className={styles.sceneTag} data-tone={mode === 'launch' ? 'warn' : 'sim'}>
          {mode === 'launch' ? 'AWAITING LAUNCH' : 'SIMULATION FEED · NO SCIENCE CREDIT'}
        </span>
      )}
      {mode !== 'locked' && (
        <div className={styles.reticle}>
          <i /><i /><i /><i />
          <span className={styles.reticleDot} />
        </div>
      )}
      <div className={styles.vignette} />
    </div>
  )
}
