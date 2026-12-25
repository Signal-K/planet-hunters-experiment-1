'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'
import type { BaseFacility, BaseFacilityLayout } from '@takeon/base-scene'
import type { EarthBiomeId, WorldTimeGrade } from '@/lib/scene/base-world'
import { launchArtFor } from '@/lib/launchpad/vehicle'
import { ROCKET_ASSETS, LAUNCH_ROCKET_SPRITE } from '@/lib/rocket-assets'
import { ASSET_ROOT, skyGrade, structureSprite } from '@/lib/scene/base-site'
import styles from './HubTerrainScene.module.css'

interface HubTerrainSceneProps {
  facilities: BaseFacility[]
  layout: BaseFacilityLayout[]
  biome: EarthBiomeId
  time: WorldTimeGrade
  rocketOnPad?: boolean
  padRocketId?: string
  debugCoordinates?: boolean
}

interface SpriteDef { src: string; w: number; h: number }

const GROUND_LINE = 0.54
const GROUND_TEXTURE = 'hub/ground_texture.png'
const CLOUDS = ['base/v7/sky/cloud-0.png', 'base/v7/sky/cloud-1.png', 'base/v7/sky/cloud-2.png']
const ROCKETS = [LAUNCH_ROCKET_SPRITE, ROCKET_ASSETS.prospector.exterior, ROCKET_ASSETS.surveyor.exterior]
const BALLOON = 'base/v7/world/balloon.png'

/** Where the staged rocket stands on the launchpad, as fractions of the facility box. */
export const HUB_ROCKET_BOX = { left: 0.35, top: 0.06, width: 0.30, height: 0.91 } as const

const BIOME_SPRITES: Record<EarthBiomeId, { far: string[]; mid: string[]; detail: string[] }> = {
  mountains: {
    far: ['base/v7/world/escarpment-a-far.png', 'base/v7/world/escarpment-b-far.png', 'base/v7/world/escarpment-c-far.png', 'base/v7/world/escarpment-butte-far.png'],
    mid: ['base/v7/world/escarpment-a-mid.png', 'base/v7/world/escarpment-b-mid.png', 'base/v7/world/escarpment-c-mid.png', 'base/v7/world/escarpment-butte-mid.png'],
    detail: ['base/v7/world/tussock-0.png', 'base/v7/world/tussock-1.png', 'base/v7/world/tussock-2.png'],
  },
  desert: {
    far: ['base/v7/world/butte-a-far.png', 'base/v7/world/butte-butte-far.png', 'base/v7/world/dune-ridge-far.png'],
    mid: ['base/v7/world/butte-b-mid.png', 'base/v7/world/butte-butte-mid.png', 'base/v7/world/dune-ridge-mid.png'],
    detail: ['base/v7/world/saxaul.png', 'base/v7/world/dune-grass.png', 'base/v7/world/sand-drift-0.png', 'base/v7/world/sand-drift-1.png'],
  },
  tundra: {
    far: ['base/v7/world/snow-ridge-far.png'],
    mid: ['base/v7/world/snow-ridge-mid.png'],
    detail: ['base/v7/world/ice.png', 'base/v7/world/snow-drift-0.png', 'base/v7/world/snow-drift-1.png'],
  },
  coast: {
    far: ['base/v7/world/headland-far.png', 'base/v7/world/coast-dune-ridge-far.png'],
    mid: ['base/v7/world/coast-dune-ridge-mid.png'],
    detail: ['base/v7/world/dune-grass.png', 'base/v7/world/sand-drift-0.png', 'base/v7/world/sand-drift-1.png'],
  },
}

const images = new Map<string, HTMLImageElement>()
const preloaded = new Map<string, Promise<void>>()

function image(src: string): HTMLImageElement | null {
  let img = images.get(src)
  if (!img) {
    img = new Image()
    img.decoding = 'async'
    img.src = src.startsWith('/') ? src : `${ASSET_ROOT}${src}`
    images.set(src, img)
  }
  return img.complete && img.naturalWidth > 0 ? img : null
}

