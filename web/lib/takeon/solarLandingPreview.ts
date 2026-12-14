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

export function loadLandingPreview(targetId: string, zone?: MissionZone): Promise<SolarLandingPreview> {
  const key = `${targetId}:${missionZone(zone)}`
  let landing = landingCache.get(key)
  if (!landing) {
    landing = loadSolarTransport().then(transport => requestLandingPreview(transport, targetId, zone)).catch(error => { landingCache.delete(key); throw error })
    landingCache.set(key, landing)
  }
  return landing
}
