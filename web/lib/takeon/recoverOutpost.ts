import type { Simulation } from '@takeon/engine'
import type { Player } from '@/lib/game-types'
import { sanitizeOutposts } from '@/lib/systems/MiningSettlementSystem'
import { surveyScanned } from '@/lib/systems/SurveyScanSystem'

/** Only an exact, already built and visited surveyed site is eligible. A missing
 * field is not permission to invent a visit, repeat a milestone or restore ore. */
export function canRecoverOutpost(player: Player, siteId: string): boolean {
  const outpost = sanitizeOutposts(player.outposts)[siteId]
  if (!outpost || !surveyScanned(player, outpost.targetId)) return false
  const landing = player.landedSites?.[outpost.targetId]
  return !!landing && landing.zone === outpost.zone && landing.landedAt > 0
    && !Object.values(player.idleClientSites?.[siteId]?.jobs ?? {}).some(job => job.status === 'active')
}
/** Re-establish the minimal operational layout from the proven habitat record.
 * Never edit a persisted field, award materials or claim to restore its layout. */
export function recoverOperationalLayout(sim: Simulation, siteId: string): void {
  if (sim.structures.some(s => s.type === 'habitat')) return
  const {x,y} = sim.rover.pos
  const tiles = [{x:x+1,y},{x:x-1,y},{x,y:y+1},{x,y:y-1}].filter(p=>sim.world.inBounds(p.x,p.y)&&sim.world.isSolid(p.x,p.y)&&!sim.structures.some(s=>s.pos.x===p.x&&s.pos.y===p.y))
  if (tiles.length < 2) throw new Error('Could not safely restore a local habitat and solar array at this site.')
  sim.structures.push({id:'recovered-habitat:'+siteId,type:'habitat',pos:tiles[0],buffer:{}},{id:'recovered-power:'+siteId,type:'solar-array',pos:tiles[1],buffer:{}})
  sim.tick()
}