function preload(srcs: string[]): Promise<void> {
  const key = srcs.slice().sort().join('|')
  const existing = preloaded.get(key)
  if (existing) return existing
  const loads = srcs.map(src => {
    const img = images.get(src) ?? Object.assign(new Image(), { src: src.startsWith('/') ? src : `${ASSET_ROOT}${src}` })
    images.set(src, img)
    return img.decode ? img.decode().catch(() => undefined) : Promise.resolve()
  })
  const promise = Promise.race([Promise.all(loads).then(() => undefined), new Promise<void>(resolve => setTimeout(resolve, 5000))])
  preloaded.set(key, promise)
  return promise
}

function sceneSources(biome: EarthBiomeId, facilities: BaseFacility[]): string[] {
  const set = new Set<string>([
    GROUND_TEXTURE, ...ROCKETS, BALLOON, ...CLOUDS,
    ...BIOME_SPRITES[biome].far, ...BIOME_SPRITES[biome].mid, ...BIOME_SPRITES[biome].detail,
  ])
  for (const facility of facilities) {
    const sprite = structureSprite(facility.id, facility.level ?? 1)
    if (sprite?.src) set.add(sprite.src)
  }
  set.add('base/v7/structures/launchpad.png')
  set.add('base/v7/structures/hangar.png')
  set.add('base/v7/structures/control-station.png')
  set.add('base/surface_silo_flat.png')
  return [...set]
}

function drawSprite(ctx: CanvasRenderingContext2D, src: string, cx: number, baseY: number, width: number, flip = false, alpha = 1) {
  const img = image(src)
  if (!img) return
  const height = width * (img.naturalHeight / Math.max(1, img.naturalWidth))
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.translate(cx, baseY)
  if (flip) ctx.scale(-1, 1)
  ctx.drawImage(img, -width / 2, -height, width, height)
  ctx.restore()
}

