import type { Player } from '@/lib/game-types'
import type { TessCandidate, TessClassification, TessVerdict, TransitRange } from '@/lib/data'
import { TRAINING_ID_PREFIX } from '@/lib/visual-fixtures'
import { LANDMARKS, TOTAL_FIELDS, fieldCentre, fieldId, formatDec, formatRa, landmarkNear, mappedCount, scanFieldIds, type Landmark, type SkyAim, type SkyMap } from '@/lib/research/sky-map'
import {
  PLANET_HUNTERS_MISSION_ID as RESEARCH_PLANET_HUNTERS_ID,
  researchWeekKey,
  sanitizeResearchRecords,
  setResearchReceiptStatus,
  upsertResearchRecord,
  type ResearchReceiptStatus,
  type ResearchRecord,
} from '@/lib/research/weekly'

/** Canonical mission identity for the standalone Planet Hunters citizen-science mission. */
export const PLANET_HUNTERS_MISSION_ID = RESEARCH_PLANET_HUNTERS_ID
export const PLANET_HUNTERS_MISSION_VERSION = 1
export const PLANET_HUNTERS_TRACK = 'science' as const
export const PLANET_HUNTERS_PROVENANCE = 'planet-hunters:tess'

export type PlanetHunterSubmitStatus = 'accepted' | 'pending' | 'rejected' | 'practice' | 'existing' | 'error'

export interface PlanetHunterSubmitResult {
  ok: boolean
  status: PlanetHunterSubmitStatus
  receiptId: string | null
  message: string
}

type TelescopePlayer = Pick<Player, 'transitSatelliteLaunchedAt' | 'deepSpaceTelescopeLaunchedAt' | 'deepSpaceTelescopeBuilt'>
type AccessPlayer = Partial<TelescopePlayer> & Pick<Player, 'firstOutpostPlacedAt'>

/** True once the player owns an orbiting space telescope (new or legacy saves). */
export function planetHuntersTelescopeOwned(player: Partial<TelescopePlayer>): boolean {
  return !!(player.transitSatelliteLaunchedAt || player.deepSpaceTelescopeLaunchedAt || player.deepSpaceTelescopeBuilt)
}

/**
 * Planet Hunters opens after the first outpost is placed. A returning player who
 * already launched a telescope keeps access even when the old outpost timestamp
 * is missing, so legacy work is never locked away.
 */
export function planetHuntersUnlocked(player: AccessPlayer): boolean {
  return !!player.firstOutpostPlacedAt || planetHuntersTelescopeOwned(player)
}

/** True while the Planet Hunters telescope launch is flying or paused on this save. */
export function planetHuntersTelescopeInFlight(player: Partial<Pick<Player, 'activeMission' | 'pausedMissionRuns'>>): boolean {
  return player.activeMission?.id === 'story-transit-telescope-launch'
    || (player.pausedMissionRuns ?? []).some(run => run.missionId === 'story-transit-telescope-launch')
}

/** True once at least one real (non-practice) TESS observation has a saved verdict. */
export function hasRealTessClassification(player: Partial<Pick<Player, 'tessClassifications'>>): boolean {
  return Object.entries(player.tessClassifications ?? {}).some(([subjectId, record]) => !!record && !isPracticeSubjectId(subjectId))
}

export interface PlanetHunterWeeklyAim {
  /** Monday UTC date key of the week the telescope is locked for. */
  week: string
  aim: SkyAim
  landmark: Landmark | null
  /** Patch name shown in the scope header and the week plate. */
  name: string
  /** Stable seed for the scene's star chart. */
  seed: string
}

/** The sky patch locked for the current Monday–UTC week, or null when this week is not aimed yet. */
export function planetHunterWeeklyAim(player: Pick<Player, 'telescopeAim'>, now: number): PlanetHunterWeeklyAim | null {
  const week = researchWeekKey(now)
  const record = player.telescopeAim?.transit
  if (!record || record.week !== week || !record.aim) return null
  const aim = record.aim
  const landmark = landmarkNear(aim, 12)
  return {
    week,
    aim,
    landmark,
    name: landmark?.name ?? `${formatRa(aim.ra)} · ${formatDec(aim.dec)}`,
    seed: landmark?.id ?? `sky-field-${fieldId(aim)}`,
  }
}

