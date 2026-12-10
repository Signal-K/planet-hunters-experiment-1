import { agencyTargets } from '@/lib/rockets'
import { useState } from 'react'
import { feasibleTargetsFor, SELF_DIRECTED_START_MISSIONS_DONE, isMissionBoardMission, tutorialClientMissionOptions } from '@/lib/data'
import type { Catalog } from '@/lib/catalog'
import { formatCurrency } from '@/lib/format'
import type { Player } from '@/lib/game-types'
import { filterMissionsForSceneScope } from '@/lib/scene-scope'
import type { SceneScope } from '@/lib/scene-scope'
import { SCENE_NAMES } from '@/lib/ui-strings'
import { isTutorialMissionInProgress } from '@/lib/mission-flow'

export interface MissionRelayCardModel {
  mission: Catalog['missions'][number]
  client: Catalog['clients'][string] | null
  targetCount: number
  targetIds: string[]
  displayPayout: number
  unlocked: boolean
  isStoryMission: boolean
  cardState: 'locked' | 'available'
  lockedDetail: string | undefined
  routeLabel: string | undefined
}

export interface UseMissionRelayModelsArgs {
  catalog: Catalog
  missionsDone: number
  explorationUnlocked: boolean
  francs?: number
  player?: Player
  sceneScope?: SceneScope
}

export function mergeExplorationClientOffers(poolMissions: MissionRelayCardModel['mission'][], catalogMissions: MissionRelayCardModel['mission'][]): MissionRelayCardModel['mission'][] {
  const candidates = [...poolMissions, ...catalogMissions.filter(m =>
    !(m.client && m.id.startsWith('self-directed-'))
    // The daily pool replaced these fixed opening requests. Keep other
    // authored/static jobs, but don't resurrect the old starter cards on top
    // of today's client offers after Exploration unlocks.
    && !/^generated-s1-(?:starter-bulk|volatile-bulk)-/.test(m.id),
  )]

  // Legacy saves can hold both the pool copy and an otherwise identical
  // static row under different IDs. Only collapse exact job matches.
  const seenContracts = new Set<string>()
  return candidates.filter(mission => {
    const contractKey = JSON.stringify([
      mission.client ?? '', mission.tag, mission.targetId ?? '', mission.deliveryTargetId ?? '',
      mission.payload?.type ?? '', mission.payload?.name ?? '', mission.title, mission.brief,
      Object.entries(mission.requires.minerals).sort(([a], [b]) => a.localeCompare(b)),
      mission.construction?.structureKind ?? '',
      mission.payout.francs, mission.payout.affinity,
    ])
    if (seenContracts.has(contractKey)) return false
    seenContracts.add(contractKey)
    return true
  })
}

/** Shared business logic behind the client-relay contract picker — the pure
 * data half of what used to live only in MissionBoardScreen.tsx. Reused by
 * the standalone Mission Dispatch route and by Launchpad's embedded contract
 * view (KES-343) so both stay behaviorally identical instead of drifting. */