function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, grade: ReturnType<typeof skyGrade>, t: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, groundY)
  sky.addColorStop(0, grade.top)
  sky.addColorStop(0.55, grade.mid)
  sky.addColorStop(1, grade.horizon)
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, groundY + 2)

  if (grade.stars > 0) {
    let s = 17
    for (let i = 0; i < 170; i++) {
      s = (s * 16807) % 2147483647
      const x = (s % 10000) / 10000 * w
      s = (s * 16807) % 2147483647
      const y = (s % 10000) / 10000 * groundY * 0.82
      const twinkle = 0.55 + 0.45 * Math.sin(t * (0.8 + (i % 5) * 0.3) + i)
      const bright = i % 13 === 0
      ctx.globalAlpha = grade.stars * twinkle * (bright ? 0.95 : 0.55) * (1 - y / groundY * 0.65)
      ctx.fillStyle = i % 4 === 0 ? '#cfe0ff' : i % 7 === 0 ? '#fff1d6' : '#f4f8fb'
      const size = bright ? 2.4 : 1.2
      ctx.fillRect(x, y, size, size)
      if (bright) {
        ctx.globalAlpha *= 0.35
        ctx.fillRect(x - 4, y + size / 2 - 0.4, size + 8, 0.8)
        ctx.fillRect(x + size / 2 - 0.4, y - 4, 0.8, size + 8)
      }
    }
    ctx.globalAlpha = 1
  }

  const lum = grade.luminary
  const lx = lum.x * w
  const ly = lum.y * groundY
  const isSun = lum.kind === 'sun'
  const r = Math.max(18, Math.min(w, h) * (isSun ? 0.022 : 0.018))
  const glow = ctx.createRadialGradient(lx, ly, r * 0.5, lx, ly, r * 7)
  glow.addColorStop(0, isSun ? 'rgba(255,238,190,.55)' : 'rgba(190,214,255,.32)')
  glow.addColorStop(0.4, isSun ? 'rgba(255,210,140,.16)' : 'rgba(170,200,255,.1)')
  glow.addColorStop(1, 'rgba(255,210,140,0)')
  ctx.fillStyle = glow
  ctx.beginPath(); ctx.arc(lx, ly, r * 7, 0, Math.PI * 2); ctx.fill()
  if (isSun) {
    ctx.save(); ctx.translate(lx, ly); ctx.rotate(t * 0.025)
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6)
      const len = r * (i % 2 ? 2.8 : 4.2)
      const ray = ctx.createLinearGradient(r, 0, len, 0)
      ray.addColorStop(0, 'rgba(255,224,160,.34)'); ray.addColorStop(1, 'rgba(255,224,160,0)')
      ctx.fillStyle = ray
      ctx.beginPath(); ctx.moveTo(r * 0.9, -r * 0.12); ctx.lineTo(len, 0); ctx.lineTo(r * 0.9, r * 0.12); ctx.fill()
    }
    ctx.restore()
  }
  const disc = ctx.createRadialGradient(lx - r * 0.25, ly - r * 0.25, r * 0.1, lx, ly, r)
  disc.addColorStop(0, '#ffffff')
  disc.addColorStop(0.6, isSun ? '#fff2c8' : '#eef1f8')
  disc.addColorStop(1, isSun ? '#f6c878' : '#b9c4d8')
  ctx.fillStyle = disc
  ctx.beginPath(); ctx.arc(lx, ly, r, 0, Math.PI * 2); ctx.fill()
  if (!isSun) {
    ctx.save(); ctx.beginPath(); ctx.arc(lx, ly, r, 0, Math.PI * 2); ctx.clip()
    ctx.fillStyle = 'rgba(126,136,160,.3)'
    for (const [mx, my, mr] of [[-0.3, -0.25, 0.32], [0.25, -0.1, 0.24], [-0.05, 0.38, 0.2], [0.4, 0.35, 0.13]] as const) {
      ctx.beginPath(); ctx.arc(lx + mx * r, ly + my * r, mr * r, 0, Math.PI * 2); ctx.fill()
    }
    ctx.fillStyle = 'rgba(14,21,40,.82)'
    ctx.beginPath(); ctx.arc(lx + r * 0.5, ly - r * 0.2, r * 0.95, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
  }
  // horizon glow
  const horizon = ctx.createRadialGradient(lx, groundY, 0, lx, groundY, w * 0.6)
  horizon.addColorStop(0, isSun ? 'rgba(255,214,150,.28)' : 'rgba(160,185,230,.14)')
  horizon.addColorStop(1, 'rgba(255,214,150,0)')
  ctx.fillStyle = horizon
  ctx.fillRect(0, groundY - w * 0.6, w, w * 0.6)
}

function drawClouds(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, grade: ReturnType<typeof skyGrade>, t: number) {
  const count = 5
  for (let i = 0; i < count; i++) {
    const src = CLOUDS[i % CLOUDS.length]
    const img = image(src)
    const speed = 5 + (i % 3) * 2.5
    const x = ((i * 0.27 + 0.08) * w + t * speed) % (w + 360) - 180
    const y = groundY * (0.12 + (i % 4) * 0.12)
    const width = Math.min(w * 0.34, 420) * (0.75 + (i % 3) * 0.16)
    ctx.save()
    ctx.globalAlpha = grade.clouds * (0.55 + (i % 2) * 0.18)
    if (img) {
      const height = width * (img.naturalHeight / Math.max(1, img.naturalWidth))
      ctx.drawImage(img, x - width / 2, y - height / 2, width, height)
    } else {
      ctx.fillStyle = 'rgba(245,248,252,.35)'
      ctx.beginPath(); ctx.ellipse(x, y, width * 0.42, width * 0.1, 0, 0, Math.PI * 2); ctx.fill()
    }
    ctx.restore()
  }
}

