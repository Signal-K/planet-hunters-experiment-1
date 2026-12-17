import { MOON_OUTPOST_STRUCTURE_COSTS, MOON_RESOURCE_BIOME_MATERIALS } from './sandbox'

const MOON_OUTPOST_ID = 'player-outpost-moon'

/**
 * Solar landing sites have no raw-iron seam, so their saved outpost recipes use
 * the delivered iron-plate, silica and titanium stock instead. Upgrade older
 * fields on load without touching terrain, structures or cargo.
 */
export function upgradeSolarOutpostCosts(snapshot: string | undefined, missionId: string): string | undefined {
  if (!snapshot || !missionId.startsWith('solar:')) return snapshot
  let doc: Record<string, any>
  try { doc = JSON.parse(snapshot) as Record<string, any> }
  catch { return snapshot }
  const structures = doc.config?.rules?.structures
  if (!structures || typeof structures !== 'object') return snapshot
  let changed = false
  for (const type of ['habitat-frame', 'solar-array'] as const) {
    const structure = structures[type] ?? (structures[type] = {})
    const cost = MOON_OUTPOST_STRUCTURE_COSTS[type]
    if (JSON.stringify(structure.cost) === JSON.stringify(cost)) continue
    structure.cost = { ...cost }
    changed = true
  }
  return changed ? JSON.stringify(doc) : snapshot
}

/** Backwards-compatible name for the original Moon-only upgrade. */
export const upgradeMoonSolarPowerRecipe = upgradeSolarOutpostCosts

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
