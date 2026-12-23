import type { Player } from '@/lib/game-types'

/**
 * Community Research V1 weekly rules (SSL-934 / Landnám Community Research).
 *
 * A week starts Monday 00:00 UTC. Game research and citizen science are two
 * separately counted tracks with a quota of two distinct missions each.
 * Repeating the same mission never fills a second slot, and rejected or
 * still-pending science confirmations never count as accepted work.
 */

export type ResearchTrack = 'game' | 'science'
export type ResearchReceiptStatus = 'accepted' | 'pending' | 'rejected'

export interface ResearchRecord {
  /** Unique completion/receipt id. One mission completion has exactly one. */
  receiptId: string
  missionId: string
  missionVersion: number
  track: ResearchTrack
  completedAt: number
  /** Monday UTC date key of the week the completion belongs to. */
  weekKey: string
  status: ResearchReceiptStatus
  title?: string
  subjectId?: string
  verdict?: string
  provenance?: string
  /** Client-generated shared record id when the completion is sent to PocketBase. */
  sharedRecordId?: string
  resolvedAt?: number
  reason?: string
}

export type WeeklyMissionAvailability = 'available' | 'pilot' | 'not-open'

export interface WeeklyMissionDef {
  id: string
  version: number
  track: ResearchTrack
  title: string
  summary: string
  whyItMatters: string
  availability: WeeklyMissionAvailability
  howToStart: string
}

export const WEEKLY_QUOTA: Record<ResearchTrack, number> = { game: 2, science: 2 }

export const SITE_SURVEY_MISSION_ID = 'site-survey'
export const SUPPLY_TRAVERSE_MISSION_ID = 'supply-traverse'
export const PLANET_HUNTERS_MISSION_ID = 'planet-hunters'
export const DAILY_MINOR_PLANET_MISSION_ID = 'daily-minor-planet'

export const WEEKLY_MISSIONS: readonly WeeklyMissionDef[] = [
  {
    id: SITE_SURVEY_MISSION_ID,
    version: 1,
    track: 'game',
    title: 'Site survey',
    summary: 'Compare orbital and surface evidence, choose a survey station waypoint and record why.',
    whyItMatters: 'Good landing and outpost sites come from comparing what orbit sees with what the ground shows.',
    availability: 'not-open',
    howToStart: 'Expedition site surveys are not open yet.',
  },
  {
    id: SUPPLY_TRAVERSE_MISSION_ID,
    version: 1,
    track: 'game',
    title: 'Supply traverse',
    summary: 'Drive a payload on a rover to a candidate site and prove the route or record the hazard.',
    whyItMatters: 'A route is only proven when a real vehicle carries a real payload across the terrain.',
    availability: 'not-open',
    howToStart: 'Expedition supply traverses are not open yet.',
  },
  {
    id: PLANET_HUNTERS_MISSION_ID,
    version: 1,
    track: 'science',
    title: 'Planet Hunters',
    summary: 'Mark transit dips in real TESS light curves from your orbiting space telescope.',
    whyItMatters: 'Human review of transit shapes helps separate planet candidates from noise and eclipsing binaries.',
    availability: 'available',
    howToStart: 'Launch the Planet Hunters telescope from the Mission Board, then classify one observation.',
  },
  {
    id: DAILY_MINOR_PLANET_MISSION_ID,
    version: 1,
    track: 'science',
    title: 'Daily Minor Planet',
    summary: 'Track moving objects across real telescope image sequences.',
    whyItMatters: 'Moving-object searches find asteroids before they are lost against the background stars.',
    availability: 'pilot',
    howToStart: 'Pilot only. A verified image sequence source and acceptance protocol are still needed.',
  },
]

const DAY_MS = 86_400_000

/** Monday UTC date key of the week that contains `at`. */
export function researchWeekKey(at: number = Date.now()): string {
  const offset = (new Date(at).getUTCDay() + 6) % 7
  return new Date(at - offset * DAY_MS).toISOString().slice(0, 10)
}