function drawTerrain(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, biome: EarthBiomeId, grade: ReturnType<typeof skyGrade>, t: number) {
  // Layered far terrain: a soft ridge silhouette from the biome palette,
  // then the authored v7 ridge sprites in front of it.
  const ridgeH = Math.max(56, h * 0.16)
  const far = ctx.createLinearGradient(0, groundY - ridgeH, 0, groundY + 4)
  far.addColorStop(0, grade.mid)
  far.addColorStop(0.62, biome === 'desert' ? '#c9b48e' : biome === 'tundra' ? '#b9cbd6' : biome === 'coast' ? '#8faeb4' : '#8aa697')
  far.addColorStop(1, biome === 'desert' ? '#ad9068' : biome === 'tundra' ? '#9db0bc' : biome === 'coast' ? '#6e8d8e' : '#63816f')
  ctx.fillStyle = far
  ctx.beginPath()
  ctx.moveTo(0, groundY + 4)
  for (let x = 0; x <= w; x += 12) {
    const u = x / Math.max(1, w)
    const y = groundY - ridgeH * (0.34 + 0.2 * Math.sin(u * 7.2 + 0.8) + 0.12 * Math.sin(u * 17.5 + 2.4) + 0.06 * Math.sin(u * 39 + 0.3))
    ctx.lineTo(x, y)
  }
  ctx.lineTo(w, groundY + 4)
  ctx.closePath()
  ctx.fill()

  // Haze band where the far ridge meets the horizon.
  const farHaze = ctx.createLinearGradient(0, groundY - ridgeH * 0.9, 0, groundY)
  farHaze.addColorStop(0, 'rgba(255,255,255,0)')
  farHaze.addColorStop(1, grade.horizon)
  ctx.save(); ctx.globalAlpha = 0.38; ctx.fillStyle = farHaze; ctx.fillRect(0, groundY - ridgeH * 0.9, w, ridgeH * 0.9); ctx.restore()

  // Water shimmer at the horizon for wet biomes.
  if (biome === 'coast' || biome === 'mountains') {
    const waterTop = groundY - h * 0.075
    const water = ctx.createLinearGradient(0, waterTop, 0, groundY + 2)
    water.addColorStop(0, biome === 'coast' ? 'rgba(126,168,190,.55)' : 'rgba(150,178,192,.36)')
    water.addColorStop(1, biome === 'coast' ? 'rgba(86,132,158,.5)' : 'rgba(112,146,164,.28)')
    ctx.fillStyle = water
    ctx.fillRect(0, waterTop, w, groundY - waterTop + 2)
    for (let r = 0; r < 4; r++) {
      const y = waterTop + (groundY - waterTop) * (0.2 + r * 0.2)
      const gap = 26 + r * 8
      const offset = ((t * (5 + r * 2)) % gap + gap) % gap
      ctx.fillStyle = `rgba(240,248,252,${0.14 + 0.06 * Math.sin(t + r)})`
      for (let x = -gap + offset; x < w; x += gap) ctx.fillRect(x, y, gap * 0.42, 1.2)
    }
  }

  // Layered ridges from the v7 world kit.
  const sprites = BIOME_SPRITES[biome]
  const farCount = Math.max(3, Math.ceil(w / 360))
  for (let i = 0; i < farCount; i++) {
    const src = sprites.far[i % sprites.far.length]
    const width = Math.max(w * 0.34, 320) * (0.9 + (i % 3) * 0.12)
    const drift = Math.sin(t * 0.012 + i * 1.7) * 4
    drawSprite(ctx, src, (i + 0.25) / farCount * w + drift, groundY + 4, width, i % 2 === 1, 0.82)
  }
  // Haze wash over the far ridge line.
  const haze = ctx.createLinearGradient(0, groundY - h * 0.16, 0, groundY + h * 0.04)
  haze.addColorStop(0, 'rgba(255,255,255,0)')
  haze.addColorStop(0.55, grade.horizon)
  haze.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.save(); ctx.globalAlpha = 0.22; ctx.fillStyle = haze; ctx.fillRect(0, groundY - h * 0.16, w, h * 0.2); ctx.restore()

  const midCount = Math.max(2, Math.ceil(w / 520))
  for (let i = 0; i < midCount; i++) {
    const src = sprites.mid[i % sprites.mid.length]
    const width = Math.max(w * 0.3, 300) * (0.95 + (i % 2) * 0.16)
    drawSprite(ctx, src, (i + 0.55) / midCount * w, groundY + h * 0.035, width, i % 2 === 0, 0.95)
  }

  // Ground plane with the new steppe texture.
  const ground = ctx.createLinearGradient(0, groundY, 0, h)
  ground.addColorStop(0, biome === 'desert' ? '#b89a70' : biome === 'tundra' ? '#b9c8d0' : biome === 'coast' ? '#8b9f8e' : '#6f8a6e')
  ground.addColorStop(1, biome === 'desert' ? '#7d6447' : biome === 'tundra' ? '#7f929e' : biome === 'coast' ? '#4f6a62' : '#3c5548')
  ctx.fillStyle = ground
  ctx.fillRect(0, groundY, w, h - groundY)

  const groundImg = image(GROUND_TEXTURE)
  if (groundImg) {
    ctx.save()
    ctx.beginPath(); ctx.rect(0, groundY, w, h - groundY); ctx.clip()
    const tileW = Math.max(360, w * 0.44)
    const tileH = tileW * 0.5
    ctx.globalAlpha = biome === 'desert' ? 0.42 : biome === 'tundra' ? 0.36 : 0.62
    for (let y = groundY - tileH * 0.1; y < h; y += tileH) {
      for (let x = -tileW * 0.5; x < w + tileW; x += tileW) {
        ctx.drawImage(groundImg, x, y, tileW, tileH)
      }
    }
    ctx.restore()
  }
  // Ground tint and horizon haze.
  const tint = ctx.createLinearGradient(0, groundY, 0, h)
  tint.addColorStop(0, biome === 'desert' ? 'rgba(196,166,118,.42)' : biome === 'tundra' ? 'rgba(190,208,218,.42)' : biome === 'coast' ? 'rgba(116,148,134,.3)' : 'rgba(104,134,102,.24)')
  tint.addColorStop(0.35, 'rgba(255,255,255,0)')
  tint.addColorStop(1, 'rgba(8,18,20,.38)')
  ctx.fillStyle = tint
  ctx.fillRect(0, groundY, w, h - groundY)
  const horizonHaze = ctx.createLinearGradient(0, groundY - 2, 0, groundY + h * 0.09)
  horizonHaze.addColorStop(0, grade.horizon)
  horizonHaze.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.save(); ctx.globalAlpha = 0.34; ctx.fillStyle = horizonHaze; ctx.fillRect(0, groundY - 2, w, h * 0.09); ctx.restore()

}