export interface PlanetHunterSector {
  landmark: Landmark
  /** True when the sky field around this sector is already on the player's lasting sky map. */
  scanned: boolean
  /** Week the sector's field was first mapped, or null when unscanned. */
  scannedWeek: string | null
  /** Fields the weekly scan covers when aimed at this sector. */
  scanTotal: number
  /** Fields in that scan patch that are not on the sky map yet. */
  scanFresh: number
}

/**
 * The charted sky sectors for the telescope aiming panel, ordered west to east
 * by right ascension. A sector counts as scanned when its own 15-degree field,
 * or a mapped field centre within 12 degrees, belongs to the landmark. Each
 * sector also previews the 3 by 3 field patch its weekly scan would map.
 */
export function planetHunterSectors(skyMap: SkyMap | undefined): PlanetHunterSector[] {
  const mapped = Object.entries(skyMap ?? {})
    .map(([id, field]) => ({ id, centre: fieldCentre(id), week: field.week }))
    .filter((entry): entry is { id: string; centre: SkyAim; week: string } => entry.centre != null)
  const mappedIds = new Set(mapped.map(entry => entry.id))
  return [...LANDMARKS]
    .sort((a, b) => a.ra - b.ra)
    .map(landmark => {
      const own = mapped.filter(entry => entry.id === fieldId(landmark))
      const near = mapped.filter(entry => landmarkNear(entry.centre, 12)?.id === landmark.id)
      const weeks = [...own, ...near].map(entry => entry.week).sort()
      const patch = scanFieldIds(landmark)
      const scanFresh = patch.filter(id => !mappedIds.has(id)).length
      return {
        landmark,
        scanned: weeks.length > 0,
        scannedWeek: weeks[0] ?? null,
        scanTotal: patch.length,
        scanFresh,
      }
    })
}

/** Whole-sky field coverage on the player's lasting sky map. */
export function planetHunterSkyCoverage(skyMap: SkyMap | undefined): { mapped: number; total: number } {
  return { mapped: mappedCount(skyMap), total: TOTAL_FIELDS }
}

export function isPracticeSubjectId(subjectId: string): boolean {
  return subjectId.startsWith(TRAINING_ID_PREFIX)
}

/** One receipt per subject: retries and multiple devices resolve to the same id. */
export function planetHuntersReceiptId(subjectId: string): string {
  return `${PLANET_HUNTERS_MISSION_ID}:v${PLANET_HUNTERS_MISSION_VERSION}:${subjectId}`
}

/** Previously classified subjects are never offered again, including after sync. */
export function planetHunterCandidates(
  candidates: TessCandidate[],
  player: Pick<Player, 'tessClassifications'>,
): TessCandidate[] {
  return candidates.filter(candidate => !player.tessClassifications?.[candidate.id])
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

/** Normalizes [x1, x2] transit marks to sorted, rounded, non-empty ranges. */
export function cleanTransitRanges(ranges: readonly TransitRange[] | undefined): TransitRange[] {
  if (!Array.isArray(ranges)) return []
  return ranges
    .map(range => {
      const a = Number(range?.x1)
      const b = Number(range?.x2)
      if (!Number.isFinite(a) || !Number.isFinite(b)) return null
      const x1 = round3(Math.min(a, b))
      const x2 = round3(Math.max(a, b))
      return x2 > x1 ? { x1, x2 } : null
    })
    .filter((range): range is TransitRange => !!range)
    .sort((a, b) => a.x1 - b.x1)
}

/**
 * subject_classifications.dip_markers is a JSON array of single x positions, so
 * each marked range is submitted as its rounded midpoint.
 */
export function dipMarkersForRanges(ranges: readonly TransitRange[] | undefined): number[] {
  return cleanTransitRanges(ranges).map(range => round3((range.x1 + range.x2) / 2))
}

export function verdictRequiresMarks(verdict: TessVerdict): boolean {
  return verdict === 'planet'
}

export function validatePlanetHunterVerdict(
  verdict: TessVerdict,
  ranges: readonly TransitRange[] | undefined,
): { ok: true; ranges: TransitRange[] } | { ok: false; error: string } {
  if (verdict !== 'planet' && verdict !== 'not_planet' && verdict !== 'unsure') {
    return { ok: false, error: 'Choose possible planet, no transit or unsure.' }
  }
  const cleaned = cleanTransitRanges(ranges)
  if (verdict === 'planet' && cleaned.length === 0) {
    return { ok: false, error: 'Mark at least one dip before answering Possible planet.' }
  }
  return { ok: true, ranges: cleaned }
}

/** Deterministic PocketBase record id (15 lowercase alphanumerics) for one user's verdict on one subject. */
export function classificationRecordId(userId: string, subjectId: string): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let out = ''
  for (const seed of [`${userId}:${subjectId}`, `${subjectId}:${userId}`]) {
    let hash = 2166136261
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i)
      hash = Math.imul(hash, 16777619)
    }
    for (let i = 0; i < 10 && out.length < 15; i += 1) {
      hash ^= hash >>> 13
      hash = Math.imul(hash, 0x5bd1e995)
      hash ^= hash >>> 15
      out += alphabet[(hash >>> 0) % alphabet.length]
    }
  }
  return out.slice(0, 15).padEnd(15, 'a')
}

