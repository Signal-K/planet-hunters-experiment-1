import { POWER_RANGE } from '@takeon/engine'

export type RoverDir = 0 | 1 | 2 | 3
export type MoveLabel = 'down' | 'right' | 'left' | 'up'

export interface TilePoint { x: number; y: number }

export interface PlacementWorld {
  inBounds: (x: number, y: number) => boolean
  isSolid: (x: number, y: number) => boolean
  height: (x: number, y: number) => number
}

export interface PlacementStructure {
  id?: string
  type: string
  pos: TilePoint
}

export interface PlacementInput {
  type: string
  world: PlacementWorld
  structures: readonly PlacementStructure[]
  rover: { pos: TilePoint; facing: RoverDir; moving?: boolean }
  /** Square power radius used by the Go core; defaults to Takeon's POWER_RANGE. */
  powerRange?: number
  /** Maximum rover steps the planner may look ahead. Defaults to 3. */
  maxSteps?: number
}

export interface PlacementPlan {
  /** Tile the structure will occupy. */
  tile: TilePoint
  /** Moves to make (first element first) before the structure can be built. */
  path: RoverDir[]
  /** True when the faced tile is valid right now or after the path. */
  reachable: boolean
  /** Why the current faced tile is not valid when no path exists. */
  reason?: string
}

export const PLACEMENT_STEPS: ReadonlyArray<{ dir: RoverDir; dx: number; dy: number; label: MoveLabel }> = [
  { dir: 1, dx: 0, dy: 1, label: 'down' },
  { dir: 0, dx: 1, dy: 0, label: 'right' },
  { dir: 2, dx: -1, dy: 0, label: 'left' },
  { dir: 3, dx: 0, dy: -1, label: 'up' },
]

export function placementLabel(dir: RoverDir): MoveLabel {
  return PLACEMENT_STEPS.find(step => step.dir === dir)?.label ?? 'down'
}

export function facedTile(pos: TilePoint, facing: RoverDir): TilePoint {
  const step = PLACEMENT_STEPS.find(item => item.dir === facing) ?? PLACEMENT_STEPS[1]
  return { x: pos.x + step.dx, y: pos.y + step.dy }
}

const chebyshev = (a: TilePoint, b: TilePoint) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

function solidTile(world: PlacementWorld, tile: TilePoint): boolean {
  return world.inBounds(tile.x, tile.y) && world.isSolid(tile.x, tile.y)
}

function inspection(input: Pick<PlacementInput, 'type' | 'world' | 'structures' | 'powerRange'>, tile: TilePoint, stand: TilePoint): string | null {
  if (!solidTile(input.world, tile)) return 'There is no solid ground in front of the rover.'
  const structure = input.structures.find(part => part.pos.x === tile.x && part.pos.y === tile.y)
  if (structure) {
    const name = structure.type === 'habitat-frame' ? 'habitat foundation' : structure.type === 'solar-array' ? 'solar array' : structure.type.replace(/-/g, ' ')
    return `The tile in front is occupied by the ${name}. Move the rover to face a clear tile.`
  }
  if (Math.abs(input.world.height(tile.x, tile.y) - input.world.height(stand.x, stand.y)) > 1) {
    return 'The tile in front is too steep to build on.'
  }
  if (input.type === 'solar-array') {
    const frames = input.structures.filter(part => part.type === 'habitat-frame')
    if (!frames.length) return 'Place the habitat foundation before the solar array.'
    const range = input.powerRange ?? POWER_RANGE
    if (!frames.some(frame => chebyshev(frame.pos, tile) <= range)) {
      return `The solar array must be within ${range} tiles of the habitat foundation.`
    }
  }
  return null
}

/**
 * Find where a structure can be placed from the rover's current state. Tries
 * the faced tile first, then a small breadth-first search over one-tile moves
 * (each move also sets facing), preferring down/right/left/up so a blocked
 * tile turns into the smallest readable repositioning move.
 */
export function planStructurePlacement(input: PlacementInput): PlacementPlan {
  const { world, structures, rover } = input
  const start: TilePoint = { x: rover.pos.x, y: rover.pos.y }
  const startFacing = rover.facing
  const startTarget = facedTile(start, startFacing)
  const startProblem = inspection(input, startTarget, start)
  if (!startProblem) return { tile: startTarget, path: [], reachable: true }

  const maxSteps = input.maxSteps ?? 3
  const queue: Array<{ pos: TilePoint; facing: RoverDir; path: RoverDir[] }> = [{ pos: start, facing: startFacing, path: [] }]
  const seen = new Set<string>([`${start.x},${start.y},${startFacing}`])
  let blockedTile = startTarget
  let blockedReason = startProblem
  while (queue.length) {
    const state = queue.shift()!
    if (state.path.length >= maxSteps) continue
    for (const step of PLACEMENT_STEPS) {
      const next = { x: state.pos.x + step.dx, y: state.pos.y + step.dy }
      if (!solidTile(world, next)) continue
      if (structures.some(part => part.pos.x === next.x && part.pos.y === next.y)) continue
      if (Math.abs(world.height(next.x, next.y) - world.height(state.pos.x, state.pos.y)) > 1) continue
      const key = `${next.x},${next.y},${step.dir}`
      if (seen.has(key)) continue
      seen.add(key)
      const path = [...state.path, step.dir]
      const target = facedTile(next, step.dir)
      const problem = inspection(input, target, next)
      if (!problem) return { tile: target, path, reachable: true }
      if (state.path.length === 0) { blockedTile = target; blockedReason = problem }
      queue.push({ pos: next, facing: step.dir, path })
    }
  }
  return { tile: blockedTile, path: [], reachable: false, reason: blockedReason }
}
