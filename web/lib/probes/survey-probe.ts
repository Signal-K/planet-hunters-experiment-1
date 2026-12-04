// Survey probes: SCAN starts timed coverage, followed by shallow and deep subsurface passes.
// Downloaded passes open level 4 citizen science readings in the shared instrument console.
// Mapping cadence, baseline deposits and daily observation/classification stamps retain their existing rules.

import { agencyLevel } from '@/lib/agency/construction-translation'
import { probeSectorHours } from '@/lib/data/building-levels'
import type { Mission, Target } from '@/lib/data/types'
import type { Player } from '@/lib/game-types'
import { addStamp } from '@/lib/research/stamps'
/** Sectors across and down a body's map. */
export const PROBE_COLS = 6
export const PROBE_ROWS = 4
/** Hours the probe takes to map one sector. 24 sectors: the whole body in two days. */
export const PROBE_SECTOR_HOURS = 2
const SECTOR_MS = PROBE_SECTOR_HOURS * 3_600_000
/** Probe launch missions offered at once: the nearest bodies without one. */
const PROBE_OFFERS = 2
/** Spectrum span in nanometres: visible to short-wave infrared, as on a real reflectance spectrometer. */
export const BAND_MIN_NM = 400
export const BAND_MAX_NM = 2500

export interface ProbeReading {
  /** Level 4: the player's measured absorption wavelengths, never an automatic answer. */
  analysis?: { at: number; wavelengths: number[] }
  /** When the player's console downloaded this sector. */
  at: number
  /** Unused by the basic scan; cycle 11's scan levels record what the player marked. */
  marked: string[]
  /** What the sector holds. */
  deposits: string[]
}

export interface ProbeRecord {
  /** Archived probes remain in the save so downloaded surveys and sync merges retain their data. */
  archivedAt?: number
  /** Independent subsurface coverage; never adds to the baseline mineral reserves. */
  subsurface?: Partial<Record<2 | 3, { startedAt: number; readings: Record<string, ProbeReading> }>>
  /** null waits for SCAN; absent preserves automatic mapping on older saves. */
  scanStartedAt?: number | null
  /** Optional coverage chosen in a self-planned survey. Existing probes map all 24 sectors. */
  goalSectors?: number
  launchedAt: number
  /** Sectors downloaded to the console, keyed by sector id (`c_r`). */
  readings: Record<string, ProbeReading>
  /** SSL-792: ms per sector when launched from an upgraded control station; absent means PROBE_SECTOR_HOURS. */
  sectorMs?: number
}

export type ProbePlayer = Pick<Player, 'probes' | 'researchStamps'>

export function probeTargetForMission(missionId: string | null | undefined): string | null {
  return missionId?.startsWith(PROBE_MISSION_PREFIX) ? missionId.slice(PROBE_MISSION_PREFIX.length) : null
}

/** The bodies offered a probe now: the nearest ones (by orbit) that have none yet. */
export function probeOffers(targets: readonly Target[], player: Pick<Player, 'probes'>): Target[] {
  return probeableTargets(targets)
    .filter(target => !player.probes?.[target.id])
    .sort((a, b) => a.orbit - b.orbit || a.name.localeCompare(b.name))
    .slice(0, PROBE_OFFERS)
}

export function probeMission(target: Target, sequence: number): Mission {
  return {
    id: probeMissionId(target.id),
    title: `Detailed scan of ${target.name}`,
    brief: `Fly a scanning probe to ${target.name} and leave it in orbit. After you press SCAN, it maps ${target.archetype === 'gas-giant' ? 'the atmosphere' : 'the surface'}, one sector every ${PROBE_SECTOR_HOURS} hours, and sends its findings to your data hub.`,
    tag: 'STORY',
    difficulty: target.difficulty,
    locked: false,
    sequence,
    unlockAt: 'Build the control station',
    targetId: target.id,
    payload: { type: 'satellite', name: 'Survey probe', cargoCost: 0, instrumentId: SURVEY_PROBE_INSTRUMENT_ID },
    requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: target.orbit },
    programReward: { researchXP: 0, outcome: `Probe in orbit at ${target.name} · ready for SCAN at the Data hub` },
    payout: { francs: 0, affinity: 0 },
  }
}

