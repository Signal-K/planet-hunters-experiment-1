import type { Catalog } from '@/lib/catalog'
import type { Mission } from '@/lib/data/types'
import type { Player } from '@/lib/game-types'
import {
  RESOURCE_FOCUS_MISSION_ID,
  SELF_DIRECTED_MINING_MISSION_ID,
} from '@/lib/data/missions'
import {
  ATLAS_ORIONIDS_CHECKIN,
  WORLD_SPACE_WEEK_PLAYER_LINKS,
  getSkyEvent,
  isOrionidsPeakNight,
  orionidsCountdown,
  orionidsLocalStartMs,
  type PlayerBadge,
} from '@/lib/data/sky-events'
import { SELF_DIRECTED_START_MISSIONS_DONE } from '@/lib/data/mission-generator'
import { SPACETOBER_PEAK_BADGE, SPACETOBER_WEEK_BADGE, type OrionidsFind } from '@/lib/orionids/finds'
import { chainInstrument, chainRecordings, chainStage, getShowerChain, type TwoStepChain } from '@/lib/orionids/chain'
import { showerPreset } from '@/lib/data/showers'
import { agencyRocket, agencyTargets } from '@/lib/rockets'
import { compatibleTargetsFor } from '@/lib/data/targets'
import { rocketConfigForModel } from '@/lib/data/rockets'
import { asLoadout } from '@/lib/launchpad/rocketBuilder'
import { landerPartId, stagedLoadout, vehicleReadiness } from '@/lib/launchpad/vehicle'
import { isOwnProgramMission } from '@/lib/data/mission-primers'
import { formatCurrency } from '@/lib/format'
import { hasFlybyMission, missionLocationGate } from '@/lib/mission-order'
import { WSW_EVENT_IDS, WSW_RANGE_LABEL, isWorldSpaceWeekUpcoming, wswBanner, wswChipsForMission } from '@/lib/wsw'
import { TRANSIT_TELESCOPE_MISSION_ID } from '@/lib/runtimeCatalog'
import { planetHuntersTelescopeOwned } from '@/lib/planet-hunters'

export type ProgramStepState = 'done' | 'current' | 'available' | 'locked'
export type ProgramStepKind = 'instrument' | 'mining' | 'prospecting' | 'focus'

export interface ProgramStep {
  id: string
  title: string
  detail: string
  brief?: string
  /** Shown on a locked step. Comes from the mission's unlockAt, or an existing gate. */
  lockLine: string | null
  state: ProgramStepState
  kind: ProgramStepKind
  /** How far the player is toward the gate on a locked step (for example guided missions flown). */
  progress: { have: number; need: number; label: string } | null
}

export type SkyBoardStatus = 'upcoming' | 'live' | 'ended'

export interface SkyBoardCard {
  id: string
  name: string
  status: SkyBoardStatus
  countdownLabel: string | null
  earnedTier: 'gold' | 'silver' | null
  blurb: string
  actionLabel: string
  paused?: boolean
  rewardLabel: string
  /** SSL-831: a chained shower's missions, in order, so the card says which one is next. */
  steps?: Array<{ label: string; state: 'done' | 'next' | 'todo' }>
}

export interface SpacetoberStep {
  id: 'world-space-week' | 'orionids-peak'
  name: string
  when: string
  status: string
  tier: 'gold' | 'silver' | null
}

export interface SpacetoberStrip {
  title: 'Spacetober'
  detail: string
  steps: SpacetoberStep[]
  links: ReadonlyArray<{ label: string; href: string }>
  vouchers: Array<{ subjectId: string; name: string; tier: 'gold' | 'silver' }>
  mastery: number
}

export interface EventsBoard {
  orionids: SkyBoardCard
  wsw: SkyBoardCard[]
  spacetober: SpacetoberStrip
  /** Red dot: an event is live or still upcoming. */
  attention: boolean
  groups: Array<{ status: SkyBoardStatus; title: string; cards: SkyBoardCard[] }>
}

const WSW_CARD_ORDER = ['draconids-2026', 'saturn-night-2026', 'rocket-revolution-2026', 'new-moon-hunt-2026-10']

