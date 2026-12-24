'use client'

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Catalog } from '@/lib/catalog'
import { formatCurrency } from '@/lib/format'
import { moonParent } from '@/lib/solar-moons'
import { remaining } from '../missions/mission-board-bits'
import styles from './SolarMapScene.module.css'

type Target = Catalog['targets'][number]
type MapView = 'system' | 'inner' | 'belt' | 'outer' | 'moons'
type MapMode = 'route' | 'pick' | 'ambient'

export interface MapAnomaly {
  id: string
  type: 'asteroid' | 'comet'
  slot: number
  expires: number
  left: number
}

export interface GalaxyMapProps {
  targets: Target[]
  mode: MapMode
  view: MapView
  onView: (view: MapView) => void
  stops?: string[]
  candidates?: string[]
  selectedId?: string | null
  onPick?: (id: string) => void
  locationOpen?: boolean
  selectParentsDirectly?: boolean
  moonParentId?: string | null
  onOpenMoons?: (id: string) => void
  shipTargets?: string[]
  infrastructureTargets?: string[]
  balance?: number
  anomalies?: MapAnomaly[]
  onAnomaly?: (id: string) => void
  anomalyNow?: number
  liveEvent?: { name: string; onOpen: () => void }
  showOuterSystem?: boolean
  showAsteroidBelt?: boolean
}

interface Point { x: number; y: number }
interface ResponsivePoint extends Point { portrait: Point }

const SYSTEM_WIDE: Record<string, Point> = {
  sun: { x: 5, y: 50 }, mercury: { x: 14, y: 64 }, venus: { x: 23, y: 38 }, earth: { x: 33, y: 60 }, mars: { x: 44, y: 38 },
  jupiter: { x: 56, y: 60 }, saturn: { x: 68, y: 38 }, uranus: { x: 80, y: 60 }, neptune: { x: 92, y: 38 },
}
const SYSTEM_TALL: Record<string, Point> = {
  sun: { x: 18, y: 14 }, mercury: { x: 50, y: 14 }, venus: { x: 82, y: 14 }, earth: { x: 82, y: 46 }, mars: { x: 50, y: 46 },
  jupiter: { x: 18, y: 46 }, saturn: { x: 18, y: 80 }, uranus: { x: 50, y: 80 }, neptune: { x: 82, y: 80 },
}
const SYSTEM_CHAIN = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as const
const BELT_POS: Point = { x: 50, y: 17 }
const BELT_TALL: Point = { x: 50, y: 63 }
const SCENE_SUN: ResponsivePoint = { x: 50.5, y: 53.6, portrait: { x: 50.9, y: 40.2 } }
const REGION_EARTH_POS: ResponsivePoint = { x: 57.5, y: 29.5, portrait: { x: 29.5, y: 53 } }
const EARTH_MOON_POS: ResponsivePoint = { x: 70, y: 56.3, portrait: { x: 74, y: 69 } }
const INNER_LAYOUT: Record<string, ResponsivePoint> = {
  mercury: { x: 12.5, y: 29.5, portrait: { x: 21.4, y: 16.5 } },
  venus: { x: 34.5, y: 75.9, portrait: { x: 75.9, y: 32.9 } },
  mars: { x: 87.5, y: 75.9, portrait: { x: 44.6, y: 85.4 } },
}
const OUTER_LAYOUT: Record<string, ResponsivePoint> = {
  jupiter: { x: 17.5, y: 33, portrait: { x: 26.8, y: 19.5 } },
  saturn: { x: 39, y: 76.8, portrait: { x: 75, y: 38.4 } },
  uranus: { x: 65.5, y: 29.5, portrait: { x: 27.7, y: 64 } },
  neptune: { x: 87.5, y: 75, portrait: { x: 75.9, y: 84.8 } },
}
const BELT_PLACES: Record<string, Point> = {
  bennu: { x: 18, y: 31 }, itokawa: { x: 48, y: 20 }, eros: { x: 75, y: 32 },
  ryugu: { x: 33, y: 48 }, vesta: { x: 66, y: 52 }, psyche: { x: 17, y: 69 },
  ceres: { x: 47, y: 77 }, lutetia: { x: 67, y: 72 },
}
const TEXTURES = {
  earth: '/game/assets/map/planet_earth.png',
  rock: '/game/assets/map/planet_rock.png',
  mars: '/game/assets/map/planet_rock.png',
  gas: '/game/assets/map/planet_gas.png',
  ice: '/game/assets/map/planet_ice.png',
} as const
type TextureKey = keyof typeof TEXTURES

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** Anomaly slots are tied to the authored chart positions. Slots draw nothing until a target spawns. */
export const ANOMALY_SLOTS = (['venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus'] as const).map((from, slot) => {
  const to = SYSTEM_CHAIN[SYSTEM_CHAIN.indexOf(from) + 1]
  const w = mid(SYSTEM_WIDE[from], SYSTEM_WIDE[to])
  const t = mid(SYSTEM_TALL[from], SYSTEM_TALL[to])
  return { slot, x: w.x, y: w.y, vx: t.x, vy: t.y }
})

function spread(id: string): number {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return ((h % 1000) / 1000) * 2 - 1
}

