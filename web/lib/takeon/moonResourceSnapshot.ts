import { MOON_OUTPOST_STRUCTURE_COSTS, MOON_RESOURCE_BIOME_MATERIALS } from './sandbox'

const MOON_OUTPOST_ID = 'player-outpost-moon'

/**
 * Solar landing sites have no raw-iron seam, so their saved power recipe uses
 * the delivered iron-plate and silica stock instead. Upgrade older fields on
 * load without touching terrain, structures or cargo.
 */
export function upgradeMoonSolarPowerRecipe(snapshot: string | undefined, missionId: string): string | undefined {
  if (!snapshot || !missionId.startsWith('solar:moon:')) return snapshot
  let doc: Record<string, any>
  try { doc = JSON.parse(snapshot) as Record<string, any> }
  catch { return snapshot }
  const structures = doc.config?.rules?.structures
  if (!structures || typeof structures !== 'object') return snapshot
  const drain = structures['solar-array'] ?? (structures['solar-array'] = {})
  const cost = MOON_OUTPOST_STRUCTURE_COSTS['solar-array']
  if (JSON.stringify(drain.cost) === JSON.stringify(cost)) return snapshot
  drain.cost = { ...cost }
  return JSON.stringify(doc)
}

/**
 * Older Moon snapshots serialized TakeOn's built-in biome table, whose
 * crater/highlands surfaces yielded no recipe cargo. Upgrade that snapshot
 * in memory so the saved terrain seed and edits remain intact while the two
 * authored resource seams use their current registered materials.
 */
export function upgradeMoonOutpostSnapshot(snapshot: string | undefined, missionId: string): string | undefined {
  if (!snapshot || missionId !== MOON_OUTPOST_ID) return snapshot
  let doc: Record<string, any>
  try { doc = JSON.parse(snapshot) as Record<string, any> }
  catch { return snapshot }
  if (doc.bodyId !== 'moon--moon' || !doc.config?.body || !Array.isArray(doc.config.body.coreBiomes)) return snapshot

  const resourceRows = [
    { biome: 'crater-highlands', id: MOON_RESOURCE_BIOME_MATERIALS['crater-highlands'], resource: 'iron', amount: 2 },
    { biome: 'metallic-regolith', id: MOON_RESOURCE_BIOME_MATERIALS['metallic-regolith'], resource: 'titanium', amount: 1 },
  ]
  let changed = false
  for (const row of resourceRows) {
    const biome = doc.config.body.coreBiomes.find((entry: { id?: unknown }) => entry?.id === row.biome)
    if (!biome) continue
    if (!Array.isArray(biome.surface) || biome.surface.length !== 1 || biome.surface[0] !== row.id) {
      biome.surface = [row.id]
      changed = true
    }
    doc.config.materials ??= {}
    const key = String(row.id)
    const current = doc.config.materials[key]
    if (current?.yields?.resource !== row.resource || current?.yields?.amount !== row.amount) {
      doc.config.materials[key] = { hardness: 2, density: 0, yields: { resource: row.resource, amount: row.amount } }
      changed = true
    }
  }
  const structures = doc.config.rules?.structures
  if (structures) {
    for (const [type, cost] of Object.entries(MOON_OUTPOST_STRUCTURE_COSTS)) {
      if (structures[type] && JSON.stringify(structures[type].cost) !== JSON.stringify(cost)) {
        structures[type].cost = { ...cost }
        changed = true
      }
    }
  }
  return changed ? JSON.stringify(doc) : snapshot
}