function missionById(catalog: Catalog, id: string): Mission | undefined {
  return catalog.missions.find(mission => mission.id === id)
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

/** Progress toward a Free Operations gate: the guided missions flown so far. */
function gateProgress(step: Omit<ProgramStep, 'progress'> & { progress?: ProgramStep['progress'] }, player: Player): ProgramStep['progress'] {
  if (step.state !== 'locked' || !step.lockLine || !/free operations/i.test(step.lockLine)) return null
  return {
    have: Math.min(player.missionsDone, SELF_DIRECTED_START_MISSIONS_DONE),
    need: SELF_DIRECTED_START_MISSIONS_DONE,
    label: 'Guided missions flown',
  }
}

/**
 * Own-program chain for the Program tab. Instruments stay in progression order. The first step that can be started is
 * current; later open steps stay available. Repeatable mining is never current.
 */
export function programChain(catalog: Catalog, player: Player, now = Date.now()): ProgramStep[] {
  const free = !!player.explorationUnlocked
  const steps: Array<Omit<ProgramStep, 'progress'> & { progress?: ProgramStep['progress'] }> = []

  for (const mission of catalog.missions.filter(item => item.id.startsWith('flyby-') || item.id.startsWith('orbiter-') || item.id.startsWith('lander-'))) {
    const completed = player.completedMissions?.some(record => record.id === mission.id && !record.failed) ?? false
    const reachable = agencyTargets(mission, catalog, player).length > 0
    const target = catalog.targets.find(item => item.id === mission.targetId)
    const locationGate = missionLocationGate(player, mission, mission.targetId, hasFlybyMission(catalog, mission.targetId), target?.name)
    const gateLine = completed ? null
      : locationGate?.line
      ?? (reachable ? null : 'Requires a rocket that can reach this location')
    steps.push({
      id: mission.id, title: mission.title, detail: mission.programReward?.outcome ?? mission.brief,
      brief: mission.brief, lockLine: gateLine,
      state: completed ? 'done' : gateLine ? 'locked' : 'available', kind: 'instrument',
    })
  }

  // SSL-934: once an outpost is placed, offer the Planet Hunters telescope launch
  // until the agency owns a telescope (or already has that flight in progress).
  const transitTelescope = missionById(catalog, TRANSIT_TELESCOPE_MISSION_ID)
  const telescopeFlightOpen = player.activeMission?.id === TRANSIT_TELESCOPE_MISSION_ID
    || (player.pausedMissionRuns ?? []).some(run => run.missionId === TRANSIT_TELESCOPE_MISSION_ID)
  if (transitTelescope && player.firstOutpostPlacedAt && !planetHuntersTelescopeOwned(player) && !telescopeFlightOpen) {
    steps.push({
      id: transitTelescope.id,
      title: transitTelescope.title,
      detail: transitTelescope.programReward?.outcome ?? transitTelescope.brief,
      brief: transitTelescope.brief,
      lockLine: free ? null : (transitTelescope.unlockAt ?? 'Build an outpost'),
      state: free ? 'available' : 'locked',
      kind: 'instrument',
    })
  }

  const prospecting = missionById(catalog, 'self-directed-prospecting')
  if (prospecting) {
    steps.push({
      id: prospecting.id,
      title: prospecting.title,
      detail: prospecting.brief,
      brief: prospecting.brief,
      lockLine: free ? null : (prospecting.unlockAt ?? 'Reach Free Operations'),
      state: free ? 'available' : 'locked',
      kind: 'prospecting',
    })
  }

  const mining = missionById(catalog, SELF_DIRECTED_MINING_MISSION_ID)
  steps.push({
    id: SELF_DIRECTED_MINING_MISSION_ID,
    title: mining?.title ?? 'Self-Directed Mining Run',
    detail: mining?.brief ?? 'No client, no daily limit. Mine what looks valuable and sell the haul yourself.',
    brief: mining?.brief,
    lockLine: free ? null : (mining?.unlockAt ?? 'Reach Free Operations'),
    state: free ? 'available' : 'locked',
    kind: 'mining',
  })

  const focus = missionById(catalog, RESOURCE_FOCUS_MISSION_ID)
  if (focus) {
    steps.push({
      id: focus.id,
      title: focus.title,
    detail: focus.brief,
    brief: focus.brief,
      lockLine: null,
      state: 'available',
      kind: 'focus',
    })
  }

  let marked = false
  return steps.map(raw => {
    const step = { ...raw, progress: raw.progress ?? gateProgress(raw, player) }
    if (step.state !== 'available' || step.kind === 'mining' || step.kind === 'prospecting' || step.kind === 'focus') return step
    if (marked) return step
    marked = true
    return { ...step, state: 'current' as const }
  })
}

/**
 * Player-facing Storylines list. Locked future flights stay in the catalog and
 * in progression history, but the menu only lists steps the player can act on
 * now (plus self-directed flights once Free Operations is open). Steps appear
 * as soon as their gate in `programChain` opens, so the list grows with the
 * player instead of showing every locked flight in the system.
 */
export function visibleStorylineSteps(
  steps: ProgramStep[],
  options: { freeOperations: boolean },
): ProgramStep[] {
  return steps.filter(step => {
    if (step.state === 'done' || step.state === 'locked') return false
    return options.freeOperations || step.kind === 'instrument'
  })
}

function skyStatus(start: number, end: number, now: number): SkyBoardStatus {
  if (now < start) return 'upcoming'
  if (now < end) return 'live'
  return 'ended'
}

function countdownLabel(now: number): string {
  const { days, hours } = orionidsCountdown(now)
  return `${plural(days, 'day')} ${plural(hours, 'hour')} to start`
}

function eventActionLabel(status: SkyBoardStatus): string {
  if (status === 'ended') return 'PLAY FOR SILVER'
  if (status === 'live') return 'PARTICIPATE'
  return 'PREPARE'
}

function eventRewardLabel(status: SkyBoardStatus, earnedTier: SkyBoardCard['earnedTier']): string {
  if (earnedTier) return `${earnedTier.toUpperCase()} BADGE EARNED`
  return status === 'ended' ? 'REPLAY REWARD · SILVER BADGE' : 'EVENT REWARD · GOLD BADGE'
}

function peakStepStatus(now: number): string {
  const start = new Date(2026, 9, 21, 18, 0, 0, 0).getTime()
  const end = new Date(2026, 9, 22, 6, 0, 0, 0).getTime()
  if (now < start) return 'upcoming'
  if (now < end || isOrionidsPeakNight(now)) return 'peak night'
  return 'passed'
}

function peakLabel(eventId: string): string {
  const peak = showerPreset(eventId)?.peakUtc
  if (!peak) return 'on now'
  return `peak on ${new Date(peak).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`
}

/** SSL-831: a chained shower's card names the next mission and starts it. */
function chainCard(chain: TwoStepChain, name: string, status: SkyBoardStatus, earnedTier: SkyBoardCard['earnedTier'], player: Pick<Player, 'showerChains' | 'radioMeteorClassifications'>): SkyBoardCard {
  const stage = chainStage(player, chain.eventId)
  const callsign = chainInstrument(chain).callsign
  const checked = Math.min(chain.radioTarget, chainRecordings(player, chain))
  const state = (i: number): 'done' | 'next' | 'todo' => (i < stage ? 'done' : i === stage ? 'next' : 'todo')
  return {
    id: chain.eventId,
    name,
    status,
    countdownLabel: null,
    earnedTier,
    blurb: `${name} ${peakLabel(chain.eventId)}. The radio confirmation is paused; your progress is saved.`,
    paused: stage >= 1,
    actionLabel: stage === 0 ? (status === 'ended' ? 'SHOWER ENDED' : 'FLY THE SHOWER RUN') : 'RADIO CONFIRMATION PAUSED',
    rewardLabel: earnedTier ? eventRewardLabel(status, earnedTier) : status === 'ended' ? 'REPLAY REWARD · SILVER BADGE' : 'TWO MISSIONS · GOLD BADGE',
    steps: [
      { label: 'Shower run · catch 20 fragments', state: state(0) },
      { label: stage === 1 ? `${callsign} · ${checked} of ${chain.radioTarget} recordings checked` : `${callsign} · check ${chain.radioTarget} recordings`, state: state(1) },
    ],
  }
}

/** Orionids hero plus the World Space Week cards. Orionids is not a WSW event. */
export function eventsBoard(
  now: number,
  badges: Record<string, PlayerBadge> | undefined,
  orionidsNow = now,
  finds?: Record<string, OrionidsFind>,
  mastery = 0,
  orionidsEventStage = 0,
  /** False once the Orionids have ended and this player cannot replay them: the card points to the research archive. */
  orionidsReplayOpen = true,
  /** SSL-831: where the player is in each chained shower (Leonids). */
  chainPlayer: Pick<Player, 'showerChains' | 'radioMeteorClassifications'> = {},
): EventsBoard {
  const orionids = getSkyEvent('orionids-2026')
  const start = orionidsLocalStartMs()
  const end = orionids ? Date.parse(orionids.endUtc) : start
  const status = skyStatus(start, end, orionidsNow)
  const earned = badges?.['orionids-2026']?.tier ?? null
  const archiveLocked = status === 'ended' && !orionidsReplayOpen && orionidsEventStage < 1
  const orionidsCard: SkyBoardCard = {
    id: 'orionids-2026',
    name: orionids?.name ?? 'Orionids',
    status,
    countdownLabel: status === 'upcoming' ? countdownLabel(orionidsNow) : null,
    earnedTier: earned === 'gold' || earned === 'silver' ? earned : null,
    blurb: "Fly into Orion's meteor pattern, catch fragments, and mine any minerals you want while you are there.",
    paused: orionidsEventStage >= 1,
    actionLabel: orionidsEventStage >= 1 ? 'RADIO CONFIRMATION PAUSED' : archiveLocked ? 'ARCHIVE UNAVAILABLE' : eventActionLabel(status),
    rewardLabel: archiveLocked ? 'Archive access is not available yet'
      : orionidsEventStage >= 1 ? eventRewardLabel(status, earned)
      : status === 'live' ? 'Shower run · catch and contribute fragments' : eventRewardLabel(status, earned),
  }
  const order = [
    ...WSW_CARD_ORDER.filter(id => (WSW_EVENT_IDS as readonly string[]).includes(id)),
    ...WSW_EVENT_IDS.filter(id => !WSW_CARD_ORDER.includes(id)),
  ]
  const wsw = order.map(id => {
    const event = getSkyEvent(id)
    const eventStart = event ? Date.parse(event.startUtc) : now
    const eventEnd = event ? Date.parse(event.endUtc) : now
    const eventStatus = skyStatus(eventStart, eventEnd, now)
    const tier = badges?.[id]?.tier
    const earnedTier = tier === 'gold' || tier === 'silver' ? tier : null
    return {
      id,
      name: event?.name ?? id,
      status: eventStatus,
      countdownLabel: eventStatus === 'upcoming' ? null : null,
      earnedTier,
      blurb: '',
      actionLabel: id === 'saturn-night-2026' || id === 'new-moon-hunt-2026-10' ? 'SCIENCE MISSION PAUSED' : eventActionLabel(eventStatus),
      paused: id === 'saturn-night-2026' || id === 'new-moon-hunt-2026-10',
      rewardLabel: eventRewardLabel(eventStatus, earnedTier),
    }
  })
  const queued = ['leonids-2026', 'geminids-2026'].map(id => {
    const event = getSkyEvent(id)
    const eventStart = event ? Date.parse(event.startUtc) : now
    const eventEnd = event ? Date.parse(event.endUtc) : now
    const eventStatus = skyStatus(eventStart, eventEnd, now)
    const tier = badges?.[id]?.tier
    const earnedTier = tier === 'gold' || tier === 'silver' ? tier : null
    const chain = getShowerChain(id)
    if (chain && eventStatus !== 'upcoming') return chainCard(chain, event?.name ?? id, eventStatus, earnedTier, chainPlayer)
    return {
      id,
      name: event?.name ?? id,
      status: eventStatus,
      countdownLabel: null,
      earnedTier,
      blurb: eventStatus === 'upcoming' ? 'Queued. The same shower opens on its dates.' : 'Launch through the shower. Fragments take no cargo.',
      actionLabel: eventActionLabel(eventStatus),
      rewardLabel: eventRewardLabel(eventStatus, earnedTier),
    }
  })
  const attention = orionidsCard.status !== 'ended' || wsw.some(card => card.status === 'live' || card.status === 'upcoming') || queued.some(card => card.status === 'live' || card.status === 'upcoming')
  const all = [orionidsCard, ...wsw, ...queued]
  const groups: EventsBoard['groups'] = ([['live', 'Live now'], ['upcoming', 'Upcoming'], ['ended', 'Past events']] as const)
    .map(([groupStatus, title]) => ({ status: groupStatus, title, cards: all.filter(card => card.status === groupStatus) }))
    .filter(group => group.cards.length > 0)
  return { orionids: orionidsCard, wsw, spacetober: spacetoberStrip(orionidsNow, badges, finds, mastery), attention, groups }
}

export interface BlockedBoardOffer {
  mission: Mission
  targetIds: string[]
  reason: string
}

/**
 * Client offers in today's catalogue that have a real destination but fail the
 * launch check with the player's current rocket. The board shows them with the
 * missing requirement instead of hiding them, so no storyline disappears.
 */
export function blockedBoardOffers(
  catalog: Catalog,
  player: Player,
  shownMissionIds: Iterable<string>,
): BlockedBoardOffer[] {
  const shown = new Set(shownMissionIds)
  const completed = new Set(player.dailyClientPool?.completedIds ?? [])
  const pool = player.dailyClientPool?.missions ?? []
  const offers = [...pool, ...catalog.missions]
  const seen = new Set<string>()
  const blocked: BlockedBoardOffer[] = []
  for (const mission of offers) {
    if (seen.has(mission.id) || shown.has(mission.id) || completed.has(mission.id) || mission.locked) continue
    seen.add(mission.id)
    if (!mission.client || isOwnProgramMission(mission) || !catalog.clients[mission.client]) continue
    if (!player.explorationUnlocked && mission.sequence !== player.missionsDone + 1) continue
    const nominalTargets = compatibleTargetsFor(mission, catalog.targets)
    if (nominalTargets.length === 0) continue
    // Only offers the launch check rejects belong here; feasible ones are cards.
    if (agencyTargets(mission, catalog, player).length > 0) continue
    const rocket = agencyRocket(player)
    const nearest = [...nominalTargets].sort((a, b) => a.orbit - b.orbit)[0]
    const assigned = rocketConfigForModel(rocket)
    if (mission.payload?.type === 'rover') assigned.drill = 'cargo-module-t1'
    const staged = player.stagedRockets?.find(vehicle => vehicle.missionId === mission.id && vehicle.targetId === nearest.id)
    const loadout = staged ? stagedLoadout(staged, player) : asLoadout(player.shipCustomizerParts)
    const readiness = vehicleReadiness({
      mission, target: nearest,
      vehicle: { rocket: staged?.rocket ?? assigned, loadout, landerFitted: !!landerPartId(loadout) },
      player, catalog,
    })
    const reasons: string[] = readiness.holds.map(hold => {
      if (hold.kind === 'cargo') return `needs ${hold.need} U cargo (${rocket.name} holds ${hold.have} U)`
      if (hold.kind === 'orbit') return `needs orbit ${hold.need} (${rocket.name} reaches orbit ${hold.have})`
      if (hold.kind === 'drill') return `needs a T${hold.need} drill (${rocket.name} has T${hold.have})`
      return `needs Launchpad level ${hold.need} (yours is level ${hold.have})`
    })
    if (reasons.length === 0 && readiness.problems.length > 0) reasons.push(readiness.problems[0])
    if (mission.jointProject && player.francs < mission.jointProject.playerCost) reasons.push(`needs ${formatCurrency(mission.jointProject.playerCost)} co-funding`)
    blocked.push({
      mission,
      targetIds: nominalTargets.map(target => target.id),
      reason: reasons.length > 0
        ? `This contract ${reasons.join('; ')}.`
        : 'No available rocket fits this contract yet.',
    })
  }
  return blocked.sort((a, b) => (a.mission.sequence ?? 0) - (b.mission.sequence ?? 0) || a.mission.title.localeCompare(b.mission.title))
}

/** Compact WSW mark for a contract card. Hidden when the mission earns no WSW chip. */
export function contractWswMark(
  mission: Pick<Mission, 'payload' | 'construction'>,
  badges: Record<string, PlayerBadge> | undefined,
  now: number,
): { label: string; title: string } | null {
  const chips = wswChipsForMission(mission, badges, now)
  if (chips.length === 0) return null
  const banner = wswBanner(badges, now)
  return {
    label: `WSW ${banner.earned}/${banner.total}`,
    title: chips.map(chip => chip.label).join(' · '),
  }
}

function spacetoberStrip(
  now: number,
  badges: Record<string, PlayerBadge> | undefined,
  finds: Record<string, OrionidsFind> | undefined,
  mastery = 0,
): SpacetoberStrip {
  const week = badges?.[SPACETOBER_WEEK_BADGE]
  const peak = badges?.[SPACETOBER_PEAK_BADGE]
  const weekTier = week?.tier === 'gold' || week?.tier === 'silver' ? week.tier : null
  const peakTier = peak?.tier === 'gold' || peak?.tier === 'silver' ? peak.tier : null
  return {
    title: 'Spacetober',
    detail: 'World Space Week, then the Orionids peak.',
    steps: [
      {
        id: 'world-space-week',
        name: 'World Space Week',
        when: WSW_RANGE_LABEL,
        status: wswBanner(badges, now).live ? 'live' : isWorldSpaceWeekUpcoming(now) ? 'upcoming' : 'ended',
        tier: weekTier,
      },
      {
        id: 'orionids-peak',
        name: 'Orionids peak',
        when: '21 Oct 18:00 – 22 Oct 06:00',
        status: peakStepStatus(now),
        tier: peakTier,
      },
    ],
    links: [...WORLD_SPACE_WEEK_PLAYER_LINKS, ATLAS_ORIONIDS_CHECKIN],
    vouchers: Object.values(finds ?? {}).map(find => ({ subjectId: find.subjectId, name: find.name, tier: find.tier })),
    mastery,
  }
}