/** The probe arrived: it is in orbit for good. Returns the same player when it already was. */
export function placeProbe<T extends Pick<Player, 'probes'>>(player: T, targetId: string, at: number, goalSectors?: number): T {
  if (player.probes?.[targetId]) return player
  // SSL-792: an upgraded control station launches probes that map faster. The pace is fixed at launch.
  const withLevels = player as T & Partial<Pick<Player, 'placed' | 'agencyLevels' | 'controlBuilt'>>
  const hours = agencyLevel(withLevels, 'data-hub') > 0 ? probeSectorHours(agencyLevel(withLevels, 'data-hub')) : PROBE_SECTOR_HOURS
  const base = { launchedAt: at, scanStartedAt: null, readings: {}, ...(hours === PROBE_SECTOR_HOURS ? {} : { sectorMs: hours * 3_600_000 }) }
  const record = goalSectors === undefined ? base : { ...base, goalSectors: Math.min(24, Math.max(1, Math.floor(goalSectors))) }
  return { ...player, probes: { ...(player.probes ?? {}), [targetId]: record } }
}

/** A probe may retire only after its planned surface data and any started deeper passes are downloaded. */
export function probeCanDecommission(record: ProbeRecord | undefined): boolean {
  if (!record || record.archivedAt !== undefined) return false
  const goal = scanOrder().slice(0, probeSectorGoal(record))
  const complete = (readings: Record<string, ProbeReading>) => goal.every(id => !!readings[id])
  return complete(record.readings) && ([2, 3] as const).every(level => !record.subsurface?.[level] || complete(record.subsurface[level]!.readings))
}

/** Keep the full record as an archive; the timestamp also prevents stale saves restoring it to orbit. */
export function decommissionProbe<T extends Pick<Player, 'probes'>>(player: T, targetId: string, at: number): T {
  const record = player.probes?.[targetId]
  if (!probeCanDecommission(record) || !record || !Number.isFinite(at) || at < record.launchedAt) return player
  return { ...player, probes: { ...player.probes, [targetId]: { ...record, archivedAt: at } } }
}

/** How long this probe takes per sector. */
export const sectorMsOf = (record: Pick<ProbeRecord, 'sectorMs'> | undefined) => record?.sectorMs ?? SECTOR_MS

export function probesInOrbit(player: Pick<Player, 'probes'>): string[] {
  return Object.entries(player.probes ?? {}).filter(([, record]) => record.archivedAt === undefined).map(([id]) => id)
}

export function sectorIds(): string[] {
  const out: string[] = []
  for (let r = 0; r < PROBE_ROWS; r++) for (let c = 0; c < PROBE_COLS; c++) out.push(`${c}_${r}`)
  return out
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0
  return h
}

function seeded(text: string) {
  let s = hash(text) || 1
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}

/**
 * What lies in one sector. Fixed per body and sector, so every reload and both devices agree. Most sectors
 * hold one or two of the body's minerals; a few are bare. Every mineral the body holds turns up somewhere.
 */
export function sectorDeposits(target: Pick<Target, 'id' | 'minerals'>, sectorId: string): string[] {
  const minerals = target.minerals
  if (!minerals.length) return []
  const ids = sectorIds()
  const index = ids.indexOf(sectorId)
  const r = seeded(`${target.id}:${sectorId}`)
  const roll = r()
  const out = new Set<string>()
  // Guarantee: mineral i sits in sector (i * 5 + offset) mod sectors, so none is missing from the map.
  const offset = hash(target.id) % ids.length
  minerals.forEach((mineral, i) => { if ((i * 5 + offset) % ids.length === index) out.add(mineral) })
  if (roll > 0.18) out.add(minerals[Math.floor(r() * minerals.length)])
  if (roll > 0.72 && minerals.length > 1) out.add(minerals[Math.floor(r() * minerals.length)])
  return minerals.filter(mineral => out.has(mineral))
}

/** Bands for the body's minerals, nudged apart so no two overlap on screen. */
export function bodyBands(target: Pick<Target, 'minerals'>): Array<{ mineral: string; nm: number }> {
  const bands = target.minerals.map(mineral => ({ mineral, nm: mineralBand(mineral) })).sort((a, b) => a.nm - b.nm)
  for (let i = 1; i < bands.length; i++) if (bands[i].nm - bands[i - 1].nm < 110) bands[i] = { ...bands[i], nm: Math.min(BAND_MAX_NM - 60, bands[i - 1].nm + 110) }
  return bands
}

