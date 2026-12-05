import type { GameSceneParameters } from '@/lib/game-scenes'

export type ExtractScene<K extends GameSceneParameters['kind']> = Extract<GameSceneParameters, { kind: K }>
