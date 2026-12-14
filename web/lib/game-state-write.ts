import type { GameState, Player } from '@/lib/game-types'
import { addStamp, type StampKind, type StampPlayer } from '@/lib/research/stamps'

/**
 * The one place a player change becomes a new game state. Returns the same
 * state when the player did not change, so React can skip the render.
 */
export function writePlayer(state: GameState, update: Player | ((player: Player) => Player)): GameState {
  const player = typeof update === 'function' ? update(state.player) : update
  return player === state.player ? state : { ...state, player }
}

/** Write one research stamp on a player. Domain helpers use this instead of `addStamp`. */
export function stampPlayer<T extends StampPlayer>(player: T, kind: StampKind, at: number, project?: string): T {
  return addStamp(player, kind, at, project)
}

/** Write one research stamp through the player writer. */
export function writeResearchStamp(state: GameState, kind: StampKind, at: number, project?: string): GameState {
  return writePlayer(state, player => stampPlayer(player, kind, at, project))
}