/**
 * The reflectance spectrum the probe sends for a sector: a gently sloping continuum with an absorption dip at
 * each deposit's band, plus instrument noise. `points` samples across BAND_MIN_NM..BAND_MAX_NM, values 0..1.
 */
export function sectorSpectrum(target: Pick<Target, 'id' | 'minerals'>, sectorId: string, points = 96): number[] {
  const deposits = new Set(sectorDeposits(target, sectorId))
  const bands = bodyBands(target).filter(band => deposits.has(band.mineral))
  const r = seeded(`spectrum:${target.id}:${sectorId}`)
  const tilt = 0.08 + r() * 0.1
  return Array.from({ length: points }, (_, i) => {
    const nm = BAND_MIN_NM + ((BAND_MAX_NM - BAND_MIN_NM) * i) / (points - 1)
    let v = 0.62 + tilt * ((nm - BAND_MIN_NM) / (BAND_MAX_NM - BAND_MIN_NM)) - 0.05
    for (const band of bands) v -= 0.3 * Math.exp(-(((nm - band.nm) / 55) ** 2))
    v += (r() - 0.5) * 0.035
    return Math.max(0.05, Math.min(0.98, v))
  })
}

/** How many tonnes of a mineral a sector holds. Fixed per body and sector; scarcer minerals come in smaller seams. */
const TONNES: Record<string, [number, number]> = { common: [400, 1400], uncommon: [150, 600], rare: [20, 140], exotic: [5, 45] }

/** The order the probe maps sectors in: row by row, the way the orbit tracks across the body. */
export function scanOrder(): string[] {
  return sectorIds()
}

/** The player's first scan command starts the clock once; reopening never restarts it. */
export function startProbeScan<T extends Pick<Player, 'probes'>>(player: T, targetId: string, at: number, level: 1 | 2 | 3 = 1): T {
  const record = player.probes?.[targetId]
  if (!record || record.archivedAt !== undefined || !Number.isFinite(at) || at < record.launchedAt || level > probeScanLevel(record)) return player
  if (level === 1) {
    if (record.scanStartedAt !== null) return player
    return { ...player, probes: { ...player.probes, [targetId]: { ...record, scanStartedAt: at } } }
  }
  if (record.subsurface?.[level]) return player
  return { ...player, probes: { ...player.probes, [targetId]: { ...record, subsurface: { ...record.subsurface, [level]: { startedAt: at, readings: {} } } } } }
}

export const PROBE_SCAN_LABELS = ['Surface', 'Shallow subsurface', 'Deep subsurface', 'Citizen science'] as const

/** Each downloaded pass opens the next; the citizen science console begins only at level 4. */
export function probeScanLevel(record: ProbeRecord | undefined): 1 | 2 | 3 | 4 {
  if (!record || Object.keys(record.readings).length < probeSectorGoal(record)) return 1
  if (Object.keys(record.subsurface?.[2]?.readings ?? {}).length < probeSectorGoal(record)) return 2
  if (Object.keys(record.subsurface?.[3]?.readings ?? {}).length < probeSectorGoal(record)) return 3
  return 4
}

export function probePass(record: ProbeRecord | undefined, level: 1 | 2 | 3): ProbeRecord | undefined {
  if (!record || level === 1) return record
  const pass = record.subsurface?.[level]
  return { ...record, scanStartedAt: pass?.startedAt ?? null, readings: pass?.readings ?? {} }
}

/** Logs a player's reading once. Research uses the existing daily classification stamp. */
export function logProbeSpectrum<T extends ProbePlayer>(player: T, targetId: string, sector: string, wavelengths: number[], at: number): T {
  const record = player.probes?.[targetId]
  const reading = record?.readings[sector]
  if (!record || probeScanLevel(record) !== 4 || !reading || reading.analysis || !Number.isFinite(at) || at < reading.at) return player
  const marks = [...new Set(wavelengths.filter(nm => Number.isFinite(nm) && nm >= BAND_MIN_NM && nm <= BAND_MAX_NM).map(Math.round))].sort((a, b) => a - b)
  if (!marks.length || marks.length > 12) return player
  const probes = { ...player.probes, [targetId]: { ...record, readings: { ...record.readings, [sector]: { ...reading, analysis: { at, wavelengths: marks } } } } }
  return addStamp({ ...player, probes }, 'classification', at, 'deposit-survey')
}

