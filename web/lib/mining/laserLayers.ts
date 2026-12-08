import { drawFlame, FLAME_PALETTES, posterize } from '@/lib/fx/flame'
import { Assets, Container, Graphics, Sprite, Text, Texture, TilingSprite, Rectangle } from 'pixi.js'
import { LAUNCH_ROCKET_SPRITE, ORBIT_ROCKET_FRAME } from '@/lib/rocket-assets'
import type { LaserPalette } from './laserPalette'
import { PIECE_SIZE, layoutForPalette, type DepositKind, type TerrainPiece } from './landscape'

export interface Obstacle { x: number; halfW: number; height: number; kind: TerrainPiece }

const KIT = '/game/assets/laser'

function lerp(a: number, b: number, t: number): number {
  const mix = (shift: number) => {
    const av = (a >> shift) & 255
    const bv = (b >> shift) & 255
    return Math.round(av + (bv - av) * t)
  }
  return (mix(16) << 16) | (mix(8) << 8) | mix(0)
}

/** Multiply-tint keeps the grey kit's shading. Full replacement would flatten it. */
function shadeTint(color: number, blend: number): number {
  return lerp(0xffffff, color, blend)
}

async function artTex(name: string): Promise<Texture> {
  const texture = await Assets.load<Texture>(`/game/assets/mining/${name}.png`)
  texture.source.scaleMode = 'nearest'
  return texture
}

/** A live flame drawn into a small canvas and shown as a pixel-art sprite; `paint` redraws it for a given time and length. */
function flameCanvas(w: number, h: number, seed: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  const texture = Texture.from(canvas)
  texture.source.scaleMode = 'nearest'
  return {
    texture,
    paint(time: number, length: number, width: number) {
      g.clearRect(0, 0, w, h)
      g.save()
      // Nozzle on the right edge, burn pointing left.
      g.translate(w, h / 2)
      g.rotate(Math.PI / 2)
      drawFlame(g, { length, width, time, seed, palette: FLAME_PALETTES.fire })
      g.restore()
      posterize(g, w, h)
      texture.source.update()
    },
  }
}

async function tex(name: string): Promise<Texture> {
  const texture = await Assets.load<Texture>(`${KIT}/${name}.png`)
  texture.source.scaleMode = 'nearest'
  texture.source.addressMode = 'repeat'
  return texture
}

function tile(texture: Texture, copies: number, px: number, flip = false): TilingSprite {
  const strip = new TilingSprite({
    texture,
    width: copies * texture.width,
    height: texture.height,
  })
  strip.scale.set(flip ? -px : px, px)
  if (flip) strip.x = copies * texture.width * px
  return strip
}

interface Drifter { node: Sprite; x: number; y: number; v: number }

export interface LaserField {
  backdrop: Container
  far: Container
  near: Container
  /** Seeded terrain pieces + surface deposits for this world (SSL-536). Wraps every `midW`. */
  mid: Container
  /** Surface deposits; scrolls with the ground, wraps every `midW`. */
  surface: Container
  midW: number
  /** Collision profile of the mid pieces in mid-local px, one wrap period (`midW`). */
  obstacles: Obstacle[]
  /** Deposits v2 art by kind, used for the buried ore chips. */
  depositArt: Record<DepositKind, Texture>
  ground: Container
  beam: Container
  dig: Container
  spark: Sprite
  ship: Container
  plume: Sprite
  /** Retro thrusters at the nose, lit while the ship reverses. */
  retro: Sprite
  hull: Sprite
  /** -1 reversing, 0 holding, 1 forward: drives the thruster animation. */
  thrust: number
  /** -1 climbing, 0 level, 1 descending: tilts hull and both exhausts together. */
  climb: number
  soilW: number
  ridgeW: number
  pixelScale: number
  depositFrames: Texture[]
  hover: number
  step: (time: number, reduced: boolean, firing: boolean) => void
}