function drawRoad(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, layout: BaseFacilityLayout[], t: number) {
  const pad = layout.find(item => item.id === 'launchpad')
  const targetX = pad ? pad.x + pad.width * 0.5 : w * 0.62
  const targetY = pad ? pad.y + pad.height * 0.9 : groundY + h * 0.12
  const startX = w * 0.18
  const startY = h + 10
  const c1x = w * 0.34, c1y = groundY + (h - groundY) * 0.42
  const c2x = targetX - w * 0.16, c2y = targetY + (h - targetY) * 0.34
  ctx.save()
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgba(38,44,48,.5)'
  ctx.lineWidth = Math.max(26, w * 0.032)
  ctx.beginPath(); ctx.moveTo(startX, startY); ctx.bezierCurveTo(c1x, c1y, c2x, c2y, targetX, targetY); ctx.stroke()
  ctx.strokeStyle = 'rgba(92,98,100,.88)'
  ctx.lineWidth = Math.max(20, w * 0.025)
  ctx.beginPath(); ctx.moveTo(startX, startY); ctx.bezierCurveTo(c1x, c1y, c2x, c2y, targetX, targetY); ctx.stroke()
  ctx.strokeStyle = 'rgba(236,224,186,.6)'
  ctx.lineWidth = 2
  ctx.setLineDash([14, 16])
  ctx.lineDashOffset = -t * 8
  ctx.beginPath(); ctx.moveTo(startX, startY); ctx.bezierCurveTo(c1x, c1y, c2x, c2y, targetX, targetY); ctx.stroke()
  ctx.setLineDash([])
  ctx.restore()
}