export const probeSectorGoal = (record: Pick<ProbeRecord, 'goalSectors'> | undefined) => Math.max(1, Math.min(24, Math.floor(record?.goalSectors ?? 24)))

/** Sectors the probe has mapped by `now`: one every PROBE_SECTOR_HOURS since it arrived. */
export function sectorsMapped(record: Pick<ProbeRecord, 'launchedAt' | 'scanStartedAt' | 'sectorMs' | 'goalSectors'> | undefined, now: number): string[] {
  if (!record || record.scanStartedAt === null) return []
  const count = Math.max(0, Math.min(probeSectorGoal(record), Math.floor((now - (record.scanStartedAt ?? record.launchedAt)) / sectorMsOf(record))))
  return scanOrder().slice(0, count)
}

/** The sector being mapped now and when it is done, or null once the whole body is mapped. */
export function nextSector(record: Pick<ProbeRecord, 'launchedAt' | 'scanStartedAt' | 'sectorMs' | 'goalSectors'> | undefined, now: number): { sector: string; at: number } | null {
  if (!record || record.scanStartedAt === null) return null
  const done = sectorsMapped(record, now).length
  if (done >= probeSectorGoal(record)) return null
  return { sector: scanOrder()[done], at: (record.scanStartedAt ?? record.launchedAt) + (done + 1) * sectorMsOf(record) }
}

/** Mapped sectors not yet downloaded to the console. */
export function newSectors(record: ProbeRecord | undefined, now: number): string[] {
  return sectorsMapped(record, now).filter(id => !record?.readings[id])
}

/** New sectors waiting across every probe. */
export function probeSectorsWaiting(player: Pick<Player, 'probes'>, now: number): number {
  return Object.values(player.probes ?? {}).reduce((sum, record) => sum + (record.archivedAt !== undefined ? 0 : ([1, 2, 3] as const).reduce((n, level) => n + newSectors(probePass(record, level), now).length, 0)), 0)
}

/**
 * Download every newly mapped sector of every probe: the sectors go into the save and the day gets a
 * probe-observation stamp (one per day, like every stamp). Returns the same player when nothing is new.
 */
export function collectProbeData<T extends ProbePlayer>(player: T, targets: readonly Pick<Target, 'id' | 'minerals'>[], at: number): T {
  let probes = player.probes
  let changed = false
  for (const [id, record] of Object.entries(player.probes ?? {})) {
    if (record.archivedAt !== undefined) continue
    const target = targets.find(item => item.id === id)
    if (!target) continue
    let next = record
    for (const level of [1, 2, 3] as const) {
      const pass = probePass(record, level)
      const fresh = newSectors(pass, at)
      if (!fresh.length || !pass) continue
      const readings = { ...pass.readings }
      for (const sector of fresh) readings[sector] = { at, marked: [], deposits: sectorDeposits(target, sector) }
      next = level === 1 ? { ...next, readings } : { ...next, subsurface: { ...next.subsurface, [level]: { startedAt: pass.scanStartedAt!, readings } } }
      changed = true
    }
    if (next !== record) probes = { ...probes, [id]: next }
  }
  return changed ? addStamp({ ...player, probes }, 'probe-observation', at, 'deposit-survey') : player
}

export interface SurveyTotal { mineral: string; tonnes: number; sectors: number }

/** What the probe has found on a body so far: each mineral, its tonnes and how many sectors hold it. */
export function bodySurvey(target: Pick<Target, 'id' | 'minerals'>, record: Pick<ProbeRecord, 'launchedAt' | 'scanStartedAt' | 'sectorMs' | 'goalSectors'> | undefined, now: number, rarity: (mineral: string) => string | undefined = () => undefined): SurveyTotal[] {
  return surveyOf(target, sectorsMapped(record, now), rarity)
}

/** What has been downloaded to the console: the survey that clients and the free run are offered on. */
export function downloadedSurvey(target: Pick<Target, 'id' | 'minerals'>, record: Pick<ProbeRecord, 'readings'> | undefined, rarity: (mineral: string) => string | undefined = () => undefined): SurveyTotal[] {
  return surveyOf(target, Object.keys(record?.readings ?? {}), rarity)
}

