declare module '@takeon/base-scene' {
  export interface BaseFacility { id: string; type: string; level?: number; label?: string; worldX?: number; worldZ?: number; world?: { x: number; z: number } }
  export interface BaseFacilityLayout extends BaseFacility { x: number; y: number; width: number; height: number; worldX: number; worldZ: number; index: number }
  export function layoutBaseFacilities(width: number, height: number, facilities?: BaseFacility[], options?: { seed?: number }): BaseFacilityLayout[]
  export function sampleBaseTerrain(x: number, z: number, seed?: number): number
  export function drawBaseScene(ctx: CanvasRenderingContext2D, width: number, height: number, options?: { facilities?: BaseFacility[]; seed?: number; dpr?: number; rocketOnPad?: boolean; debugCoordinates?: boolean; environment?: boolean; assets?: Record<string, HTMLImageElement> }): BaseFacilityLayout[]
  export const BASE_WORLD_COORDINATES: Readonly<Record<string, Readonly<{ x: number; z: number }>>>
  export const BASE_WORLD_GRID: Readonly<{ units: string; cellSize: number; terrainTileSize: number }>
  export const BASE_SCENE_PARTS: Readonly<Record<string, { w: number; h: number; worldWidth: number }>>
  export const BASE_SCENE_ASSET_MANIFEST: Readonly<Record<string, string>>
}
