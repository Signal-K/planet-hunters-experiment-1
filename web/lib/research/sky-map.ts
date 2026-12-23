/**
 * The whole sky as the telescopes see it (SSL-788). A pointing is a real position: right ascension 0 to 360
 * degrees (wrapping) and declination -90 to +90. The sky is cut into equal fields; every lock scans the 3 by 3
 * patch of fields around the aim, and a player's mapped fields accumulate across weeks until the whole sky is covered.
 */

export const FIELD_DEG = 15
export const RA_FIELDS = 360 / FIELD_DEG
export const DEC_FIELDS = 180 / FIELD_DEG
export const TOTAL_FIELDS = RA_FIELDS * DEC_FIELDS

/** A scan covers every field within one step of the aimed field: a 3 by 3 patch, like a scanner revealing adjacent sectors. */
export const SCAN_REACH = 1
export const SCAN_PATCH_SIDE = SCAN_REACH * 2 + 1
export const SCAN_PATCH_MAX = SCAN_PATCH_SIDE * SCAN_PATCH_SIDE

export interface SkyAim { ra: number; dec: number }
export type SkyInstrument = 'transit' | 'deep-space' | 'saturn'

/** A field that has been mapped: the week it was first locked and the instrument that did it. */
export interface MappedField { week: string; instrument: SkyInstrument }
export type SkyMap = Record<string, MappedField>

export const wrapRa = (ra: number): number => ((ra % 360) + 360) % 360
export const clampDec = (dec: number): number => Math.max(-90, Math.min(90, dec))

/** Shortest signed RA difference a - b in degrees, in -180..180. */
export function raDelta(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180
}

/** The field a position falls in, as a stable id: `<raIndex>_<decIndex>`. */
export function fieldId(aim: SkyAim): string {
  const ra = Math.min(RA_FIELDS - 1, Math.floor(wrapRa(aim.ra) / FIELD_DEG))
  const dec = Math.min(DEC_FIELDS - 1, Math.floor((clampDec(aim.dec) + 90) / FIELD_DEG))
  return `${ra}_${dec}`
}

/** The centre of a field id, or null for an id that is not a field. */
export function fieldCentre(id: string): SkyAim | null {
  const [r, d] = id.split('_').map(Number)
  if (!Number.isInteger(r) || !Number.isInteger(d) || r < 0 || r >= RA_FIELDS || d < 0 || d >= DEC_FIELDS) return null
  return { ra: r * FIELD_DEG + FIELD_DEG / 2, dec: d * FIELD_DEG - 90 + FIELD_DEG / 2 }
}

export function mappedCount(map: SkyMap | undefined): number {
  return Object.keys(map ?? {}).filter(id => fieldCentre(id)).length
}


/**
 * Every field a scan covers: a 3 by 3 patch centred on the aimed field.
 * Right ascension wraps around the sky; the poles cut the patch short.
 */
export function scanFieldIds(aim: SkyAim): string[] {
  const [ra, dec] = fieldId(aim).split('_').map(Number)
  const ids: string[] = []
  for (let stepDec = -SCAN_REACH; stepDec <= SCAN_REACH; stepDec += 1) {
    const d = dec + stepDec
    if (d < 0 || d >= DEC_FIELDS) continue
    for (let stepRa = -SCAN_REACH; stepRa <= SCAN_REACH; stepRa += 1) {
      const r = ((ra + stepRa) % RA_FIELDS + RA_FIELDS) % RA_FIELDS
      ids.push(`${r}_${d}`)
    }
  }
  return ids
}

/** Fields a scan would add to the sky map: the ones not mapped yet. */
export function freshScanFields(map: SkyMap | undefined, aim: SkyAim): string[] {
  return scanFieldIds(aim).filter(id => !map?.[id])
}

/** Record a scan. Every field in the patch is marked; a field already mapped keeps its first record. */
export function markMapped(map: SkyMap | undefined, aim: SkyAim, week: string, instrument: SkyInstrument): SkyMap {
  const missing = freshScanFields(map, aim)
  if (missing.length === 0) return map ?? {}
  const next: SkyMap = { ...(map ?? {}) }
  for (const id of missing) next[id] = { week, instrument }
  return next
}

/** Fields mapped on either side of a sync: the earlier week wins for a field both have. */
export function mergeSkyMaps(local: SkyMap | undefined, remote: SkyMap | undefined): SkyMap | undefined {
  if (!local && !remote) return undefined
  const out: SkyMap = { ...(remote ?? {}) }
  for (const [id, field] of Object.entries(local ?? {})) {
    const other = out[id]
    if (!other || field.week < other.week) out[id] = field
  }
  return out
}


/** Galactic latitude in degrees (the north galactic pole is at RA 192.86, Dec +27.13). */

/** Named places to steer by. They are landmarks on the chart; any other point can be locked too. */
export interface Landmark { id: string; name: string; note: string; ra: number; dec: number }
export const LANDMARKS: Landmark[] = [
  { id: 'cygnus', name: 'Cygnus field', note: 'A dense patch of stars. Many will have planets.', ra: 291, dec: 44 },
  { id: 'plane', name: 'Galactic plane', note: 'The Milky Way crowds the frame with stars.', ra: 271.25, dec: -20 },
  { id: 'southern', name: 'Southern field', note: 'A quiet field of bright, nearby stars.', ra: 92.5, dec: -64 },
  { id: 'orion', name: 'Orion', note: 'The hunter: bright stars and a stellar nursery.', ra: 83.8, dec: -5.4 },
  { id: 'pleiades', name: 'Pleiades', note: 'A young open cluster of blue stars.', ra: 56.9, dec: 24.1 },
  { id: 'andromeda', name: 'Andromeda', note: 'Our neighbouring galaxy, two and a half million light years away.', ra: 10.7, dec: 41.3 },
  { id: 'lmc', name: 'Large Magellanic Cloud', note: 'A small galaxy orbiting ours.', ra: 80.9, dec: -69.8 },
  { id: 'polaris', name: 'North celestial pole', note: 'The sky turns around this point.', ra: 37.95, dec: 89.3 },
  { id: 'centre', name: 'Galactic centre', note: 'Towards the middle of the Milky Way.', ra: 266.4, dec: -29 },
  { id: 'virgo', name: 'Virgo cluster', note: 'A crowd of galaxies.', ra: 187.7, dec: 12.4 },
]

/** The landmark within `within` degrees of an aim, nearest first, or null. */
export function landmarkNear(aim: SkyAim, within = 8): Landmark | null {
  let best: Landmark | null = null
  let bestD = within
  for (const l of LANDMARKS) {
    const d = Math.hypot(raDelta(l.ra, aim.ra) * Math.cos((aim.dec * Math.PI) / 180), l.dec - aim.dec)
    if (d <= bestD) { best = l; bestD = d }
  }
  return best
}

export function formatRa(ra: number): string {
  // One degree of right ascension is four minutes of time.
  const totalMinutes = Math.round(wrapRa(ra) * 4) % 1440
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`
}

export function formatDec(dec: number): string {
  const d = Math.round(clampDec(dec))
  return `${d < 0 ? '−' : '+'}${Math.abs(d)}°`
}
