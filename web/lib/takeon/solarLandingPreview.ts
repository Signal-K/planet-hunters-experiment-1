import { stableSeed } from '@/lib/data/biomes'
import { missionZone, zoneLongitude, type MissionZone } from '@/lib/data/mission-zone'

export interface SolarLandingPreview {
  bodyId: string
  seed: number
  styleVersion: number
  latitude: number
  longitude: number
  stepDegrees: number
  width: number
  height: number
  center: { radius: number; biome: string }
  patch: { radius: number; biome: string }[]
}

type SolarTransport = (request: string) => string

/** The named center and center cell must describe the same generated place. */
export function hasMatchingSolarCenter(value: SolarLandingPreview): boolean {
  const center = value.patch[Math.floor(value.height / 2) * value.width + Math.floor(value.width / 2)]
  return !!center && Number.isFinite(value.center?.radius) && typeof value.center?.biome === 'string'
    && center.radius === value.center.radius && center.biome === value.center.biome
}

/** Preview-only identity. It does not change or identify an existing rover save. */
export function previewLandingRequest(targetId: string, zone?: MissionZone) {
  return { id: targetId, seed: stableSeed(targetId), styleVersion: 1, latitude: 0, longitude: zoneLongitude(zone), step: 0.08, width: 81, height: 81 }
}

export function requestLandingPreview(transport: SolarTransport, targetId: string, zone?: MissionZone): SolarLandingPreview {
  const solar = previewLandingRequest(targetId, zone)
  const response = JSON.parse(transport(JSON.stringify({ op: 'solarLanding', solar }))) as { ok: boolean; error?: string; value?: SolarLandingPreview }
  const value = response.value
  if (!response.ok || !value || value.bodyId !== solar.id || value.seed !== solar.seed || value.styleVersion !== solar.styleVersion || value.width !== solar.width || value.height !== solar.height || value.latitude !== solar.latitude || value.longitude !== solar.longitude || value.stepDegrees !== solar.step || !Array.isArray(value.patch) || value.patch.length !== solar.width * solar.height || !Number.isFinite(value.center?.radius) || typeof value.center.biome !== 'string' || value.patch.some(sample => !sample || !Number.isFinite(sample.radius) || typeof sample.biome !== 'string')) {
    throw new Error(response.error ?? 'Invalid Takeon landing preview')
  }
  // Never hand a rover a patch whose centre differs from its orbital sample.
  if (!hasMatchingSolarCenter(value)) {
    throw new Error('Takeon landing center does not match its surface patch')
  }
  return value
}

/** Convert the same spherical samples into the normalized DEM the rover engine accepts. */
export function landingDem(landing: SolarLandingPreview) {
  const radii = landing.patch.map(sample => sample.radius)
  const min = Math.min(...radii)
  const range = Math.max(...radii) - min
  return {
    source: `Takeon solar ${landing.bodyId}, style ${landing.styleVersion}, seed ${landing.seed}`,
    size: landing.width,
    heights: radii.map(radius => range > 0 ? (radius - min) / range : 0.5),
  }
}

/** Build matching elevation and categorical surface grids for a new field. */
export function landingTerrain(landing: SolarLandingPreview, materials: Readonly<Record<string, number>>) {
  const dem = landingDem(landing)
  const surfaceMaterials = landing.patch.map(sample => {
    const material = materials[sample.biome]
    if (!Number.isInteger(material) || material < 1 || material > 255) {
      throw new Error(`No surface material for solar biome ${sample.biome}`)
    }
    return material
  })
  return { ...dem, surfaceMaterials }
}

const landingCache = new Map<string, Promise<SolarLandingPreview>>()

export async function loadSolarTransport(): Promise<SolarTransport> {
  // Load the WASM runtime only when a surface needs it. A top-level import
  // makes every dev script that touches this module resolve the package.
  const { loadSolarRuntime } = await import('@takeon/solar-preview')
  return loadSolarRuntime({ wasmURL: '/takeon-go/solar.wasm', wasmExecURL: '/takeon-go/wasm_exec.js' })
}

/** True when the minimal solar engine build has no embedded Mars imagery. */
export function isMissingPlanetaryImagery(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes('planetary imagery is not included') || message.includes('data/planetary/')
}

// Mars is the only landable body that samples a planetary image, and the
// minimal solar wasm build omits those files. This mirrors Takeon's seeded
// sphere sampler (solar.go/solar_style.go) for Mars so previews stay stable
// and match the procedural globe without the observed MOLA relief.
const MARS_PROFILE = { temperature: -60, relief: 0.55 }

function toInt32(value: number): number { return value | 0 }