export async function buildLaserField(opts: {
  worldW: number
  worldH: number
  surfaceY: number
  shipX: number
  shipY: number
  palette: LaserPalette
  rocketImageSrc?: string
  /** Target id; varies the terrain arrangement within one palette. */
  landscapeKey?: string
}): Promise<LaserField> {
  const { worldW, worldH, surfaceY, shipX, shipY, palette } = opts
  const px = LASER_PX
  const soilW = 64 * px
  const ridgeW = 128 * px
  const crustH = 8 * px

  const [
    dither0, dither1, dither2, starTex, disc48, disc24, moteTex,
    ridgeTex, crustTex, soilTex, fleckTex, shipTex, beamTex, sparkTex,
    deposit0, deposit1,
  ] = await Promise.all([
    tex('sky-dither-0'), tex('sky-dither-1'), tex('sky-dither-2'),
    tex('star'), tex('disc-48'), tex('disc-24'), tex('mote'),
    // ridge-ice carries snow pines; barren bodies get no plants, so ice reuses the rubble ridge (SSL-536).
    tex(palette.terrain === 'dunes' ? 'ridge-dunes' : 'ridge-rubble'),
    tex('crust'), tex('soil'), tex('soil-flecks'),
    Assets.load<Texture>(opts.rocketImageSrc ?? LAUNCH_ROCKET_SPRITE), tex('beam'), tex('spark-0'),
    tex('deposit-0'), tex('deposit-1'),
  ])
  const dither = [dither0, dither1, dither2]
  const cloudTex = palette.clouds ? await Assets.load<Texture>('/game/assets/base/layers/cloud.png') : null
  if (cloudTex) {
    cloudTex.source.scaleMode = 'nearest'
  }

  const backdrop = new Container()
  const bandH = 4 * px
  const bands = Math.max(1, Math.ceil(surfaceY / bandH))
  for (let r = 0; r < bands; r++) {
    const t = bands <= 1 ? 0 : r / (bands - 1)
    const sky = lerp(palette.skyTop, palette.skyHorizon, t * t)
    const strip = new TilingSprite({
      // Staggered crossfade between dither densities so no band has a hard edge (SSL-538).
      texture: dither[Math.max(0, Math.min(2, Math.floor(t * 3 + (((r * 7) % 5) / 5 - 0.4) * 0.9)))],
      width: Math.ceil(worldW / (16 * px)) * 16,
      height: 4,
    })
    strip.scale.set(px)
    strip.y = r * bandH
    strip.tint = lerp(sky, 0xffffff, 0.28)
    strip.alpha = 0.35
    backdrop.addChild(strip)
  }

  const stars: { node: Sprite; base: number; phase: number }[] = []
  if (palette.starAlpha > 0) {
    for (let i = 0; i < 64; i++) {
      const star = new Sprite(starTex)
      star.anchor.set(0.5)
      star.scale.set(i % 9 === 0 ? px : px / 2)
      star.tint = 0xffffff
      const fromBottom = 0.42 + ((i * 53) % 50) / 100
      star.x = (i * 97) % Math.max(1, worldW)
      star.y = Math.min(surfaceY - 10, worldH * (1 - fromBottom))
      if (star.y < 4) star.y = 8 + (i * 13) % Math.max(8, surfaceY - 16)
      const base = palette.starAlpha * (0.45 + (i % 5) * 0.12)
      star.alpha = base
      backdrop.addChild(star)
      stars.push({ node: star, base, phase: i })
    }
  }

  if (palette.planet) {
    // Whole planet sits in the sky: sized off the sky's short side, banded, soft halo, no hard edges (SSL-536).
    const sky = Math.max(80, surfaceY)
    const radius = Math.min(96, Math.min(worldW, sky) * palette.planet.radius * 0.65)
    const cx = worldW * palette.planet.cx
    const cy = Math.max(radius + 12, Math.min(sky - radius - 24, sky * palette.planet.cy + radius * 0.2))
    const halo = new Graphics()
    for (let k = 3; k >= 1; k--) halo.circle(0, 0, radius + k * 6).fill({ color: palette.planet.bands[1] ?? 0xffffff, alpha: 0.05 })
    halo.x = cx
    halo.y = cy
    backdrop.addChild(halo)
    const body = new Container()
    const bands = palette.planet.bands
    const bandH = (radius * 2) / Math.max(1, bands.length)
    const strips = new Graphics()
    bands.forEach((c, i) => { strips.rect(-radius, -radius + i * bandH, radius * 2, bandH + 1).fill({ color: lerp(c, palette.skyTop, 0.25) }) })
    const mask = new Graphics().circle(0, 0, radius).fill(0xffffff)
    strips.mask = mask
    body.addChild(strips, mask)
    const shade = new Graphics().circle(radius * 0.35, radius * 0.3, radius).fill({ color: palette.skyTop, alpha: 0.28 })
    shade.mask = new Graphics().circle(0, 0, radius).fill(0xffffff)
    body.addChild(shade, shade.mask as Graphics)
    body.alpha = 0.9
    body.x = cx
    body.y = cy
    backdrop.addChild(body)
  }

  if (palette.lightAlpha > 0) {
    const sun = new Sprite(disc24)
    sun.anchor.set(0.5)
    sun.scale.set(px)
    sun.tint = palette.light
    sun.alpha = palette.lightAlpha
    sun.x = worldW * 0.62
    sun.y = Math.max(24, surfaceY * 0.28)
    backdrop.addChild(sun)
  }

  const clouds: Drifter[] = []
  if (cloudTex) {
    for (let i = 0; i < 4; i++) {
      const cloud = new Sprite(cloudTex)
      cloud.anchor.set(0.5)
      cloud.scale.set(px + (i % 2))
      cloud.alpha = 0.7
      cloud.x = (worldW * i) / 4
      cloud.y = surfaceY * (0.22 + i * 0.08)
      backdrop.addChild(cloud)
      clouds.push({ node: cloud, x: cloud.x, y: cloud.y, v: 8 + i * 3 })
    }
  }

  const dust: Drifter[] = []
  for (let i = 0; i < 18; i++) {
    const mote = new Sprite(moteTex)
    mote.anchor.set(0.5)
    mote.scale.set(px)
    mote.tint = palette.dust
    mote.alpha = 0.6
    const x = (i * 113) % Math.max(1, worldW)
    const y = 12 + ((i * 29) % Math.max(1, Math.round(surfaceY * 0.7)))
    mote.x = x
    mote.y = y
    backdrop.addChild(mote)
    dust.push({ node: mote, x, y, v: 10 + (i % 5) * 6 })
  }

  const ridgeCopies = Math.ceil(worldW / ridgeW) + 2
  const far = new Container()
  const farStrip = tile(ridgeTex, ridgeCopies, px)
  farStrip.tint = shadeTint(palette.distant, 0.42)
  far.addChild(farStrip)
  far.y = surfaceY + 8 - 48 * px
  backdrop.addChild(far)

  // Landscape pieces: tinted per world, arranged per target, between the far and near ridges.
  const layout = layoutForPalette(palette, opts.landscapeKey ?? palette.id)
  const pieceTex = Object.fromEntries(await Promise.all(
    (['mountain', 'ridge', 'strata'] as const).map(async k => [k, await artTex(`terrain_${k}`)] as const),
  ))
  const depositTex = Object.fromEntries(await Promise.all(
    (['iron', 'nickel', 'ice', 'cobalt'] as const).map(async k => [k, await artTex(`deposit_${k}`)] as const),
  ))
  const mid = new Container()
  const midW = layout.period * px
  // Short (phone landscape) skies get lower terrain so the ship can clear it under the HUD.
  const ts = worldH < 520 ? 0.6 : 1
  const obstacles: Obstacle[] = layout.pieces.map(p => ({
    kind: p.kind,
    x: p.x * px,
    halfW: (PIECE_SIZE[p.kind][0] / 2) * px * p.scale * ts * 0.9,
    height: (PIECE_SIZE[p.kind][1] * px * p.scale * 0.92 - PIECE_SIZE[p.kind][1] * 0.04 * px - 4) * ts,
  }))
  const pieceTint = shadeTint(layout.tint, layout.shade)
  const midCopies = Math.ceil(worldW / midW) + 1
  for (let c = 0; c < midCopies; c++) {
    for (const p of layout.pieces) {
      const [, h] = PIECE_SIZE[p.kind]
      const node = new Sprite(pieceTex[p.kind])
      node.anchor.set(0.5, 1)
      node.scale.set(px * p.scale * ts * (p.flip ? -1 : 1), px * p.scale * ts)
      node.x = c * midW + p.x * px
      node.y = h * 0.04 * px
      node.tint = pieceTint
      mid.addChild(node)
    }
  }
  mid.y = surfaceY + 4
  backdrop.addChild(mid)

  const near = new Container()
  const nearStrip = tile(ridgeTex, ridgeCopies, px, true)
  nearStrip.tint = shadeTint(palette.nearRidge, 0.5)
  near.addChild(nearStrip)
  near.y = surfaceY + 2 + 8 * px - 48 * px
  backdrop.addChild(near)

  const ground = new Container()
  const cols = Math.ceil(worldW / soilW) + 2
  const rows = Math.ceil(Math.max(40, worldH - surfaceY) / soilW) + 1
  const span = cols * 64
  const lip = new TilingSprite({ texture: crustTex, width: span, height: 8 })
  lip.scale.set(px)
  lip.tint = shadeTint(palette.groundSpeck, 0.32)
  ground.addChild(lip)
  // Uneven crust: a seeded run of 1-6px rises (and a few dips) above the surface line, so the ground is never a ruler edge.
  // 64px wide like the soil tiles, so it repeats on the same period as the scroll wrap.
  if (typeof document !== 'undefined') {
    const bumpCanvas = document.createElement('canvas')
    bumpCanvas.width = 64; bumpCanvas.height = 8
    const g = bumpCanvas.getContext('2d')
    if (g) {
      let seed = 0x9e3779b1
      const rnd = () => { seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0; return ((seed >>> 0) % 1000) / 1000 }
      g.fillStyle = '#ffffff'
      let h = 3
      for (let x = 0; x < 64; x += 1) {
        if (x % 5 === 0) h = Math.max(1, Math.min(8, h + Math.round((rnd() - 0.5) * 7)))
        if (x >= 56) h = Math.round(h + (3 - h) * ((x - 55) / 9))   // ease back to the tile's start height so the seam is invisible
        g.fillRect(x, 8 - h, 1, h)
      }
    }
    const bumpTex = Texture.from(bumpCanvas)
    bumpTex.source.scaleMode = 'nearest'
    bumpTex.source.addressMode = 'repeat'
    const bumps = new TilingSprite({ texture: bumpTex, width: span, height: 8 })
    bumps.scale.set(px)
    bumps.y = -8 * px + 3 * px
    bumps.tint = shadeTint(palette.ground, 0.3)
    ground.addChild(bumps)
  }
  for (let r = 0; r < rows; r++) {
    const soil = new TilingSprite({ texture: soilTex, width: span, height: 64 })
    soil.scale.set(px)
    soil.y = crustH + r * soilW
    soil.tint = shadeTint(r === 0 ? palette.ground : palette.groundDeep, r === 0 ? 0.3 : 0.48)
    ground.addChild(soil)
    const flecks = new TilingSprite({ texture: fleckTex, width: span, height: 64 })
    flecks.scale.set(px)
    flecks.y = soil.y
    ground.addChild(flecks)
  }
  ground.y = surfaceY
  backdrop.addChild(ground)

  // Surface deposits ride the ground layer (same scroll), sit on the surface line partly
  // embedded, at the terrain's native pixel scale (nearest-neighbour), never on the ridges.
  const surface = new Container()
  for (let c = 0; c < midCopies; c++) {
    for (const d of layout.deposits) {
      const tex = depositTex[d.kind]
      tex.source.scaleMode = 'nearest'
      const node = new Sprite(tex)
      node.alpha = 0.3   // scenery: dimmed so only the labelled seams read as targets
      node.anchor.set(0.5, 1)
      node.scale.set(px)
      node.x = c * midW + d.x * px
      node.y = Math.round(tex.height * 0.35) * px
      surface.addChild(node)
    }
  }
  surface.y = surfaceY
  backdrop.addChild(surface)

  const beam = new Container()
  const beamSpan = Math.max(24, surfaceY - (shipY + 8 * px))
  const segH = 8 * px
  for (let k = 0; k < Math.ceil(beamSpan / segH); k++) {
    const seg = new Sprite(beamTex)
    seg.anchor.set(0.5, 0)
    seg.scale.set(px)
    seg.y = k * segH
    seg.tint = palette.beam
    beam.addChild(seg)
  }
  beam.x = shipX
  beam.y = shipY + 8 * px

  const dig = new Container()
  for (let k = 0; k < 4; k++) {
    const seg = new Sprite(beamTex)
    seg.anchor.set(0.5, 0)
    seg.scale.set(px)
    seg.y = k * segH
    seg.tint = palette.beam
    dig.addChild(seg)
  }
  const digMotes: { node: Sprite; base: number }[] = []
  for (let i = 0; i < 6; i++) {
    const mote = new Sprite(moteTex)
    mote.anchor.set(0.5)
    mote.scale.set(px * 2)
    mote.tint = palette.beamCore
    mote.x = (i - 2.5) * 4
    mote.y = 6 + i * 8
    dig.addChild(mote)
    digMotes.push({ node: mote, base: mote.y })
  }
  dig.x = shipX
  dig.y = surfaceY
  dig.alpha = 0

  const spark = new Sprite(sparkTex)
  spark.anchor.set(0.5)
  spark.scale.set(px)
  spark.x = shipX
  spark.y = surfaceY

  const ship = new Container()
  const plumeArt = flameCanvas(48, 24, 0)
  const plume = new Sprite(plumeArt.texture)
  plume.anchor.set(1, 0.5)
  plume.scale.set(px)
  plume.x = -30
  ship.addChild(plume)
  const orbitalTexture = (!opts.rocketImageSrc || opts.rocketImageSrc === LAUNCH_ROCKET_SPRITE)
    ? new Texture({ source: shipTex.source, frame: new Rectangle(ORBIT_ROCKET_FRAME.x, ORBIT_ROCKET_FRAME.y, ORBIT_ROCKET_FRAME.width, ORBIT_ROCKET_FRAME.height) })
    : shipTex
  const hull = new Sprite(orbitalTexture)
  hull.anchor.set(0.5)
  shipTex.source.scaleMode = 'linear'
  const isLaunchSprite = !opts.rocketImageSrc || opts.rocketImageSrc === LAUNCH_ROCKET_SPRITE
  hull.scale.set(64 / (isLaunchSprite ? orbitalTexture.height : orbitalTexture.width))
  hull.rotation = isLaunchSprite ? Math.PI / 2 : Math.PI
  ship.addChild(hull)
  // Retro burn: the same flame, flipped to fire forward from the nose, under the hull.
  const retroArt = flameCanvas(48, 24, 3.7)
  const retro = new Sprite(retroArt.texture)
  retro.anchor.set(1, 0.5)
  retro.scale.set(-px * 0.7, px * 0.7)
  retro.x = 30
  retro.y = 0
  retro.alpha = 0
  ship.addChildAt(retro, 0)
  ship.x = shipX
  ship.y = shipY

  let mainLen = 1
  const field: LaserField = {
    backdrop, far, near, mid, surface, midW, obstacles, depositArt: depositTex as Record<DepositKind, Texture>, ground, beam, dig, spark, ship, plume, retro, hull, thrust: 0, climb: 0,
    soilW, ridgeW, pixelScale: px, depositFrames: [deposit0, deposit1], hover: 0,
    step(time, reduced, firing) {
      const tw = reduced ? 0 : 1
      for (const star of stars) {
        const flick = 0.55 + 0.45 * Math.abs(Math.sin(time * 2.4 + star.phase))
        star.node.alpha = star.base * (1 - tw + tw * flick)
      }
      if (!reduced) {
        for (const cloud of clouds) {
          cloud.x += cloud.v * 0.016
          if (cloud.x > worldW + 80) cloud.x = -80
          cloud.node.x = cloud.x
        }
        for (const mote of dust) {
          mote.x -= mote.v * 0.016
          if (mote.x < -8) mote.x = worldW + 8
          mote.node.x = mote.x
          mote.node.y = mote.y + Math.sin(time + mote.v) * 3
        }
      }
      const pulse = reduced ? 1 : 0.82 + Math.sin(time * 9) * 0.18
      beam.alpha = firing ? 1 : 0.72 + pulse * 0.28
      beam.scale.x = firing ? 1.45 : 1
      dig.alpha = firing ? 1 : 0
      if (firing && !reduced) {
        for (const mote of digMotes) {
          mote.node.alpha = 0.45 + 0.55 * Math.abs(Math.sin(time * 6 + mote.base))
          mote.node.y = (mote.base + time * 40) % 48
        }
      }
      spark.scale.set(px * (firing ? 1.5 : 0.85 + pulse * 0.2))
      spark.alpha = firing ? 1 : 0.7 + pulse * 0.3
      // Thrust animation (Liam, 01.11): forward stretches the main flame; reversing cuts it to a
      // flicker, lights the retro jets at the nose and lifts the nose as the ship brakes backwards.
      const thrust = field.thrust
      const ease = reduced ? 1 : 0.18
      const targetLen = thrust > 0 ? 1.45 : thrust < 0 ? 0.35 : 1
      mainLen += (targetLen - mainLen) * ease
      plume.alpha = thrust < 0 ? 0.55 : 0.95
      retro.alpha += ((thrust < 0 ? 0.9 : 0) - retro.alpha) * ease
      retro.scale.x = -px * 0.7
      // Rotate their shared parent: flames stay attached to the engine as the nose pitches.
      const pitch = field.climb * 0.55 + (thrust < 0 ? -0.07 : thrust > 0 ? 0.02 : 0)
      ship.rotation += (pitch - ship.rotation) * ease
      // The flame is redrawn every frame so it licks and sparks; a still frame under reduced motion.
      plumeArt.paint(reduced ? 0.6 : time, 30 * mainLen, 13)
      if (retro.alpha > 0.02) retroArt.paint(reduced ? 0.6 : time, 30 * (thrust < 0 ? 0.9 : 0.5), 11)
      field.hover = reduced ? 0 : Math.sin(time * 2.2) * 2
    },
  }
  return field
}

