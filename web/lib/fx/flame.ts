/**
 * One rocket flame for the whole game. Every engine burn (launch flight, mining ship, pad exhaust, rocket builder,
 * landing) draws through here, so they flicker, lick and spark the same way instead of each being its own sprite.
 *
 * The flame is stateless: its shape is a pure function of `time`, so it can be drawn into any canvas, or turned into
 * an SVG path, with no particle bookkeeping. It points along +y from the nozzle at the origin.
 */

export interface FlamePalette {
  /** Soft halo around the whole burn. */
  glow: string
  /** Outer sheath, the cool red/orange edge. */
  outer: string
  /** Main body. */
  mid: string
  /** Hot inner flame. */
  hot: string
  /** Core at the nozzle. */
  core: string
}

export const FLAME_PALETTES = {
  /** The pixel-art kit burn: white core, yellow body, cyan edge, no orange (SSL-458, SSL-523). */
  kit: { glow: 'rgba(120,205,255,0.5)', outer: '#3f9be0', mid: '#8fd6f2', hot: '#ffe27a', core: '#ffffff' },
  /** Kerolox: the default orange burn. */
  fire: { glow: 'rgba(255,150,60,0.55)', outer: '#ff5a1f', mid: '#ff9a2e', hot: '#ffd35c', core: '#fff6df' },
  /** Fitted high-power engines. */
  violet: { glow: 'rgba(160,130,255,0.55)', outer: '#6a4bff', mid: '#9d86ff', hot: '#d9ccff', core: '#ffffff' },
  /** Hydrolox / cold-gas: pale blue. */
  ion: { glow: 'rgba(110,200,255,0.55)', outer: '#2f7bff', mid: '#6cc4ff', hot: '#c9ecff', core: '#ffffff' },
} satisfies Record<string, FlamePalette>

export interface FlameOptions {
  /** Flame length from the nozzle, in the context's units. */
  length: number
  /** Width at the nozzle. */
  width: number
  /** Seconds. Drives all motion. */
  time: number
  /** Varies the flicker between engines so two flames never move in step. */
  seed?: number
  palette?: FlamePalette
  /** Sparks trailing the flame. Default true. */
  embers?: boolean
  /** Splash of hot gas spreading sideways at the far end, for a burn hitting the ground. */
  ground?: boolean
}

const TAU = Math.PI * 2