export function useMissionRelayModels({
  catalog,
  missionsDone,
  explorationUnlocked,
  francs,
  player,
  sceneScope = { kind: 'earth-base', id: 'earth-base', label: SCENE_NAMES.base },
}: UseMissionRelayModelsArgs) {
  const { missions: MISSIONS, clients: CLIENTS, targets, parts } = catalog
  const [previewId, setPreviewId] = useState<string | null>(null)
  const sequence = missionsDone + 1
  // Tutorial runs are deliberately single-threaded: finish the authored
  // mission before accepting another contract. Exploration remains repeatable;
  // completing a run clears activeMission and exposes the next request.
  const tutorialMissionInProgress = isTutorialMissionInProgress(explorationUnlocked, !!player?.activeMission)
  const missionStartBlockedLabel = 'Finish current mission'

  // Exploration lists the player's daily client pool (SSL-570): new contracts each day, more clients as missions are
  // flown. The fixed generated client runs it replaces are left out; own runs, instruments and story steps stay.
  // Contracts finished today leave the board until tomorrow.
  const pool = explorationUnlocked ? player?.dailyClientPool : undefined
  const poolMissions = pool ? pool.missions.filter(m => !pool.completedIds.includes(m.id)) : []
  const boardMissions = pool ? mergeExplorationClientOffers(poolMissions, MISSIONS) : MISSIONS
  const rawAvailable = boardMissions.filter(m => {
    if (!isMissionBoardMission(m, explorationUnlocked)) return false
    if (m.client && !CLIENTS[m.client]) return false
    return explorationUnlocked || m.sequence === sequence
  })

  const available = filterMissionsForSceneScope(rawAvailable, sceneScope, targets, !explorationUnlocked)

  // Never advertise a contract that the current catalog or unlocked rocket
  // parts cannot complete. This is deliberately applied before the board
  // renders, not only when the player reaches Target Picker: an impossible
  // card is already a broken contract from the player's perspective.
  const targetsFor = (mission: Catalog['missions'][number]) => player
    ? agencyTargets(mission, catalog, player)
    : feasibleTargetsFor(mission, targets, parts, missionsDone)
  const feasibleCandidates = available.filter(mission => targetsFor(mission).length > 0)
  const tutorialOptionIds = new Set(explorationUnlocked
    ? feasibleCandidates.map(mission => mission.id)
    : tutorialClientMissionOptions(feasibleCandidates, sequence).map(mission => mission.id))
  const feasibleAvailable = feasibleCandidates.filter(mission => tutorialOptionIds.has(mission.id))

  const onboardingComplete = !explorationUnlocked && feasibleAvailable.length === 0 && missionsDone >= SELF_DIRECTED_START_MISSIONS_DONE

  // Never show locked/future missions during onboarding. Exploration stays a
  // straightforward catalog of client work rather than a per-player slot list.
  const missionList = feasibleAvailable.filter(mission => isMissionBoardMission(mission, explorationUnlocked))
  const cardModels: MissionRelayCardModel[] = missionList
    .map((m, idx) => {
      const client = m.client ? CLIENTS[m.client] : null
      if (m.client && !client) return null
      const isStoryMission = m.tag === 'STORY' && !m.deliveryTargetId
      const clientReady = explorationUnlocked || m.sequence === sequence
      const jointFundingReady = !m.jointProject || (francs ?? 0) >= m.jointProject.playerCost
      const landerReady = m.payload?.type !== 'rover' || !!player?.shipCustomizerParts?.lander
      const unlocked = clientReady && jointFundingReady && landerReady && (explorationUnlocked || available.some(item => item.id === m.id))
      const mTargets = targetsFor(m)
      const displayPayout = m.payout.francs
      const cardState = !unlocked ? 'locked' as const : 'available' as const
      const lockedDetail = !jointFundingReady
        ? `Needs ${formatCurrency(m.jointProject!.playerCost)} co-funding`
        : !landerReady
          ? 'Install the Lander module to launch this rover mission'
        : !clientReady
          ? (client ? `L${client.unlockTier}` : 'Locked')
          : m.sequence <= missionsDone
            ? 'Completed'
            : m.unlockAt
      const routeLabel = m.deliveryTargetId
        ? `${targets.find(t => t.id === m.targetId)?.name ?? m.targetId} → ${targets.find(t => t.id === m.deliveryTargetId)?.name ?? m.deliveryTargetId}`
        : undefined
      return {
        mission: m, client, targetCount: mTargets.length, targetIds: mTargets.map(target => target.id), displayPayout,
        unlocked, isStoryMission, cardState, lockedDetail, routeLabel,
      }
    })
    .filter((c): c is NonNullable<typeof c> => c !== null)

  // STS-582 makes this a client-only surface in Exploration. Owned flights are
  // filtered above and live on the Mission Board Program tab instead.
  const effectivePreviewId = previewId ?? cardModels.find(c => c.unlocked)?.mission.id ?? cardModels[0]?.mission.id ?? null
  const previewModel = cardModels.find(c => c.mission.id === effectivePreviewId) ?? null
  const selectedIndex = Math.max(0, cardModels.findIndex(c => c.mission.id === effectivePreviewId))
  const selectRelativeSignal = (offset: number) => {
    if (cardModels.length === 0) return
    const nextIndex = (selectedIndex + offset + cardModels.length) % cardModels.length
    setPreviewId(cardModels[nextIndex]?.mission.id ?? null)
  }
  const selectSignal = (id: string) => setPreviewId(id)

  return {
    cardModels,
    previewModel,
    selectedIndex,
    selectRelativeSignal,
    selectSignal,
    onboardingComplete,
    tutorialMissionInProgress,
    missionStartBlockedLabel,
  }
}
