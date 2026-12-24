import type { Player } from '@/lib/game-types'
import { isInnerSystemBody } from '@/lib/inner-system'
import { sanitizeOutposts } from '@/lib/systems/MiningSettlementSystem'
import { isStageGuestAllowedOnCurrentHost } from '@/lib/stage-guest'
import { guestFieldScope } from '@/lib/takeon/GuestSolarFieldSync'

/** Scope browser preferences by actual account or isolated staging guest journey. */
export function missionMapSelectionKey(owner: string | null | undefined, guest: boolean): string | null {
  if (owner) return 'landnam:map-selection:v1:owner:'+owner
  if (guest && isStageGuestAllowedOnCurrentHost()) return 'landnam:map-selection:v1:guest:'+guestFieldScope(window.localStorage)
  return null
}
export function readMapSelection(key: string | null, storage?: Storage): string | null {
  if (!key) return null
  try { const id=(storage ?? window.localStorage).getItem(key); return isInnerSystemBody(id) ? id : null } catch { return null }
}
export function rememberMapSelection(key: string | null, id: string, storage?: Storage): void {
  if (!key || !isInnerSystemBody(id)) return
  try { (storage ?? window.localStorage).setItem(key,id) } catch { /* optional preference */ }
}
/** Selection is navigation only, never a travel/mission entitlement. */
export function initialMapSelection(player: Player, valid: (id: string) => boolean, candidates: {
  explicit?: string | null; remembered?: string | null; plan?: string | null; guide?: string | null; source?: string | null
}): string | null {
  const outposts = Object.values(sanitizeOutposts(player.outposts)).sort((a,b)=>b.builtAt-a.builtAt || a.targetId.localeCompare(b.targetId))
  const idleSites = Object.entries(player.idleClientSites ?? {}).flatMap(([site, detail])=>Object.values(detail.jobs ?? {}).filter(job=>job.status==='active').map(job=>({target:site.split(':')[1],at:job.startedAt}))).sort((a,b)=>b.at-a.at)
  const active = player.activeMission?.target?.id ?? player.activeMission?.mission?.targetId
  return [candidates.explicit,candidates.source,candidates.remembered,active,player.activeScan?.targetId,...idleSites.map(site=>site.target),...outposts.map(site=>site.targetId),candidates.plan,candidates.guide]
    .find((id): id is string => isInnerSystemBody(id) && valid(id)) ?? null
}