export function researchWeekBounds(at: number = Date.now()): { week: string; startsAt: number; endsAt: number } {
  const week = researchWeekKey(at)
  const startsAt = Date.parse(`${week}T00:00:00.000Z`)
  return { week, startsAt, endsAt: startsAt + 7 * DAY_MS }
}

const TRACKS: readonly ResearchTrack[] = ['game', 'science']
const STATUSES: readonly ResearchReceiptStatus[] = ['accepted', 'pending', 'rejected']
const STATUS_RANK: Record<ResearchReceiptStatus, number> = { pending: 1, rejected: 2, accepted: 3 }

function isTrack(value: unknown): value is ResearchTrack {
  return typeof value === 'string' && (TRACKS as readonly string[]).includes(value)
}

function isStatus(value: unknown): value is ResearchReceiptStatus {
  return typeof value === 'string' && (STATUSES as readonly string[]).includes(value)
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

export function sanitizeResearchRecords(raw: unknown): Record<string, ResearchRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, ResearchRecord> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const item = value as Partial<ResearchRecord>
    const receiptId = optionalString(item.receiptId) ?? (key.length > 0 ? key : undefined)
    const missionId = optionalString(item.missionId)
    const completedAt = Number(item.completedAt)
    const missionVersion = Number(item.missionVersion)
    if (!receiptId || !missionId || !isTrack(item.track) || !isStatus(item.status)) continue
    if (!Number.isFinite(completedAt) || !Number.isFinite(missionVersion) || missionVersion < 1) continue
    // The week key is always derived from the completion time so a stale or
    // edited key cannot move a receipt into another week.
    const weekKey = researchWeekKey(completedAt)
    const terminal = item.status !== 'pending'
    const resolvedAt = terminal ? Number(item.resolvedAt) : Number.NaN
    const reason = terminal ? optionalString(item.reason) : undefined
    out[receiptId] = {
      receiptId,
      missionId,
      missionVersion: Math.floor(missionVersion),
      track: item.track,
      completedAt,
      weekKey,
      status: item.status,
      ...(optionalString(item.title) ? { title: item.title } : {}),
      ...(optionalString(item.subjectId) ? { subjectId: item.subjectId } : {}),
      ...(optionalString(item.verdict) ? { verdict: item.verdict } : {}),
      ...(optionalString(item.provenance) ? { provenance: item.provenance } : {}),
      ...(optionalString(item.sharedRecordId) ? { sharedRecordId: item.sharedRecordId } : {}),
      ...(Number.isFinite(resolvedAt) && resolvedAt > 0 ? { resolvedAt } : {}),
      ...(reason ? { reason } : {}),
    }
  }
  return out
}

/**
 * Receipts are append-only. Once either save shows a terminal state (accepted
 * or rejected) a stale save cannot move it back to pending, and accepted always
 * wins over rejected because the server row is the source of truth.
 */
export function mergeResearchRecords(
  local: Record<string, ResearchRecord> | undefined,
  remote: Record<string, ResearchRecord> | undefined,
): Record<string, ResearchRecord> {
  const left = sanitizeResearchRecords(local)
  const right = sanitizeResearchRecords(remote)
  const out: Record<string, ResearchRecord> = { ...right }
  for (const [id, record] of Object.entries(left)) {
    const other = out[id]
    if (!other) { out[id] = record; continue }
    const winner = STATUS_RANK[record.status] >= STATUS_RANK[other.status] ? record : other
    const completedAt = Math.min(record.completedAt, other.completedAt)
    // Only compare resolution times when both copies agree on the status; a
    // late acceptance must not inherit an earlier rejection timestamp.
    const resolvedCandidates = record.status === other.status ? [record.resolvedAt, other.resolvedAt] : [winner.resolvedAt]
    const resolved = resolvedCandidates.filter((at): at is number => typeof at === 'number' && Number.isFinite(at))
    const { resolvedAt: _resolvedAt, reason: _reason, ...base } = { ...other, ...winner }
    out[id] = {
      ...base,
      receiptId: id,
      completedAt,
      weekKey: researchWeekKey(completedAt),
      ...(resolved.length ? { resolvedAt: Math.min(...resolved) } : {}),
      ...(winner.reason ? { reason: winner.reason } : {}),
    }
  }
  return out
}