function lcg(seed: number) {
  let s = seed
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

const STAR_TINTS = ['#ffffff', '#e6f0ff', '#cfe2ff', '#fff0d2', '#ffd9c4', '#d7e4ff']

// Canvas markers read the shared --map-* tokens used by the map chrome.
const uiTokenCache = new Map<string, string>()
function uiToken(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  const cached = uiTokenCache.get(name)
  if (cached) return cached
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
  uiTokenCache.set(name, value)
  return value
}
function withAlpha(hex: string, alpha: number): string {
  const raw = hex.replace('#', '')
  const full = raw.length === 3 ? raw.split('').map(char => char + char).join('') : raw
  const value = Number.parseInt(full, 16)
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`
}
const STARS = (() => {
  const rand = lcg(29)
  return Array.from({ length: 430 }, () => {
    const size = rand() < 0.86 ? 0.4 + rand() * 0.85 : 1.25 + rand() * 1.15
    return {
      x: rand() * 100, y: rand() * 100, size, alpha: 0.35 + rand() * 0.65,
      tint: STAR_TINTS[Math.floor(rand() * STAR_TINTS.length)], phase: rand() * Math.PI * 2,
      speed: 0.25 + rand() * 0.8, bright: size > 1.75,
    }
  })
})()

const MILKY = (() => {
  const rand = lcg(97)
  return Array.from({ length: 210 }, () => {
    const along = rand()
    const spread = (rand() + rand() + rand() - 1.5) / 1.5
    return { x: -5 + along * 110, y: 8 + along * 74 + spread * 17, size: 0.3 + rand() * 0.65, alpha: 0.1 + rand() * 0.3 }
  })
})()

const NEBULAE = [
  { x: 16, y: 26, r: 42, color: '52,104,190', alpha: 0.16 },
  { x: 78, y: 72, r: 46, color: '96,72,172', alpha: 0.13 },
  { x: 62, y: 16, r: 34, color: '36,118,146', alpha: 0.11 },
  { x: 32, y: 88, r: 30, color: '70,90,170', alpha: 0.09 },
]

const BELT_FIELD = (() => {
  const rand = lcg(53)
  return Array.from({ length: 46 }, () => ({
    x: 4 + rand() * 92, y: 14 + rand() * 62, size: 2 + rand() * 6,
    glow: 0.15 + rand() * 0.4, seed: rand() * 100,
  }))
})()

const isGasGiant = (t: { type: string; orbit: number }) => t.type !== 'asteroid' && t.orbit > 4

function regionLayout(list: Target[], view: 'inner' | 'outer'): Record<string, ResponsivePoint> {
  const anchors = view === 'inner' ? INNER_LAYOUT : OUTER_LAYOUT
  const columns = Math.max(2, Math.ceil(Math.sqrt(list.length * 1.3)))
  const rows = Math.max(1, Math.ceil(list.length / columns))
  return Object.fromEntries(list.map((target, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    const jitterX = spread(`${target.id}:x`) * 2.8
    const jitterY = spread(`${target.id}:y`) * 2.4
    const landscape = {
      x: 11 + (column / Math.max(1, columns - 1)) * 78 + jitterX,
      y: 19 + (row / Math.max(1, rows - 1)) * 62 + jitterY,
    }
    const portrait = {
      x: 18 + (row / Math.max(1, rows - 1)) * 64 + jitterY,
      y: 16.5 + (column / Math.max(1, columns - 1)) * 65 + jitterX,
    }
    return [target.id, anchors[target.id] ?? { ...landscape, portrait }]
  }))
}

function beltLayout(list: Target[]): Record<string, Point> {
  return Object.fromEntries(list.map(t => [t.id, BELT_PLACES[t.id] ?? {
    x: 15 + (spread(`${t.id}x`) + 1) * 35,
    y: 20 + (spread(`${t.id}y`) + 1) * 30,
  }]))
}

function textureFor(target?: Target): TextureKey {
  if (!target || target.id === 'earth') return 'earth'
  if (target.id === 'mars') return 'mars'
  if (target.id === 'uranus' || target.id === 'neptune' || target.id === 'europa' || target.id === 'enceladus' || target.id === 'titan') return 'ice'
  if (target.id === 'jupiter' || target.id === 'saturn' || target.id === 'venus') return 'gas'
  return 'rock'
}

function radiusFor(target: Target | undefined, view: MapView, scale: number): number {
  if (!target || target.id === 'earth') return (view === 'system' ? 28 : view === 'moons' ? 58 : 40) * scale
  if (target.type === 'asteroid') return (view === 'belt' ? 17 : 12) * scale
  if (moonParent(target.id)) return (view === 'moons' ? 20 : 14) * scale
  if (target.id === 'jupiter') return (view === 'system' ? 34 : 50) * scale
  if (target.id === 'saturn') return (view === 'system' ? 32 : 46) * scale
  if (target.id === 'uranus' || target.id === 'neptune') return (view === 'system' ? 26 : 36) * scale
  if (target.id === 'mercury') return (view === 'system' ? 17 : 26) * scale
  if (target.id === 'venus') return (view === 'system' ? 23 : 34) * scale
  if (target.id === 'mars') return (view === 'system' ? 21 : 30) * scale
  return (view === 'system' ? 21 : 30) * scale
}

interface SceneNode {
  id: string
  target?: Target
  label: string
  x: number
  y: number
  radius: number
  kind: 'planet' | 'moon' | 'asteroid' | 'earth'
  texture: TextureKey
  ring?: boolean
  seed: number
  isEarth?: boolean
}

interface SceneRoute { from: Point; to: Point; ship: boolean; seed: number }

interface SceneModel {
  nodes: SceneNode[]
  sun: Point | null
  routes: SceneRoute[]
  beltPos: Point | null
  liveEventPos: Point | null
  anomalies: { anomaly: MapAnomaly; x: number; y: number }[]
  regionLabel: string
  regionTop: string
  backTo: MapView
  parentName: string
}

function buildScene(input: {
  targets: Target[]
  view: MapView
  mode: MapMode
  candidates?: string[]
  stops: string[]
  selectedId: string | null
  moonParentId: string | null
  portrait: boolean
  width: number
  height: number
  anomalies: MapAnomaly[]
  shipTargets?: string[]
  infrastructureTargets?: string[]
  liveEvent?: { name: string; onOpen: () => void }
}): SceneModel {
  const { targets, view, mode, candidates, stops, selectedId, moonParentId, portrait, width, height, anomalies } = input
  const scale = Math.min(1.05, Math.max(0.66, Math.min(width, height) / 640))
  const lit = new Set([...stops, ...(candidates ?? []), ...(selectedId ? [selectedId] : [])])
  const real = targets.filter(t => t.type !== 'exoplanet')
  const pickFilter = mode === 'pick' && candidates !== undefined
  const candidateIds = new Set(candidates ?? [])
  const pickTargets = pickFilter ? real.filter(target => candidateIds.has(target.id)) : real
  const planets = pickTargets.filter(t => t.type !== 'asteroid' && !moonParent(t.id))
  const earthMoon = pickTargets.find(t => t.id === 'moon') ?? pickTargets.find(t => t.id === 'luna')
  const asteroids = pickTargets.filter(t => t.type === 'asteroid')
  const shownPlanets = mode === 'route' ? planets.filter(t => lit.has(t.id)) : planets
  const shownAsteroids = mode === 'route' ? asteroids.filter(t => lit.has(t.id)) : asteroids
  const innerPlanets = shownPlanets.filter(t => t.orbit <= 4)
  const outerPlanets = shownPlanets.filter(t => t.orbit > 4)
  const inner = regionLayout(innerPlanets, 'inner')
  const outer = regionLayout(outerPlanets, 'outer')
  const belt = beltLayout(asteroids)
  const nodes: SceneNode[] = []
  const routes: SceneRoute[] = []
  let sun: Point | null = null
  let beltPos: Point | null = null
  let liveEventPos: Point | null = null
  let regionLabel = ''
  let regionTop = '84%'
  let backTo: MapView = 'inner'
  let parentName = 'Earth'
  let earthPos: Point | null = null

  const addEarth = (p: Point) => {
    earthPos = p
    nodes.push({ id: 'earth', label: 'Earth', x: p.x, y: p.y, radius: radiusFor(undefined, view, scale), kind: 'earth', texture: 'earth', seed: 1, isEarth: true })
  }
  const addTarget = (target: Target, p: Point, kind?: SceneNode['kind']) => {
    const isMoon = !!moonParent(target.id)
    const nodeKind = kind ?? (target.type === 'asteroid' ? 'asteroid' : isMoon ? 'moon' : 'planet')
    nodes.push({
      id: target.id, target, label: target.name, x: p.x, y: p.y,
      radius: radiusFor(target, view, scale), kind: nodeKind, texture: textureFor(target),
      ring: target.id === 'saturn', seed: (spread(target.id) + 1) * 50 + 1,
    })
  }
  const posFor = (target: Target): Point => {
    const parentId = moonParent(target.id)
    const parentTarget = planets.find(planet => planet.id === parentId)
    if (target.type === 'asteroid') return portrait ? BELT_TALL : BELT_POS
    if (parentId === 'earth') return portrait ? SYSTEM_TALL.earth : SYSTEM_WIDE.earth
    const key = parentTarget?.id ?? target.id
    return portrait ? (SYSTEM_TALL[key] ?? { x: 50 + spread(target.id) * 20, y: 50 + spread(`${target.id}y`) * 18 }) : (SYSTEM_WIDE[key] ?? { x: 48 + spread(target.id) * 30, y: 48 + spread(`${target.id}y`) * 25 })
  }

  if (view === 'system') {
    sun = portrait ? SYSTEM_TALL.sun : SYSTEM_WIDE.sun
    beltPos = portrait ? BELT_TALL : BELT_POS
    if (mode !== 'ambient') {
      addEarth(portrait ? SYSTEM_TALL.earth : SYSTEM_WIDE.earth)
      for (const target of shownPlanets) addTarget(target, posFor(target))
    }
  } else if (view === 'inner' || view === 'outer') {
    sun = portrait ? SCENE_SUN.portrait : SCENE_SUN
    const positions = view === 'inner' ? inner : outer
    if (view === 'inner') {
      addEarth(portrait ? REGION_EARTH_POS.portrait : REGION_EARTH_POS)
      if (earthMoon) addTarget(earthMoon, portrait ? EARTH_MOON_POS.portrait : EARTH_MOON_POS, 'moon')
    }
    for (const target of view === 'inner' ? innerPlanets : outerPlanets) {
      const anchor = positions[target.id]
      addTarget(target, anchor ? (portrait ? anchor.portrait : anchor) : { x: 50, y: 50 })
    }
    regionLabel = view === 'inner' ? 'Inner system' : outerPlanets.length ? 'Reachable outer planets' : 'No reachable outer destinations'
    regionTop = view === 'outer' ? (portrait ? '93%' : '94%') : portrait ? '90%' : '84%'
  } else if (view === 'moons') {
    const parent = planets.find(t => t.id === moonParentId)
    const moons = pickTargets.filter(t => moonParent(t.id) === moonParentId)
    const center: Point = portrait ? { x: 50, y: 38 } : { x: 42, y: 44 }
    parentName = parent?.name ?? 'Earth'
    if (moonParentId === 'earth') addEarth(center)
    else if (parent) addTarget(parent, center, 'planet')
    const rx = portrait ? 31 : 27
    const ry = portrait ? 27 : 24
    moons.forEach((moon, index) => {
      const angle = -0.8 + index * Math.PI * 2 / Math.max(moons.length, 1)
      addTarget(moon, { x: center.x + Math.cos(angle) * rx, y: center.y + Math.sin(angle) * ry }, 'moon')
    })
    regionLabel = `${parentName} · moons`
    regionTop = portrait ? '88%' : '84%'
    backTo = parent?.orbit && parent.orbit > 4 ? 'outer' : 'inner'
  } else {
    for (const target of shownAsteroids) addTarget(target, belt[target.id] ?? { x: 50, y: 50 }, 'asteroid')
    regionLabel = asteroids.length > 0 ? 'Reachable asteroid locations' : 'No reachable asteroid locations'
    regionTop = '92%'
    backTo = 'inner'
  }

  const nodeById = new Map(nodes.map(node => [node.id, node]))
  const findNode = (id: string): SceneNode | undefined => {
    const direct = nodeById.get(id)
    if (direct) return direct
    const parent = moonParent(id)
    if (parent === 'earth') return nodeById.get('earth')
    return parent ? nodeById.get(parent) : undefined
  }
  if (earthPos && (view === 'system' || view === 'inner')) {
    const from = earthPos
    const routeIds = [...new Set([...input.stops, ...(input.shipTargets ?? []), ...(input.infrastructureTargets ?? [])])]
    for (const id of routeIds) {
      if (id === 'earth') continue
      const node = findNode(id)
      if (!node || node.id === 'earth') continue
      if (!(input.shipTargets ?? []).includes(id) && !(input.infrastructureTargets ?? []).includes(id)) continue
      routes.push({ from, to: { x: node.x, y: node.y }, ship: (input.shipTargets ?? []).includes(id), seed: (spread(id) + 1) * 10 })
    }
  }
  if (earthPos && view === 'system' && input.liveEvent) liveEventPos = earthPos
  if (earthPos && view === 'inner' && input.liveEvent) liveEventPos = earthPos
  const anomalyPositions = view === 'system' ? anomalies.flatMap(anomaly => {
    const slot = ANOMALY_SLOTS[anomaly.slot]
    if (!slot) return []
    return [{ anomaly, x: portrait ? slot.vx : slot.x, y: portrait ? slot.vy : slot.y }]
  }) : []

  return { nodes, sun, routes, beltPos, liveEventPos, anomalies: anomalyPositions, regionLabel, regionTop, backTo, parentName }
}

function loadTextures(onReady?: () => void): Record<TextureKey, HTMLImageElement | undefined> {
  const out = {} as Record<TextureKey, HTMLImageElement | undefined>
  if (typeof window === 'undefined') return out
  for (const key of Object.keys(TEXTURES) as TextureKey[]) {
    const img = new window.Image()
    img.decoding = 'async'
    if (onReady) img.onload = onReady
    img.src = TEXTURES[key]
    out[key] = img
  }
  return out
}

function fallbackPlanet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, texture: TextureKey) {
  const palettes: Record<TextureKey, [string, string, string]> = {
    earth: ['#1b5f8f', '#3f8a5c', '#d9edf5'],
    rock: ['#6e6257', '#a88768', '#d2b79a'],
    mars: ['#ab472c', '#d77d44', '#f1af76'],
    gas: ['#d8bd8c', '#b17a52', '#e8dcc2'],
    ice: ['#4f8198', '#9bc6d8', '#e8f5fa'],
  }
  const [a, b, c] = palettes[texture]
  const grad = ctx.createLinearGradient(x - r, y - r, x + r, y + r)
  grad.addColorStop(0, c)
  grad.addColorStop(0.45, a)
  grad.addColorStop(1, b)
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  if (texture === 'gas') {
    ctx.save()
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip()
    for (let i = -3; i <= 3; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,244,220,.18)' : 'rgba(92,58,38,.16)'
      ctx.fillRect(x - r, y + i * r * 0.25 - r * 0.07, r * 2, r * 0.14)
    }
    ctx.restore()
  }
}

function drawPlanet(ctx: CanvasRenderingContext2D, node: SceneNode, px: Point, time: number, textures: Record<TextureKey, HTMLImageElement | undefined>, selected: boolean, route: boolean, live: boolean) {
  const { radius: r } = node
  const { x, y } = px
  // atmosphere glow
  const glow = ctx.createRadialGradient(x, y, r * 0.7, x, y, r * 1.85)
  const glowColor = node.texture === 'mars' ? '224,123,74' : node.texture === 'earth' ? '96,170,255' : node.texture === 'gas' ? '226,194,150' : node.texture === 'ice' ? '140,205,235' : '176,184,198'
  glow.addColorStop(0, `rgba(${glowColor},.26)`)
  glow.addColorStop(0.5, `rgba(${glowColor},.08)`)
  glow.addColorStop(1, `rgba(${glowColor},0)`)
  ctx.fillStyle = glow
  ctx.beginPath(); ctx.arc(x, y, r * 1.85, 0, Math.PI * 2); ctx.fill()

  if (node.ring) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-0.35)
    ctx.strokeStyle = 'rgba(222,206,174,.62)'
    ctx.lineWidth = Math.max(2, r * 0.11)
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.75, r * 0.48, 0, 0, Math.PI * 2); ctx.stroke()
    ctx.strokeStyle = 'rgba(222,206,174,.3)'
    ctx.lineWidth = Math.max(1, r * 0.05)
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.95, r * 0.56, 0, 0, Math.PI * 2); ctx.stroke()
    ctx.restore()
  }

  ctx.save()
  if (node.kind === 'asteroid') {
    ctx.beginPath()
    const points = 10
    for (let i = 0; i < points; i++) {
      const angle = i / points * Math.PI * 2
      const wobble = 0.76 + 0.24 * Math.sin(node.seed + i * 2.3)
      const px2 = x + Math.cos(angle) * r * wobble
      const py2 = y + Math.sin(angle) * r * wobble
      if (i === 0) ctx.moveTo(px2, py2)
      else ctx.lineTo(px2, py2)
    }
    ctx.closePath()
    ctx.clip()
  } else {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip()
  }
  const img = textures[node.texture]
  if (img && img.complete && img.naturalWidth > 0) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(time * 0.035 + node.seed)
    const s = r * 2.5
    ctx.drawImage(img, -s / 2, -s / 2, s, s)
    if (node.texture === 'earth') {
      ctx.rotate(-time * 0.05)
      ctx.globalAlpha = 0.24
      ctx.drawImage(img, -s * 0.56, -s * 0.56, s * 1.12, s * 1.12)
      ctx.globalAlpha = 1
    }
    ctx.restore()
  } else {
    fallbackPlanet(ctx, x, y, r, node.texture)
  }
  // Give Mars a distinct oxidised-rock hue even when using the common rocky
  // texture. Multiply preserves the source image's crater relief, and a warm
  // transparent layer lifts darker greys without obscuring geography.
  if (node.texture === 'mars' && img?.complete && img.naturalWidth > 0) {
    ctx.save()
    ctx.globalCompositeOperation='multiply'
    ctx.fillStyle='#e79060'
    ctx.fillRect(x-r,y-r,2*r,2*r)
    ctx.globalCompositeOperation='source-over'
    ctx.fillStyle='rgba(191,64,30,.23)'
    ctx.fillRect(x-r,y-r,2*r,2*r)
    ctx.restore()
  }
  // terminator and highlight
  const shade = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.05, x, y, r * 1.08)
  shade.addColorStop(0, 'rgba(255,250,240,.2)')
  shade.addColorStop(0.36, 'rgba(255,250,240,0)')
  shade.addColorStop(0.68, 'rgba(3,7,16,.42)')
  shade.addColorStop(1, 'rgba(1,4,10,.9)')
  ctx.fillStyle = shade
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
  ctx.restore()

  if (node.kind !== 'asteroid') {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(176,214,255,.26)'; ctx.lineWidth = 1; ctx.stroke()
    if (node.texture === 'earth') {
      ctx.beginPath(); ctx.arc(x, y, r + 1.5, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(120,190,255,.5)'; ctx.lineWidth = 1.5; ctx.stroke()
    }
  }
  if (node.ring) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-0.35)
    ctx.strokeStyle = 'rgba(226,210,180,.78)'
    ctx.lineWidth = Math.max(2, r * 0.1)
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.75, r * 0.48, 0, 0.08, Math.PI - 0.08); ctx.stroke()
    ctx.restore()
  }
  if (selected) {
    const pulse = 1 + Math.sin(time * 3.2) * 0.06
    ctx.beginPath(); ctx.arc(x, y, (r + 9) * pulse, 0, Math.PI * 2)
    ctx.strokeStyle = uiToken('--map-accent', '#e2c48c'); ctx.lineWidth = 2.5; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -time * 14; ctx.stroke(); ctx.setLineDash([])
  } else if (route) {
    ctx.beginPath(); ctx.arc(x, y, r + 7, 0, Math.PI * 2)
    ctx.strokeStyle = withAlpha(uiToken('--map-warn', '#dfa07c'), 0.82); ctx.lineWidth = 1.5; ctx.setLineDash([3, 5]); ctx.stroke(); ctx.setLineDash([])
  } else if (live) {
    const pulse = (time * 0.7) % 1
    ctx.beginPath(); ctx.arc(x, y, r + 6 + pulse * 22, 0, Math.PI * 2)
    ctx.strokeStyle = withAlpha(uiToken('--map-warn', '#dfa07c'), 0.6 * (1 - pulse)); ctx.lineWidth = 2; ctx.stroke()
  }
}

function drawSun(ctx: CanvasRenderingContext2D, p: Point, time: number, scale: number) {
  const r = 24 * scale
  const glow = ctx.createRadialGradient(p.x, p.y, r * 0.2, p.x, p.y, r * 7)
  glow.addColorStop(0, 'rgba(255,248,222,.9)')
  glow.addColorStop(0.1, 'rgba(255,222,150,.55)')
  glow.addColorStop(0.36, 'rgba(255,176,88,.16)')
  glow.addColorStop(1, 'rgba(255,140,50,0)')
  ctx.fillStyle = glow
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 7, 0, Math.PI * 2); ctx.fill()
  const core = ctx.createRadialGradient(p.x - r * 0.25, p.y - r * 0.3, r * 0.1, p.x, p.y, r)
  core.addColorStop(0, '#ffffff'); core.addColorStop(0.45, '#fff0bd'); core.addColorStop(0.82, '#ffc86b'); core.addColorStop(1, '#e8862f')
  ctx.fillStyle = core
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill()
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.rotate(time * 0.04)
  ctx.strokeStyle = 'rgba(255,220,156,.16)'
  ctx.lineWidth = 1
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6)
    ctx.beginPath(); ctx.moveTo(r * 1.25, 0); ctx.lineTo(r * (1.8 + (i % 3) * 0.25), 0); ctx.stroke()
  }
  ctx.restore()
}

function drawRoute(ctx: CanvasRenderingContext2D, route: SceneRoute, w: number, h: number, time: number, index: number) {
  const from = { x: route.from.x / 100 * w, y: route.from.y / 100 * h }
  const to = { x: route.to.x / 100 * w, y: route.to.y / 100 * h }
  const dx = to.x - from.x, dy = to.y - from.y
  const len = Math.hypot(dx, dy) || 1
  const bend = Math.min(90, len * 0.18) * (route.seed % 2 ? 1 : -1)
  const cx = (from.x + to.x) / 2 - dy / len * bend
  const cy = (from.y + to.y) / 2 + dx / len * bend
  ctx.save()
  ctx.strokeStyle = withAlpha(uiToken('--map-accent', '#e2c48c'), route.ship ? 0.9 : 0.4)
  ctx.lineWidth = route.ship ? 2 : 1.1
  ctx.setLineDash(route.ship ? [7, 7] : [3, 7])
  ctx.lineDashOffset = route.ship ? -time * 26 : 0
  ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.quadraticCurveTo(cx, cy, to.x, to.y); ctx.stroke()
  ctx.setLineDash([])
  if (route.ship) {
    const t = (time * 0.09 + index * 0.27) % 1
    const mt = 1 - t
    const sx = mt * mt * from.x + 2 * mt * t * cx + t * t * to.x
    const sy = mt * mt * from.y + 2 * mt * t * cy + t * t * to.y
    const tx = 2 * mt * (cx - from.x) + 2 * t * (to.x - cx)
    const ty = 2 * mt * (cy - from.y) + 2 * t * (to.y - cy)
    const angle = Math.atan2(ty, tx)
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(angle)
    ctx.fillStyle = uiToken('--map-ink', '#f1ede4'); ctx.shadowColor = withAlpha(uiToken('--map-accent', '#e2c48c'), 0.42); ctx.shadowBlur = 6
    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, 4.5); ctx.lineTo(-2.5, 0); ctx.lineTo(-5, -4.5); ctx.closePath(); ctx.fill()
    ctx.restore()
  }
  ctx.restore()
}

function drawScene(ctx: CanvasRenderingContext2D, w: number, h: number, scene: SceneModel, view: MapView, mode: MapMode, selectedId: string | null, stops: string[], time: number, textures: Record<TextureKey, HTMLImageElement | undefined>, portrait: boolean) {
  ctx.clearRect(0, 0, w, h)
  // Deep space base: near-black navy with low nebula colour and a soft galactic band.
  const base = ctx.createLinearGradient(0, 0, w, h)
  base.addColorStop(0, '#02050d')
  base.addColorStop(0.5, '#050b17')
  base.addColorStop(1, '#02040a')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)

  for (const cloud of NEBULAE) {
    const driftX = Math.sin(time * 0.02 + cloud.x) * 1.2
    const driftY = Math.cos(time * 0.016 + cloud.y) * 1
    const cx = (cloud.x + driftX) / 100 * w
    const cy = (cloud.y + driftY) / 100 * h
    const radius = cloud.r / 100 * Math.max(w, h)
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
    grad.addColorStop(0, `rgba(${cloud.color},${cloud.alpha})`)
    grad.addColorStop(0.55, `rgba(${cloud.color},${cloud.alpha * 0.35})`)
    grad.addColorStop(1, `rgba(${cloud.color},0)`)
    ctx.fillStyle = grad
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
  }

  ctx.save()
  ctx.translate(w / 2, h / 2)
  ctx.rotate(0.62)
  const bandSpan = Math.max(w, h)
  const band = ctx.createLinearGradient(0, -bandSpan * 0.2, 0, bandSpan * 0.2)
  band.addColorStop(0, 'rgba(95,130,200,0)')
  band.addColorStop(0.4, 'rgba(110,145,215,.06)')
  band.addColorStop(0.5, 'rgba(158,188,240,.1)')
  band.addColorStop(0.6, 'rgba(118,104,196,.06)')
  band.addColorStop(1, 'rgba(85,70,150,0)')
  ctx.fillStyle = band
  ctx.fillRect(-bandSpan, -bandSpan, bandSpan * 2, bandSpan * 2)
  ctx.restore()

  // Dense faint stars along the galactic band, then the wider star field.
  for (const star of MILKY) {
    ctx.globalAlpha = star.alpha
    ctx.fillStyle = '#cfe0ff'
    ctx.beginPath(); ctx.arc(star.x / 100 * w, star.y / 100 * h, star.size, 0, Math.PI * 2); ctx.fill()
  }
  for (const star of STARS) {
    const x = star.x / 100 * w
    const y = star.y / 100 * h
    const twinkle = 0.78 + 0.22 * Math.sin(time * star.speed + star.phase)
    ctx.fillStyle = star.tint
    if (star.bright) {
      ctx.globalAlpha = star.alpha * twinkle * 0.14
      ctx.beginPath(); ctx.arc(x, y, star.size * 2.2, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalAlpha = star.alpha * twinkle
    ctx.beginPath(); ctx.arc(x, y, star.size, 0, Math.PI * 2); ctx.fill()
  }
  ctx.globalAlpha = 1

  const toPx = (p: Point): Point => ({ x: p.x / 100 * w, y: p.y / 100 * h })

  // orbital guides
  ctx.save()
  if (view === 'system' && scene.sun) {
    const sun = toPx(scene.sun)
    for (let i = 1; i <= 6; i++) {
      ctx.beginPath()
      ctx.ellipse(sun.x, sun.y, w * 0.075 * i, h * 0.105 * i, -0.12, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(126,172,220,${0.34 - i * 0.036})`
      ctx.lineWidth = 1
      ctx.setLineDash([3, 8])
      ctx.stroke()
    }
    ctx.setLineDash([])
    // asteroid belt band
    ctx.beginPath()
    ctx.ellipse(sun.x, sun.y, w * 0.39, h * 0.42, -0.12, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(150,176,212,.3)'
    ctx.lineWidth = 10
    ctx.setLineDash([2, 7])
    ctx.stroke()
    ctx.setLineDash([])
  } else if ((view === 'inner' || view === 'outer') && scene.sun) {
    const sun = toPx(scene.sun)
    for (let i = 1; i <= 4; i++) {
      ctx.beginPath()
      ctx.ellipse(sun.x, sun.y, w * 0.16 * i, h * 0.24 * i, -0.2, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(126,172,220,${0.32 - i * 0.045})`
      ctx.lineWidth = 1
      ctx.setLineDash([4, 9])
      ctx.stroke()
    }
    ctx.setLineDash([])
  } else if (view === 'moons') {
    const parent = scene.nodes[0]
    if (parent) {
      const p = toPx(parent)
      ctx.beginPath(); ctx.ellipse(p.x, p.y, w * 0.27, h * 0.24, 0, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(126,172,220,.38)'; ctx.lineWidth = 1; ctx.setLineDash([3, 7]); ctx.stroke()
      ctx.beginPath(); ctx.ellipse(p.x, p.y, w * 0.38, h * 0.32, 0, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(126,172,220,.2)'; ctx.lineWidth = 1; ctx.stroke()
      ctx.setLineDash([])
    }
  } else if (view === 'belt') {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.ellipse(w * (0.31 + i * 0.18), h * (0.39 + (i % 2) * 0.24), w * 0.22, h * 0.25, i * 0.4, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(126,172,220,.24)'; ctx.lineWidth = 1; ctx.setLineDash([2, 8]); ctx.stroke()
    }
    ctx.setLineDash([])
    for (const rock of BELT_FIELD) {
      const x = rock.x / 100 * w, y = rock.y / 100 * h
      ctx.save(); ctx.translate(x, y); ctx.rotate(rock.seed + time * 0.03)
      ctx.fillStyle = `rgba(138,150,172,${rock.glow * 0.85})`
      ctx.beginPath(); ctx.ellipse(0, 0, rock.size, rock.size * 0.7, 0, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = `rgba(214,224,240,${rock.glow * 0.35})`
      ctx.beginPath(); ctx.ellipse(-rock.size * 0.28, -rock.size * 0.22, rock.size * 0.4, rock.size * 0.26, 0, 0, Math.PI * 2); ctx.fill()
      ctx.restore()
    }
  }
  ctx.restore()

  if (scene.sun) drawSun(ctx, toPx(scene.sun), time, Math.min(1, Math.max(0.7, Math.min(w, h) / 620)))

  // routes
  scene.routes.forEach((route, index) => drawRoute(ctx, route, w, h, time, index))

  // nodes, smaller first so large worlds sit on top
  const ordered = [...scene.nodes].sort((a, b) => a.radius - b.radius)
  for (const node of ordered) {
    const p = toPx(node)
    drawPlanet(ctx, node, p, time, textures, node.id === selectedId, stops.includes(node.id), node.id === 'earth' && view !== 'moons' && mode === 'pick')
  }

  // anomaly glows
  for (const item of scene.anomalies) {
    const p = toPx({ x: item.x, y: item.y })
    const pulse = 0.5 + 0.5 * Math.sin(time * 3 + item.anomaly.slot)
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 34)
    const warn = uiToken('--map-warn', '#dfa07c')
    grad.addColorStop(0, withAlpha(warn, 0.32 + pulse * 0.18))
    grad.addColorStop(1, withAlpha(warn, 0))
    ctx.fillStyle = grad
    ctx.beginPath(); ctx.arc(p.x, p.y, 34, 0, Math.PI * 2); ctx.fill()
  }
  // live event pulse
  if (scene.liveEventPos) {
    const p = toPx(scene.liveEventPos)
    const pulse = (time * 0.55) % 1
    ctx.beginPath(); ctx.arc(p.x, p.y, 30 + pulse * 42, 0, Math.PI * 2)
    ctx.strokeStyle = withAlpha(uiToken('--map-warn', '#dfa07c'), 0.62 * (1 - pulse)); ctx.lineWidth = 2; ctx.stroke()
  }
  // vignette
  const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.74)
  const starfield = uiToken('--map-bg', '#02050d')
  vignette.addColorStop(0, withAlpha(starfield, 0))
  vignette.addColorStop(1, withAlpha(starfield, 0.55))
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, w, h)
  void portrait
}

/** The rebuilt solar-system map: a live Canvas2D terrain scene with DOM controls on top. */
export function GalaxyMap({
  targets, mode, view, onView, stops = [], candidates, selectedId = null, onPick, locationOpen = false,
  selectParentsDirectly = false, moonParentId = null, onOpenMoons, shipTargets = [], infrastructureTargets = [],
  balance = 0, anomalies = [], onAnomaly, anomalyNow = Date.now(), liveEvent, showOuterSystem = true, showAsteroidBelt = true,
}: GalaxyMapProps) {
  const [localTime, setLocalTime] = useState('')
  useEffect(() => {
    const update = () => setLocalTime(new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date()))
    update()
    const timer = window.setInterval(update, 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const sceneRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const texturesRef = useRef<Record<TextureKey, HTMLImageElement | undefined>>({} as Record<TextureKey, HTMLImageElement | undefined>)
  const [textureTick, setTextureTick] = useState(0)
  const [size, setSize] = useState({ width: 1000, height: 560 })
  useEffect(() => {
    texturesRef.current = loadTextures(() => setTextureTick(tick => tick + 1))
    const el = sceneRef.current
    if (!el) return
    const update = () => setSize({ width: el.clientWidth || 1000, height: el.clientHeight || 560 })
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const portrait = size.width / Math.max(1, size.height) < 0.95
  const scene = useMemo(() => buildScene({
    targets, view, mode, candidates, stops, selectedId, moonParentId, portrait, width: size.width, height: size.height, anomalies,
    shipTargets, infrastructureTargets, liveEvent,
  }), [targets, view, mode, candidates, stops, selectedId, moonParentId, portrait, size.width, size.height, anomalies, shipTargets, infrastructureTargets, liveEvent])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.max(1, Math.round(size.width * dpr))
    canvas.height = Math.max(1, Math.round(size.height * dpr))
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    const start = performance.now()
    const draw = (now: number) => {
      const time = reduceMotion ? 0 : (now - start) / 1000
      drawScene(ctx, size.width, size.height, scene, view, mode, selectedId, stops, time, texturesRef.current, portrait)
      if (!reduceMotion) frame = window.requestAnimationFrame(draw)
    }
    draw(start)
    return () => window.cancelAnimationFrame(frame)
  }, [scene, view, mode, selectedId, stops, size.width, size.height, portrait, textureTick])

  const pickable = mode === 'pick'
  const real = useMemo(() => targets.filter(t => t.type !== 'exoplanet'), [targets])
  const lit = useMemo(() => new Set([...stops, ...(candidates ?? []), ...(selectedId ? [selectedId] : [])]), [stops, candidates, selectedId])
  const parent = scene.nodes.find(node => node.id === moonParentId && !node.isEarth)?.target
  const views: { id: Exclude<MapView, 'system' | 'moons'>; unlocked: boolean }[] = [
    { id: 'inner', unlocked: true },
    { id: 'outer', unlocked: showOuterSystem },
    { id: 'belt', unlocked: showAsteroidBelt },
  ]
  const chooseLocation = (id: string) => {
    if (!selectParentsDirectly && id !== 'earth' && view !== 'moons' && onOpenMoons && real.some(body => moonParent(body.id) === id)) {
      onOpenMoons(id)
      return
    }
    onPick?.(id)
  }
  const nodeStyle = (node: SceneNode): CSSProperties => ({
    left: `${node.x}%`, top: `${node.y}%`, width: `${Math.max(64, node.radius * 2 + 18)}px`, height: `${Math.max(64, node.radius * 2 + 18)}px`,
    '--label-offset': `${node.radius + 7}px`,
  } as CSSProperties)
  const renderNode = (node: SceneNode) => {
    const common = {
      className: `${styles.node} ${pickable ? '' : styles.nodeStatic}`,
      style: nodeStyle(node),
      'data-lit': lit.has(node.id) || undefined,
      'data-selected': node.id === selectedId || undefined,
      'data-route': stops.includes(node.id) || undefined,
      'data-planet': node.id,
      'data-texture': node.texture,
      'data-testid': `map-node-${node.id}`,
      'aria-label': node.label,
    }
    const content = <span className={styles.nodeLabel}>{node.label}</span>
    if (pickable) return <button key={node.id} type="button" {...common} aria-pressed={node.id === selectedId} onClick={() => chooseLocation(node.id)}>{content}</button>
    return <div key={node.id} {...common}>{content}</div>
  }
  const livePos = scene.liveEventPos
  const anomalyNowValue = anomalyNow
  const showSystemNodes = view === 'system' ? mode !== 'ambient' : true

  return <div
    className={styles.root}
    data-view={view}
    data-mode={mode}
    data-location-open={locationOpen || undefined}
    data-testid="galaxy-map"
    tabIndex={pickable ? 0 : undefined}
    aria-label={pickable ? 'Space map. Scroll to explore, or Tab to a destination.' : undefined}
    aria-hidden={mode === 'ambient' || undefined}
  >
    <div ref={sceneRef} className={styles.sceneLayer}>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div className={styles.vignette} aria-hidden="true" />
      {view === 'system' && scene.anomalies.map(({ anomaly, x, y }) => <button key={anomaly.id} type="button" className={styles.anomalyNode} data-slot={anomaly.slot} style={{ left: `${x}%`, top: `${y}%` }} onClick={() => onAnomaly?.(anomaly.id)} aria-label={`${anomaly.type}, ${remaining(anomaly.expires - anomalyNowValue)} left`}>
        <span>{anomaly.type === 'comet' ? '☄' : '◆'}</span><small>{remaining(anomaly.expires - anomalyNowValue)}</small>
      </button>)}
      {showSystemNodes && scene.nodes.map(renderNode)}
      {view === 'system' && mode !== 'ambient' && scene.beltPos && <button type="button" className={styles.beltButton} data-lit={lit.has('belt') || undefined} style={{ left: `${scene.beltPos.x}%`, top: `${scene.beltPos.y}%` }} data-testid="map-belt" disabled={!showAsteroidBelt} onClick={() => onView('belt')}>
        <i className={styles.beltOrb} aria-hidden="true" /><span>Asteroid belt{!showAsteroidBelt ? ' · Locked' : ''}<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5M10.5 8v5M8 10.5h5" /></svg></span>
      </button>}
      {pickable && liveEvent && livePos && (view === 'system' || view === 'inner') && <button type="button" className={styles.liveEvent} style={{ left: `${livePos.x}%`, top: `${livePos.y}%` }} data-testid="map-live-event" aria-label={`${liveEvent.name} · live at Earth orbit`} onClick={liveEvent.onOpen}>
        <span className={styles.liveEventName}>{liveEvent.name} · </span>Live
      </button>}
      {view !== 'system' && scene.regionLabel && <span className={styles.regionLabel} style={{ left: '50%', top: scene.regionTop }}>{scene.regionLabel}</span>}
    </div>
    {pickable && <nav className={styles.views} aria-label="Solar system map views">
      {views.map(({ id, unlocked }) => <button key={id} type="button" className="ln-btn ln-btn--ghost" data-testid={`map-view-${id}`} aria-pressed={view === id} disabled={!unlocked} onClick={() => onView(id)}>
        <span className={styles.viewLong}>{id === 'inner' ? 'Inner system' : id === 'outer' ? 'Outer system' : 'Asteroid belt'}</span>
        <span className={styles.viewShort}>{id === 'inner' ? 'Inner system' : id === 'outer' ? 'Outer' : 'Belt'}</span>
        {!unlocked ? ' · Locked' : ''}
      </button>)}
    </nav>}
    {view === 'system' && anomalies.length > 0 && <span className={styles.anomalyCount} data-testid="map-live-targets" role="status">{anomalies.length} live {anomalies.length === 1 ? 'target' : 'targets'}</span>}
    {view === 'moons' && <button type="button" className={`ln-btn ln-btn--secondary ${styles.back}`} onClick={() => onView(scene.backTo)} data-testid="map-back" aria-label="Back to system map">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6 9 12l6 6" /></svg><span className={styles.backLabel}>System map</span>
    </button>}
    {view === 'belt' && mode !== 'ambient' && <button type="button" className={`ln-btn ln-btn--secondary ${styles.back}`} onClick={() => onView('inner')} data-testid="map-back" aria-label="Back to system map">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6 9 12l6 6" /></svg><span className={styles.backLabel}>System map</span>
    </button>}
    {view !== 'moons' && view !== 'belt' && <aside className={styles.telemetry} aria-label="Account and local time">
      <span><small>Balance</small><strong>{formatCurrency(balance, { compact: true })}</strong></span>
      <span><small>Local time</small><time>{localTime || '—'}</time></span>
    </aside>}
    {parent && view === 'moons' && <span className={styles.srOnly}>Moons of {parent.name}</span>}
  </div>
}