/** Which deposits-v2 art a mineral uses. */
export function depositKindFor(mineral: string): DepositKind {
  const m = mineral.toLowerCase()
  if (/ice|water|ammonia|methane|nitrogen|volatile/.test(m)) return 'ice'
  if (/cobalt|titan|sapph|lithium/.test(m)) return 'cobalt'
  if (/iron|carbon|copper|hematite|regolith|basalt/.test(m)) return 'iron'
  return 'nickel'
}

/** Small roomy label pill (cream on navy outline, 14px). Shared by surface and buried deposits. */
export function depositTag(text: string, x: number, y: number): Container {
  const tag = new Container()
  const label = new Text({ text, style: { fontFamily: 'Oxanium, system-ui, sans-serif', fontSize: 14, fontWeight: '700', fill: 0xeef2f6 } })
  label.anchor.set(0.5)
  const w = label.width + 14
  const h = label.height + 6
  const pill = new Graphics().roundRect(-w / 2, -h / 2, w, h, h / 2).fill({ color: 0x05080f, alpha: 0.82 }).stroke({ color: 0xffffff, width: 1.5, alpha: 0.9 })
  tag.addChild(pill, label)
  tag.x = Math.round(x)
  tag.y = Math.round(y)
  return tag
}

/** Native laser kit is authored at 1px and drawn at 2. */
const LASER_PX = 2