/** Insert or update one receipt. An accepted receipt can never be downgraded. */
export function upsertResearchRecord<T extends Pick<Player, 'researchRecords'>>(
  player: T,
  record: Omit<ResearchRecord, 'weekKey'> & { weekKey?: string },
): T {
  const existing = player.researchRecords?.[record.receiptId]
  const normalized: ResearchRecord = {
    ...record,
    weekKey: researchWeekKey(record.completedAt),
  }
  if (existing?.status === 'accepted' && normalized.status !== 'accepted') normalized.status = 'accepted'
  const researchRecords = mergeResearchRecords(player.researchRecords, { ...(existing ? { [existing.receiptId]: existing } : {}), [normalized.receiptId]: normalized })
  if (JSON.stringify(researchRecords) === JSON.stringify(sanitizeResearchRecords(player.researchRecords))) return player
  return { ...player, researchRecords }
}

export function setResearchReceiptStatus<T extends Pick<Player, 'researchRecords'>>(
  player: T,
  receiptId: string,
  status: ResearchReceiptStatus,
  options: { at?: number; reason?: string } = {},
): T {
  const existing = sanitizeResearchRecords(player.researchRecords)[receiptId]
  if (!existing) return player
  const nextStatus: ResearchReceiptStatus = existing.status === 'accepted' && status !== 'accepted' ? 'accepted' : status
  if (existing.status === nextStatus && (nextStatus === 'pending' || existing.resolvedAt)) return player
  const { resolvedAt: _resolvedAt, reason: _reason, ...base } = existing
  return upsertResearchRecord(player, {
    ...base,
    status: nextStatus,
    ...(nextStatus === 'pending' ? {} : { resolvedAt: options.at ?? Date.now() }),
    ...(nextStatus !== 'pending' && options.reason ? { reason: options.reason } : {}),
  })
}

export interface WeekTrackSummary {
  missionIds: string[]
  pendingMissionIds: string[]
  rejectedReceiptIds: string[]
  accepted: number
  pending: number
  quota: number
  complete: boolean
  remaining: WeeklyMissionDef[]
  catalog: WeeklyMissionDef[]
}

export interface PastResearchWeek {
  week: string
  accepted: Record<ResearchTrack, number>
  records: ResearchRecord[]
}

export type WeeklyRewardStatus = 'not-qualified' | 'blocked' | 'earned'

export interface WeeklyResearchSummary {
  week: string
  startsAt: number
  endsAt: number
  resetsAt: number
  game: WeekTrackSummary
  science: WeekTrackSummary
  qualified: boolean
  fullWeekOpen: boolean
  reward: { status: WeeklyRewardStatus; label: string; detail: string }
  blockers: string[]
  whyItMatters: string
  records: ResearchRecord[]
  pastWeeks: PastResearchWeek[]
}

const WHY_IT_MATTERS = 'Research turns your flights and telescope time into dated records. Two different game studies and two different validated citizen science missions complete a week.'

const QUICKSILVER_BLOCKER = 'Quicksilver weekly reward rules are not approved yet. No Quicksilver has been paid.'
const GAME_BLOCKER = 'Game research needs two open missions. Site survey and supply traverse are not open yet.'
const SCIENCE_BLOCKER = 'Citizen science needs two validated missions. Daily Minor Planet is a pilot and is not yet validated.'

function trackCatalog(track: ResearchTrack, missions: readonly WeeklyMissionDef[]): WeeklyMissionDef[] {
  return missions.filter(mission => mission.track === track)
}

/** Only catalogued, matching-track, supported-version missions that are validated today can fill a weekly slot. */
function countsTowardQuota(record: ResearchRecord, missions: readonly WeeklyMissionDef[]): boolean {
  const mission = missions.find(item => item.id === record.missionId)
  if (!mission || mission.track !== record.track || mission.version !== record.missionVersion) return false
  return mission.availability === 'available'
}