function drawGroundDetails(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, biome: EarthBiomeId, t: number, foreground = false) {
  const sprites = BIOME_SPRITES[biome].detail
  const count = foreground ? 16 : 22
  for (let i = 0; i < count; i++) {
    const seed = (i + 1) * 97.13 + (foreground ? 31 : 0)
    const rx = Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1
    const ry = Math.abs(Math.sin(seed * 78.233) * 12543.123) % 1
    const x = rx * w
    const y = foreground ? groundY + (h - groundY) * (0.72 + ry * 0.34) : groundY + (h - groundY) * (0.08 + ry * 0.58)
    const scale = (foreground ? 0.34 : 0.16) + ry * (foreground ? 0.26 : 0.2)
    const src = sprites[i % sprites.length]
    const img = image(src)
    if (!img) continue
    const width = Math.max(28, w * 0.055 * scale * 2.4)
    const height = width * (img.naturalHeight / Math.max(1, img.naturalWidth))
    const sway = Math.sin(t * 1.1 + i * 1.7) * (biome === 'desert' || biome === 'tundra' ? 0.008 : 0.028)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(sway)
    ctx.globalAlpha = foreground ? 0.95 : 0.82
    ctx.drawImage(img, -width / 2, -height, width, height)
    ctx.restore()
  }
}