/**
 * Saves the first verdict for a subject. A later verdict never replaces the
 * first one and never grants duplicate rewards.
 */
export function recordPlanetHunterClassification<T extends Pick<Player, 'tessClassifications' | 'satelliteTargetId'>>(
  player: T,
  subjectId: string,
  verdict: TessVerdict,
  ranges: readonly TransitRange[] | undefined,
  submittedAt: number,
): { player: T; first: boolean } {
  if (!subjectId || !Number.isFinite(submittedAt) || player.tessClassifications?.[subjectId]) {
    return { player, first: false }
  }
  const record: TessClassification = {
    subjectId,
    verdict,
    ranges: cleanTransitRanges(ranges),
    submittedAt,
  }
  return {
    player: {
      ...player,
      tessClassifications: { ...(player.tessClassifications ?? {}), [subjectId]: record },
      ...(player.satelliteTargetId === subjectId ? { satelliteTargetId: null } : {}),
    },
    first: true,
  }
}

/** Adds the pending research receipt for a real (non-practice) Planet Hunters verdict. */
export function addPlanetHunterReceipt<T extends Pick<Player, 'researchRecords'>>(
  player: T,
  input: { subjectId: string; verdict: TessVerdict; completedAt: number; sharedRecordId?: string | null },
): { player: T; receiptId: string } {
  const receiptId = planetHuntersReceiptId(input.subjectId)
  const record: ResearchRecord = {
    receiptId,
    missionId: PLANET_HUNTERS_MISSION_ID,
    missionVersion: PLANET_HUNTERS_MISSION_VERSION,
    track: PLANET_HUNTERS_TRACK,
    completedAt: input.completedAt,
    weekKey: researchWeekKey(input.completedAt),
    status: 'pending',
    title: 'Planet Hunters',
    subjectId: input.subjectId,
    verdict: input.verdict,
    provenance: PLANET_HUNTERS_PROVENANCE,
    ...(input.sharedRecordId ? { sharedRecordId: input.sharedRecordId } : {}),
  }
  return { player: upsertResearchRecord(player, record), receiptId }
}

export function planetHunterReceipt(
  player: Pick<Player, 'researchRecords'>,
  subjectId: string,
): ResearchRecord | null {
  return sanitizeResearchRecords(player.researchRecords)[planetHuntersReceiptId(subjectId)] ?? null
}

/** True while any real Planet Hunters verdict is waiting for shared-pipeline confirmation. */
export function hasPendingPlanetHunterReceipts(player: Pick<Player, 'researchRecords'>): boolean {
  return Object.values(sanitizeResearchRecords(player.researchRecords)).some(record =>
    record.missionId === PLANET_HUNTERS_MISSION_ID && record.status === 'pending' && !!record.subjectId && !isPracticeSubjectId(record.subjectId))
}