function trackSummary(weekRecords: ResearchRecord[], track: ResearchTrack, missions: readonly WeeklyMissionDef[]): WeekTrackSummary {
  const catalog = trackCatalog(track, missions)
  const acceptedIds: string[] = []
  const pendingIds: string[] = []
  const rejectedIds: string[] = []
  for (const record of weekRecords) {
    if (record.track !== track || !countsTowardQuota(record, missions)) continue
    if (record.status === 'accepted') {
      if (!acceptedIds.includes(record.missionId)) acceptedIds.push(record.missionId)
    } else if (record.status === 'pending') {
      if (!pendingIds.includes(record.missionId)) pendingIds.push(record.missionId)
    } else if (!rejectedIds.includes(record.receiptId)) {
      rejectedIds.push(record.receiptId)
    }
  }
  const openPending = pendingIds.filter(id => !acceptedIds.includes(id))
  const quota = WEEKLY_QUOTA[track]
  return {
    missionIds: acceptedIds,
    pendingMissionIds: openPending,
    rejectedReceiptIds: rejectedIds,
    accepted: acceptedIds.length,
    pending: openPending.length,
    quota,
    complete: acceptedIds.length >= quota,
    remaining: catalog.filter(mission => mission.availability === 'available' && !acceptedIds.includes(mission.id) && !openPending.includes(mission.id)),
    catalog,
  }
}

export function weeklyResearchSummary(
  player: Pick<Player, 'researchRecords'>,
  now: number = Date.now(),
  missions: readonly WeeklyMissionDef[] = WEEKLY_MISSIONS,
): WeeklyResearchSummary {
  const { week, startsAt, endsAt } = researchWeekBounds(now)
  const all = Object.values(sanitizeResearchRecords(player.researchRecords)).sort((a, b) => b.completedAt - a.completedAt)
  const records = all.filter(record => record.weekKey === week)
  const game = trackSummary(records, 'game', missions)
  const science = trackSummary(records, 'science', missions)
  const qualified = game.complete && science.complete
  const fullWeekOpen = game.catalog.filter(mission => mission.availability === 'available').length >= WEEKLY_QUOTA.game
    && science.catalog.filter(mission => mission.availability === 'available').length >= WEEKLY_QUOTA.science
  const blockers: string[] = []
  if (game.catalog.filter(mission => mission.availability === 'available').length < WEEKLY_QUOTA.game) blockers.push(GAME_BLOCKER)
  if (science.catalog.filter(mission => mission.availability === 'available').length < WEEKLY_QUOTA.science) blockers.push(SCIENCE_BLOCKER)
  blockers.push(QUICKSILVER_BLOCKER)
  const reward: WeeklyResearchSummary['reward'] = qualified
    ? blockers.length
      ? { status: 'blocked', label: 'Weekly quota met · reward gated', detail: blockers[0] }
      : { status: 'earned', label: 'Full weekly reward earned', detail: 'Two distinct game studies and two distinct citizen science missions accepted.' }
    : {
        status: 'not-qualified',
        label: 'Full weekly reward locked',
        detail: `Game research ${game.accepted}/${game.quota} · Citizen science ${science.accepted}/${science.quota}.`,
      }

  const pastWeeksMap = new Map<string, ResearchRecord[]>()
  for (const record of all) {
    if (record.weekKey === week) continue
    pastWeeksMap.set(record.weekKey, [...(pastWeeksMap.get(record.weekKey) ?? []), record])
  }
  const pastWeeks: PastResearchWeek[] = [...pastWeeksMap.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([pastWeek, pastRecords]) => {
      const acceptedFor = (track: ResearchTrack) => new Set(pastRecords.filter(record => record.track === track && record.status === 'accepted' && countsTowardQuota(record, missions)).map(record => record.missionId)).size
      return {
        week: pastWeek,
        accepted: { game: acceptedFor('game'), science: acceptedFor('science') },
        records: pastRecords.sort((a, b) => b.completedAt - a.completedAt),
      }
    })

  return {
    week,
    startsAt,
    endsAt,
    resetsAt: endsAt,
    game,
    science,
    qualified,
    fullWeekOpen,
    reward,
    blockers,
    whyItMatters: WHY_IT_MATTERS,
    records,
    pastWeeks,
  }
}