function drawStructures(ctx: CanvasRenderingContext2D, w: number, h: number, layout: BaseFacilityLayout[], facilities: BaseFacility[], rocketOnPad: boolean, padRocketId: string | undefined, time: WorldTimeGrade, t: number) {
  const ordered = [...layout].sort((a, b) => a.y - b.y)
  const night = time === 'night' || time === 'dusk' || time === 'dawn'
  for (const item of ordered) {
    const facility = facilities.find(f => f.id === item.id)
    const kind = item.id === 'surface-silo' ? 'surface-silo' : item.id
    const sprite = kind === 'surface-silo' ? { src: 'base/surface_silo_flat.png' } : structureSprite(kind, facility?.level ?? 1)
    const src = sprite?.src ?? (item.type === 'launchpad' ? 'base/v7/structures/launchpad.png' : item.type === 'workshop' ? 'base/v7/structures/hangar.png' : item.type === 'control' ? 'base/v7/structures/control-station.png' : 'base/surface_silo_flat.png')
    const img = image(src)
    // contact shadow
    ctx.save()
    ctx.fillStyle = 'rgba(10,20,18,.34)'
    ctx.beginPath(); ctx.ellipse(item.x + item.width * 0.5, item.y + item.height * 0.96, item.width * 0.46, Math.max(6, item.height * 0.08), 0, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
    if (img) {
      ctx.drawImage(img, item.x, item.y, item.width, item.height)
    } else {
      ctx.fillStyle = 'rgba(52,68,74,.85)'
      ctx.fillRect(item.x + item.width * 0.15, item.y + item.height * 0.2, item.width * 0.7, item.height * 0.78)
    }
    if (night) {
      // warm window lights
      const lights = item.type === 'workshop' ? 3 : item.type === 'control' ? 4 : item.type === 'launchpad' ? 2 : 1
      for (let i = 0; i < lights; i++) {
        const lx = item.x + item.width * (0.26 + i * 0.16)
        const ly = item.y + item.height * (0.58 + (i % 2) * 0.08)
        const pulse = 0.65 + 0.35 * Math.sin(t * 1.4 + i * 2.1 + item.index)
        ctx.fillStyle = `rgba(255,214,128,${0.55 * pulse})`
        ctx.fillRect(lx, ly, Math.max(2, item.width * 0.035), Math.max(2, item.height * 0.035))
      }
    }
    if (item.id === 'launchpad' && rocketOnPad) {
      const art = launchArtFor(padRocketId)
      const rocket = image(art.src)
      if (rocket) {
        const rh = item.height * HUB_ROCKET_BOX.height
        const rw = rh * (art.rotated ? 1 / art.aspect : art.aspect)
        const anchorX = item.x + item.width * (HUB_ROCKET_BOX.left + HUB_ROCKET_BOX.width / 2)
        const anchorY = item.y + item.height * (HUB_ROCKET_BOX.top + HUB_ROCKET_BOX.height)
        const rx = anchorX - art.nozzle.x * rw
        const ry = anchorY - art.nozzle.y * rh
        ctx.save()
        ctx.shadowColor = 'rgba(255,190,90,.28)'; ctx.shadowBlur = 18
        if (art.rotated) {
          ctx.translate(rx + rw / 2, ry + rh / 2); ctx.rotate(Math.PI / 2)
          ctx.drawImage(rocket, -rh / 2, -rw / 2, rh, rw)
        } else ctx.drawImage(rocket, rx, ry, rw, rh)
        ctx.restore()
      }
    }
  }
}

function drawAmbient(ctx: CanvasRenderingContext2D, w: number, h: number, groundY: number, time: WorldTimeGrade, t: number) {
  // A balloon drifting over the base.
  const balloon = image(BALLOON)
  if (balloon) {
    const x = ((t * 6 + w * 0.2) % (w + 180)) - 90
    const y = groundY * 0.34 + Math.sin(t * 0.5) * 8
    const width = Math.max(26, w * 0.028)
    const height = width * (balloon.naturalHeight / Math.max(1, balloon.naturalWidth))
    ctx.save(); ctx.globalAlpha = 0.82; ctx.drawImage(balloon, x, y, width, height); ctx.restore()
  }
  // Birds at daytime.
  if (time === 'morning' || time === 'midday' || time === 'afternoon') {
    ctx.save()
    ctx.strokeStyle = 'rgba(30,46,54,.55)'
    ctx.lineWidth = 1.4
    ctx.lineCap = 'round'
    for (let i = 0; i < 5; i++) {
      const x = ((t * (14 + i * 3) + i * 190) % (w + 120)) - 60
      const y = groundY * (0.2 + i * 0.045) + Math.sin(t * 1.2 + i) * 6
      const flap = Math.sin(t * 5 + i * 1.4) * 4
      ctx.beginPath(); ctx.moveTo(x - 7, y - flap); ctx.quadraticCurveTo(x - 2, y - 2, x, y); ctx.quadraticCurveTo(x + 2, y - 2, x + 7, y - flap); ctx.stroke()
    }
    ctx.restore()
  }
  // Fireflies at dusk/night.
  if (time === 'dusk' || time === 'night') {
    for (let i = 0; i < 18; i++) {
      const seed = i * 53.7
      const x = (Math.sin(seed) * 0.5 + 0.5) * w + Math.sin(t * 0.6 + i) * 18
      const y = groundY + (h - groundY) * (0.2 + (Math.cos(seed * 1.7) * 0.5 + 0.5) * 0.7) + Math.cos(t * 0.8 + i * 1.3) * 10
      const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.9))
      ctx.fillStyle = `rgba(255,226,140,${a})`
      ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill()
    }
  }
}

