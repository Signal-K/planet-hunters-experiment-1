import type { Player } from '@/lib/game-types'
import type { Mission } from '@/lib/data/types'
import { placeProbe } from './survey-probe'

/** Only newly launched (or newly arrived legacy) runs carry this requirement. */
export function probeDeploymentPending(player: Pick<Player, 'probeDeployment' | 'shipDestroyed'>, missionId: string | null | undefined): boolean {
  return !!missionId && !player.shipDestroyed && player.probeDeployment?.missionId === missionId && !player.probeDeployment.deployedAt
}

/** An archived record must not be silently replaced by another survey flight. */
export function archivedProbeBlocksLaunch(player: Pick<Player, 'probes'>, mission: Pick<Mission, 'payload'>, targetId: string): boolean {
  return mission.payload?.instrumentId === 'survey-probe' && player.probes?.[targetId]?.archivedAt !== undefined
}

/** Record the deployment and put the probe in orbit in the same saved player update. */
export function deployMissionProbe<T extends Player>(player: T, missionId: string, at: number, goalSectors?: number): T {
  const deployment = player.probeDeployment
  if (!deployment || deployment.missionId !== missionId || deployment.deployedAt || !Number.isFinite(at) || at <= 0) return player
  const existing = player.probes?.[deployment.targetId]
  if (existing?.archivedAt !== undefined) return player
  const placed = placeProbe(player, deployment.targetId, at, goalSectors)
  return { ...placed, probeDeployment: { ...deployment, deployedAt: at } }
}
