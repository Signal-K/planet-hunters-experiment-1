declare module '@takeon/base-scene' {
  export interface BaseFacility { id: string; type: string; level?: number; label?: string }
  export interface BaseFacilityLayout extends BaseFacility { x: number; y: number; width: number; height: number; index: number }
  export function layoutBaseFacilities(width: number, height: number, facilities?: BaseFacility[]): BaseFacilityLayout[]
  export function drawBaseScene(ctx: CanvasRenderingContext2D, width: number, height: number, options?: { facilities?: BaseFacility[]; seed?: number; dpr?: number; rocketOnPad?: boolean; assets?: Record<string, HTMLImageElement> }): BaseFacilityLayout[]
  export const BASE_SCENE_PARTS: Readonly<Record<string, { w: number; h: number }>>
  export const BASE_SCENE_ASSET_MANIFEST: Readonly<Record<string, string>>
}