/** The same colour fully transparent, so a gradient fades out without passing through dark grey. */
function fade(color: string): string {
  if (color.startsWith('#')) {
    const n = parseInt(color.slice(1), 16)
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},0)`
  }
  return color.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgba($1,$2,$3,0)')
}
const frac = (v: number) => v - Math.floor(v)
/** Cheap deterministic noise in -1..1. */
const hash = (n: number) => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453) * 2 - 1

/** Breathing length: a fast tremor over a slower pulse, so the burn never settles into a loop you can see. */
export function flameLength(length: number, time: number, seed = 0): number {
  return length * (0.88 + 0.07 * Math.sin(time * 23 + seed) + 0.05 * Math.sin(time * 47 + seed * 2.3) + 0.03 * Math.sin(time * 9 + seed * 0.7))
}

/** Half-width and sideways lick of the flame at u (0 nozzle, 1 tip). */
function section(u: number, width: number, time: number, seed: number): { half: number; lick: number } {
  const body = Math.pow(1 - u, 0.85) * (1 + 0.28 * Math.sin(u * 7 - time * 26 + seed)) * (0.9 + 0.1 * Math.sin(time * 41 + seed))
  const lick = (Math.sin(u * 5.2 - time * 17 + seed) * 0.13 + Math.sin(u * 11 - time * 31 + seed * 1.7) * 0.05) * width * Math.pow(u, 1.15)
  return { half: width * 0.5 * body, lick }
}

/** Outline of one flame layer as points, nozzle first down the left edge, then back up the right. */
export function flameOutline(o: FlameOptions, widthScale = 1, lengthScale = 1, steps = 14): Array<[number, number]> {
  const seed = o.seed ?? 0
  const len = flameLength(o.length, o.time, seed) * lengthScale
  const left: Array<[number, number]> = []
  const right: Array<[number, number]> = []
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const { half, lick } = section(u, o.width, o.time, seed)
    left.push([lick - half * widthScale, u * len])
    right.push([lick + half * widthScale, u * len])
  }
  return [...left, ...right.reverse()]
}

export function flamePathData(o: FlameOptions, widthScale = 1, lengthScale = 1): string {
  const pts = flameOutline(o, widthScale, lengthScale)
  return `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`
}

/** Draws the flame into `g` with the nozzle at the current origin, pointing along +y. */
export function drawFlame(g: CanvasRenderingContext2D, o: FlameOptions): void {
  const palette = o.palette ?? FLAME_PALETTES.fire
  const seed = o.seed ?? 0
  const len = flameLength(o.length, o.time, seed)
  g.save()
  g.globalCompositeOperation = 'lighter'

  // Halo: the burn lights the air around it. A circle that fades to nothing at its own edge, stretched along the burn.
  const reach = Math.max(o.width * 1.5, len * 0.45)
  const halo = g.createRadialGradient(0, 0, 0, 0, 0, reach)
  halo.addColorStop(0, palette.glow)
  halo.addColorStop(1, fade(palette.glow))
  g.save()
  g.translate(0, len * 0.3)
  g.scale(1, Math.max(1, (len * 0.75) / reach))
  g.fillStyle = halo
  g.globalAlpha = 0.45 + 0.15 * Math.sin(o.time * 19 + seed)
  g.beginPath()
  g.arc(0, 0, reach, 0, TAU)
  g.fill()
  g.restore()
  g.globalAlpha = 1

  // Sheath, body, hot flame, core: each shorter and narrower, each licking at its own phase.
  const layers: Array<[string, number, number, number]> = [
    [palette.outer, 1, 1, 0.78],
    [palette.mid, 0.7, 0.8, 0.9],
    [palette.hot, 0.46, 0.6, 0.95],
    [palette.core, 0.24, 0.4, 1],
  ]
  layers.forEach(([color, w, l, alpha], layer) => {
    const lo = { ...o, time: o.time + layer * 0.013, seed: seed + layer * 0.9 }
    const pts = flameOutline(lo, w, l)
    const grad = g.createLinearGradient(0, 0, 0, len * l)
    grad.addColorStop(0, color)
    grad.addColorStop(0.55, color)
    grad.addColorStop(1, fade(color))
    g.fillStyle = grad
    g.globalAlpha = alpha
    g.beginPath()
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.closePath()
    g.fill()
  })
  g.globalAlpha = 1

  // Shock diamonds: the bright beads that run down a real exhaust, pulsing out of step.
  for (let k = 0; k < 3; k++) {
    const u = 0.14 + k * 0.17
    const { half, lick } = section(u, o.width, o.time, seed)
    const pulse = 0.5 + 0.5 * Math.sin(o.time * 38 - k * 2.1 + seed)
    g.fillStyle = palette.core
    g.globalAlpha = (0.35 + 0.45 * pulse) * (1 - u)
    g.beginPath()
    g.ellipse(lick, u * len * 0.8, Math.max(0.5, half * 0.3), Math.max(0.5, len * 0.035 * (1 + pulse)), 0, 0, TAU)
    g.fill()
  }
  g.globalAlpha = 1

  if (o.ground) {
    // Gas hitting the ground: two flat lobes that breathe outward.
    const spread = o.width * (1.1 + 0.18 * Math.sin(o.time * 15 + seed))
    const lobe = g.createRadialGradient(0, len, 0, 0, len, spread)
    lobe.addColorStop(0, palette.hot)
    lobe.addColorStop(0.5, palette.glow)
    lobe.addColorStop(1, fade(palette.glow))
    g.fillStyle = lobe
    g.globalAlpha = 0.4
    g.beginPath()
    g.ellipse(0, len, spread, spread * 0.28, 0, 0, TAU)
    g.fill()
    g.globalAlpha = 1
  }

  if (o.embers !== false) {
    // Sparks, one cycle each: they leave the flame, drift sideways and fade. Position is a function of time alone.
    const count = 9
    for (let i = 0; i < count; i++) {
      const rate = 1.1 + 0.9 * frac(i * 0.37 + 0.11)
      const phase = frac(o.time * rate + i / count + seed * 0.13)
      const y = len * (0.25 + phase * 0.95)
      const x = hash(i + Math.floor(o.time * rate + i / count + seed * 0.13) * 7.3) * o.width * (0.2 + phase * 0.85)
      g.fillStyle = i % 3 === 0 ? palette.core : palette.hot
      g.globalAlpha = (1 - phase) * 0.9
      const r = Math.max(0.6, o.width * 0.06 * (1 - phase * 0.6))
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
    g.globalAlpha = 1
  }
  g.restore()
}

/**
 * Snaps a canvas to a few flat colours and hard edges so the flame sits in pixel-art scenes. Run on a canvas that is
 * drawn small and shown with `image-rendering: pixelated`.
 */
export function posterize(g: CanvasRenderingContext2D, width: number, height: number, levels = 4): void {
  const img = g.getImageData(0, 0, width, height)
  const d = img.data
  const step = 255 / (levels - 1)
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]
    if (a < 70) { d[i + 3] = 0; continue }
    d[i] = Math.round(d[i] / step) * step
    d[i + 1] = Math.round(d[i + 1] / step) * step
    d[i + 2] = Math.round(d[i + 2] / step) * step
    d[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
}