/** True while any real Planet Hunters verdict is pending or rejected and may still settle. */
export function hasUnsettledPlanetHunterReceipts(player: Pick<Player, 'researchRecords'>): boolean {
  return Object.values(sanitizeResearchRecords(player.researchRecords)).some(record =>
    record.missionId === PLANET_HUNTERS_MISSION_ID && record.status !== 'accepted' && !!record.subjectId && !isPracticeSubjectId(record.subjectId))
}

/** Moves one Planet Hunters receipt to a new status; accepted can never be downgraded. */
export function setPlanetHunterReceiptStatus<T extends Pick<Player, 'researchRecords'>>(
  player: T,
  subjectId: string,
  status: ResearchReceiptStatus,
  options: { at?: number; reason?: string } = {},
): T {
  return setResearchReceiptStatus(player, planetHuntersReceiptId(subjectId), status, options)
}

/**
 * Reconciles Planet Hunters receipts against the shared pipeline:
 * - the user's own server row exists -> accepted (including late acceptance
 *   of a receipt that was previously rejected on another device)
 * - a pending receipt with no row yet whose write is still queued -> pending
 * - a pending receipt with no row and nothing queued -> rejected
 * Accepted receipts are final and never downgraded; a rejected receipt only
 * moves back up to accepted when its shared row appears.
 */
export function reconcilePlanetHunterReceipts<T extends Pick<Player, 'researchRecords'>>(
  player: T,
  options: { acceptedSubjects: ReadonlySet<string>; queuedSubjects: ReadonlySet<string>; now?: number },
): T {
  const now = options.now ?? Date.now()
  let next = player
  for (const record of Object.values(sanitizeResearchRecords(player.researchRecords))) {
    if (record.missionId !== PLANET_HUNTERS_MISSION_ID || record.status === 'accepted' || !record.subjectId) continue
    if (isPracticeSubjectId(record.subjectId)) continue
    if (options.acceptedSubjects.has(record.subjectId)) {
      next = setPlanetHunterReceiptStatus(next, record.subjectId, 'accepted', { at: now })
    } else if (record.status === 'pending' && !options.queuedSubjects.has(record.subjectId)) {
      next = setPlanetHunterReceiptStatus(next, record.subjectId, 'rejected', {
        at: now,
        reason: 'The shared pipeline did not accept this observation.',
      })
    }
  }
  return next
}

function hashString(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function seededNoise(seed: number, index: number): number {
  let h = seed ^ Math.imul(index + 1, 0x374b9eb9)
  h ^= h >>> 16
  h = Math.imul(h, 0x2205c0b1)
  h ^= h >>> 15
  h = Math.imul(h, 0x846ca68b)
  h ^= h >>> 16
  return (h >>> 0) / 0xffffffff - 0.5
}

/**
 * Deterministic synthetic light curve for practice and dev fixtures only.
 * Never sent to the shared pipeline and never given science credit.
 */
export function syntheticLightcurve(
  seedText: string,
  options: { days?: number; pointCount?: number; periodDays?: number; transitEpoch?: number; depthPpm?: number } = {},
): NonNullable<TessCandidate['lightcurvePoints']> {
  const days = options.days ?? 27
  const pointCount = options.pointCount ?? 270
  const period = Math.max(0.5, options.periodDays ?? 4.38)
  const epoch = options.transitEpoch ?? 0.72
  const depth = (options.depthPpm ?? 910) / 1_000_000
  const halfWidth = Math.min(period * 0.18, 0.09)
  const seed = hashString(seedText)
  const points: NonNullable<TessCandidate['lightcurvePoints']> = []
  for (let i = 0; i < pointCount; i += 1) {
    const x = (i / (pointCount - 1)) * days
    let y = 1 + seededNoise(seed, i) * 0.00018
    const phase = ((x - epoch) % period + period) % period
    const distance = Math.min(phase, period - phase)
    if (distance < halfWidth) {
      const shape = Math.cos((distance / halfWidth) * (Math.PI / 2)) ** 2
      y -= depth * shape
    }
    points.push({ x: round3(x), y: Number(y.toFixed(6)) })
  }
  return points
}