function drawScene(ctx: CanvasRenderingContext2D, w: number, h: number, layout: BaseFacilityLayout[], facilities: BaseFacility[], biome: EarthBiomeId, time: WorldTimeGrade, rocketOnPad: boolean, padRocketId: string | undefined, t: number, debug: boolean) {
  const grade = skyGrade(time)
  const groundY = h * (1 - GROUND_LINE)
  drawSky(ctx, w, h, groundY, grade, t)
  drawClouds(ctx, w, h, groundY, grade, t)
  drawTerrain(ctx, w, h, groundY, biome, grade, t)
  drawRoad(ctx, w, h, groundY, layout, t)
  drawGroundDetails(ctx, w, h, groundY, biome, t, false)
  drawStructures(ctx, w, h, layout, facilities, rocketOnPad, padRocketId, time, t)
  drawGroundDetails(ctx, w, h, groundY, biome, t, true)
  drawAmbient(ctx, w, h, groundY, time, t)
  // Soft vignette to keep HUD text readable.
  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.35, w * 0.5, h * 0.45, Math.max(w, h) * 0.72)
  vignette.addColorStop(0, 'rgba(4,12,16,0)')
  vignette.addColorStop(1, 'rgba(4,12,16,.34)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, w, h)
  if (debug) {
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1
    for (let x = 0; x < w; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke() }
    for (let y = 0; y < h; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke() }
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = '12px monospace'
    for (const item of layout) ctx.fillText(`${item.id} X${Math.round(item.worldX)} Z${Math.round(item.worldZ)}`, item.x, item.y - 8)
    ctx.restore()
  }
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/** Rebuilt Earth Base scene: animated sky, layered v7 terrain, new ground texture, structures and rocket on one canvas. */
export function HubTerrainScene({ facilities, layout, biome, time, rocketOnPad = false, padRocketId, debugCoordinates = false }: HubTerrainSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const propsRef = useRef({ facilities, layout, biome, time, rocketOnPad, padRocketId, debugCoordinates })
  propsRef.current = { facilities, layout, biome, time, rocketOnPad, padRocketId, debugCoordinates }
  const drawNowRef = useRef<((now: number) => void) | null>(null)
  const reduceMotionRef = useRef(false)

  // One continuous clock for the scene: prop updates (fit changes, selection)
  // redraw on the next frame without restarting the sky, clouds or drift.
  useIsomorphicLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduceMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    reduceMotionRef.current = reduceMotion
    let cancelled = false
    let raf = 0
    const start = performance.now()
    const draw = (now: number) => {
      const p = propsRef.current
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (w <= 0 || h <= 0) return
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const t = reduceMotion ? 0 : (now - start) / 1000
      drawScene(ctx, w, h, p.layout, p.facilities, p.biome, p.time, p.rocketOnPad, p.padRocketId, t, p.debugCoordinates)
    }
    drawNowRef.current = draw
    // Paint the measured size in the same frame as the mount, before the browser paints.
    draw(start)
    const frame = (now: number) => {
      draw(now)
      if (!cancelled) raf = window.requestAnimationFrame(frame)
    }
    if (!reduceMotion) raf = window.requestAnimationFrame(frame)
    return () => {
      cancelled = true
      window.cancelAnimationFrame(raf)
      drawNowRef.current = null
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void preload(sceneSources(biome, facilities)).then(() => {
      if (!cancelled && reduceMotionRef.current) drawNowRef.current?.(performance.now())
    })
    return () => { cancelled = true }
  }, [biome, facilities])

  useEffect(() => {
    if (reduceMotionRef.current) drawNowRef.current?.(performance.now())
  }, [facilities, layout, biome, time, rocketOnPad, padRocketId, debugCoordinates])

  return <canvas ref={canvasRef} className={styles.canvas} data-testid="hub-terrain-canvas" data-biome={biome} data-time={time} aria-hidden="true" />
}