function fnv32a(text: string): number {
  let hash = 2166136261
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function hash2(x: number, y: number, seed: number): number {
  let h = seed >>> 0
  h = Math.imul(h ^ toInt32(x * 374761393), 668265263) >>> 0
  h = Math.imul(h ^ toInt32(y * 2246822519), 3266489917) >>> 0
  h ^= h >>> 15
  h = Math.imul(h, 2654435761) >>> 0
  h ^= h >>> 13
  return (h >>> 0) / 4294967296
}

function hash3(x: number, y: number, z: number, seed: number): number {
  return hash2(x, y * 31 + z * 977, ((seed >>> 0) ^ 0x9e3779b9) >>> 0)
}

function solarNoise(x: number, y: number, z: number, seed: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  const tx = smooth(x - x0), ty = smooth(y - y0), tz = smooth(z - z0)
  const a = lerp(lerp(hash3(x0, y0, z0, seed), hash3(x0 + 1, y0, z0, seed), tx), lerp(hash3(x0, y0 + 1, z0, seed), hash3(x0 + 1, y0 + 1, z0, seed), tx), ty)
  const b = lerp(lerp(hash3(x0, y0, z0 + 1, seed), hash3(x0 + 1, y0, z0 + 1, seed), tx), lerp(hash3(x0, y0 + 1, z0 + 1, seed), hash3(x0 + 1, y0 + 1, z0 + 1, seed), tx), ty)
  return lerp(a, b, tz)
}

function marsSample(seed: number, bodySeed: number, latitude: number, longitude: number) {
  const lat = latitude * Math.PI / 180, lon = longitude * Math.PI / 180
  const x = Math.cos(lat) * Math.cos(lon), y = Math.sin(lat), z = Math.cos(lat) * Math.sin(lon)
  let n = 0, amp = 1, total = 0
  for (let octave = 0; octave < 4; octave++) {
    const freq = (1 << octave) * 2
    n += solarNoise(x * freq + 7, y * freq + 7, z * freq + 7, (bodySeed + octave * 101) >>> 0) * amp
    total += amp
    amp *= 0.5
  }
  n /= total
  const elevation = (n - 0.5) * MARS_PROFILE.relief
  const temperature = MARS_PROFILE.temperature - 35 * Math.abs(y) - 20 * Math.max(0, elevation)
  const biome = temperature < -70 && n > 0.62 ? 'ice' : n > 0.62 ? 'highlands' : 'red-desert'
  return { radius: Math.max(0.75, 1 + elevation * 0.42), biome }
}

/** Deterministic Mars preview used when the minimal engine omits planetary imagery. */
export function marsLandingPreview(identity: ReturnType<typeof previewLandingRequest>, orbit = false): SolarLandingPreview {
  if (identity.id !== 'mars') throw new Error('Mars fallback only supports Mars')
  const bodySeed = (identity.seed ^ fnv32a('mars')) >>> 0
  const stepDegrees = orbit ? 1.5 : identity.step
  const width = orbit ? 119 : identity.width
  const height = orbit ? 119 : identity.height
  const center = marsSample(identity.seed, bodySeed, identity.latitude, identity.longitude)
  const halfX = (width - 1) / 2, halfY = (height - 1) / 2
  const patch = Array.from({ length: width * height }, (_, index) => {
    const x = index % width, y = Math.floor(index / width)
    if (x === Math.floor(halfX) && y === Math.floor(halfY)) return { ...center }
    const latitude = identity.latitude + (y - halfY) * stepDegrees
    let longitude = identity.longitude + (x - halfX) * stepDegrees
    longitude = ((longitude + 180) % 360 + 360) % 360 - 180
    return marsSample(identity.seed, bodySeed, latitude, longitude)
  })
  return {
    bodyId: identity.id,
    seed: identity.seed,
    styleVersion: identity.styleVersion,
    latitude: identity.latitude,
    longitude: identity.longitude,
    stepDegrees,
    width,
    height,
    center: { ...center },
    patch,
  }
}

export function loadLandingPreview(targetId: string, zone?: MissionZone): Promise<SolarLandingPreview> {
  const key = `${targetId}:${missionZone(zone)}`
  let landing = landingCache.get(key)
  if (!landing) {
    landing = loadSolarTransport().then(transport => {
      try { return requestLandingPreview(transport, targetId, zone) }
      catch (error) {
        if (targetId === 'mars' && isMissingPlanetaryImagery(error)) return marsLandingPreview(previewLandingRequest(targetId, zone))
        throw error
      }
    }).catch(error => { landingCache.delete(key); throw error })
    landingCache.set(key, landing)
  }
  return landing
}
