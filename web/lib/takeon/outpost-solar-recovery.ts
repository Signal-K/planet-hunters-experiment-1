import { POWER_RANGE } from '@takeon/engine'

type Point = { x: number; y: number }
type Part = { id: string; type: string; pos: Point }
type Field = {
  structures: readonly Part[]
  powered: ReadonlySet<string>
  daylight: boolean
  rover: Point
  landing: Point
  solid: (x: number, y: number) => boolean
  height: (x: number, y: number) => number
}
export type SolarRecovery =
  | { kind: 'move'; id: string; to: Point }
  | { kind: 'wait-daylight' | 'in-range' | 'already-powered' | 'no-layout' | 'not-applicable' }

const distance = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y

/** Match TakeOn Go's square power range. Never build, remove, or spend for a repair. */
export function planSolarRecovery(field: Field): SolarRecovery {
  const frames = field.structures.filter(part => part.type === 'habitat-frame')
  const arrays = field.structures.filter(part => part.type === 'solar-array')
  if (frames.length !== 1 || arrays.length !== 1) return { kind: 'not-applicable' }
  const [frame] = frames
  const [array] = arrays
  if (field.powered.has(frame.id)) return { kind: 'already-powered' }
  if (distance(frame.pos, array.pos) <= POWER_RANGE) return { kind: field.daylight ? 'in-range' : 'wait-daylight' }

  // Retain the old array's direct coverage, including any pylon it powered.
  const covered = field.structures.filter(part => part.id !== array.id && distance(part.pos, array.pos) <= POWER_RANGE)
  const baseHeight = field.height(frame.pos.x, frame.pos.y)
  if (baseHeight < 0) return { kind: 'no-layout' }
  const free: Point[] = []
  for (let y = -POWER_RANGE; y <= POWER_RANGE; y++) for (let x = -POWER_RANGE; x <= POWER_RANGE; x++) {
    const to = { x: frame.pos.x + x, y: frame.pos.y + y }
    if (same(to, field.rover) || same(to, field.landing) || field.structures.some(part => same(to, part.pos))) continue
    if (!field.solid(to.x, to.y) || Math.abs(field.height(to.x, to.y) - baseHeight) > 1) continue
    if (covered.some(part => distance(part.pos, to) > POWER_RANGE)) continue
    free.push(to)
  }
  free.sort((a, b) => distance(a, frame.pos) - distance(b, frame.pos) || distance(a, array.pos) - distance(b, array.pos) || a.y - b.y || a.x - b.x)
  return free.length ? {kind: 'move', id: array.id, to: free[0]} : {kind: 'no-layout'}
}