/** Each mineral found in these sectors, its tonnes and how many sectors hold it, in the body's mineral order. */
export function surveyOf(target: Pick<Target, 'id' | 'minerals'>, sectors: readonly string[], rarity: (mineral: string) => string | undefined = () => undefined): SurveyTotal[] {
  const totals = new Map<string, SurveyTotal>()
  for (const sector of sectors) {
    for (const mineral of sectorDeposits(target, sector)) {
      const row = totals.get(mineral) ?? { mineral, tonnes: 0, sectors: 0 }
      row.tonnes += depositTonnes(target, sector, mineral, rarity(mineral))
      row.sectors += 1
      totals.set(mineral, row)
    }
  }
  return target.minerals.map(mineral => totals.get(mineral)).filter((row): row is SurveyTotal => !!row)
}

/** Merge two saves' probes: the earlier launch, every reading from both. */
export function mergeProbes(current: Player['probes'], remote: Player['probes']): Player['probes'] {
  const ids = new Set([...Object.keys(current ?? {}), ...Object.keys(remote ?? {})])
  if (ids.size === 0) return undefined
  return Object.fromEntries([...ids].map(id => {
    const a = current?.[id]
    const b = remote?.[id]
    if (!a || !b) return [id, (a ?? b)!]
    const sectorMs = a.sectorMs && b.sectorMs ? Math.min(a.sectorMs, b.sectorMs) : a.sectorMs ?? b.sectorMs
    // Legacy records already map from launch; a stale waiting save cannot stop a scan.
    const starts = [a, b].flatMap(rec => rec.scanStartedAt === null ? [] : [rec.scanStartedAt ?? rec.launchedAt])
    const subsurface: ProbeRecord['subsurface'] = {}
    for (const level of [2, 3] as const) {
      const left = a.subsurface?.[level], right = b.subsurface?.[level]
      if (left || right) subsurface[level] = { startedAt: Math.min(left?.startedAt ?? Infinity, right?.startedAt ?? Infinity), readings: mergeReadings(left?.readings, right?.readings) }
    }
    const archivedAt = a.archivedAt === undefined ? b.archivedAt : b.archivedAt === undefined ? a.archivedAt : Math.min(a.archivedAt, b.archivedAt)
    return [id, { ...(archivedAt !== undefined ? { archivedAt } : {}), launchedAt: Math.min(a.launchedAt, b.launchedAt), scanStartedAt: starts.length ? Math.min(...starts) : null, goalSectors: Math.max(probeSectorGoal(a), probeSectorGoal(b)), readings: mergeReadings(a.readings, b.readings), ...(Object.keys(subsurface).length ? { subsurface } : {}), ...(sectorMs ? { sectorMs } : {}) }]
  }))
}

function mergeReadings(a: Record<string, ProbeReading> = {}, b: Record<string, ProbeReading> = {}): Record<string, ProbeReading> {
  return Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(id => {
    const left = a[id], right = b[id]
    if (!left || !right) return [id, left ?? right]
    const analysis = [left.analysis, right.analysis].filter((row): row is NonNullable<ProbeReading['analysis']> => !!row).sort((x, y) => x.at - y.at)[0]
    return [id, { ...right, ...left, at: Math.min(left.at, right.at), ...(analysis ? { analysis } : {}) }]
  }))
}

const SURVEY_PROBE_INSTRUMENT_ID = 'survey-probe'

const PROBE_MISSION_PREFIX = 'probe-launch-'

function probeMissionId(targetId: string): string {
  return `${PROBE_MISSION_PREFIX}${targetId}`
}

/** Bodies a probe can survey: real planets and asteroids with minerals, not shower fields or exoplanets. */
export function probeableTargets(targets: readonly Target[]): Target[] {
  return targets.filter(target => (target.type === 'planet' || target.type === 'asteroid') && target.minerals.length > 0)
}

/** Where a mineral's absorption band sits on the spectrum, in nm. Fixed per mineral, spread across the range. */
function mineralBand(mineral: string): number {
  const span = BAND_MAX_NM - BAND_MIN_NM
  return Math.round(BAND_MIN_NM + 120 + ((hash(`band:${mineral}`) % 1000) / 1000) * (span - 240))
}

function depositTonnes(target: Pick<Target, 'id'>, sectorId: string, mineral: string, rarity = 'common'): number {
  const [lo, hi] = TONNES[rarity] ?? TONNES.common
  const r = seeded(`tonnes:${target.id}:${sectorId}:${mineral}`)
  const raw = lo + r() * (hi - lo)
  return Math.round(raw / (hi > 200 ? 10 : 1)) * (hi > 200 ? 10 : 1)
}
