declare module '@takeon/base-scene' {
  export interface BaseFacility { id: string; type: string; level?: number; label?: string; worldX?: number; worldZ?: number; world?: { x: number; z: number } }
  export interface BaseFacilityLayout extends BaseFacility { x: number; y: number; width: number; height: number; worldX: number; worldZ: number; index: number }
  export interface BaseView { focusX?: number; focusZ?: number; zoom?: number; anchorX?: number; anchorY?: number }
  export interface BaseCamera {
    portrait: boolean
    bounds: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>
    yaw: number
    cosYaw: number
    sinYaw: number
    verticalScale: number
    scale: number
    centerX: number
    centerY: number
    screenBounds: { minX: number; maxX: number; minY: number; maxY: number }
    width: number
    height: number
    view: { focusX: number; focusZ: number; zoom: number; anchorX: number; anchorY: number }
    horizon?: number
    project(x: number, z: number, elevation?: number): { x: number; y: number }
  }
  export interface BaseSiteObject {
    id: string
    worldX?: number
    worldZ?: number
    world?: { x: number; z: number }
    elevation?: number
    bias?: number
    visible?: boolean
    draw?: (ctx: CanvasRenderingContext2D, at: BaseObjectPaint) => void
    [key: string]: unknown
  }
  export interface BaseObjectLayout extends BaseSiteObject {
    worldX: number
    worldZ: number
    x: number
    y: number
    index: number
    depth: number
  }
  export interface BaseObjectPaint {
    x: number
    y: number
    scale: number
    camera: BaseCamera
    seed: number
    item: BaseObjectLayout
  }
  export interface BaseSiteSnapshot {
    id: string
    seed: number
    revision: number
    objects: BaseSiteObject[]
  }
  export interface BaseSite {
    readonly id: string
    readonly seed: number
    readonly revision: number
    has(id: string): boolean
    get(id: string): BaseSiteObject | undefined
    list(): BaseSiteObject[]
    place(object: BaseSiteObject): BaseSiteObject
    update(id: string, patch: Partial<BaseSiteObject>): BaseSiteObject | undefined
    remove(id: string): boolean
    snapshot(): BaseSiteSnapshot
  }
  export function createBaseSite(options?: { id: string; seed?: number; objects?: BaseSiteObject[] }): BaseSite
  export function createBaseCamera(width: number, height: number, view?: BaseView): BaseCamera
  export function layoutBaseFacilities(width: number, height: number, facilities?: BaseFacility[], options?: { seed?: number; camera?: BaseCamera; view?: BaseView }): BaseFacilityLayout[]
  export function layoutBaseObjects(width: number, height: number, objects?: BaseSiteObject[], options?: { seed?: number; camera?: BaseCamera; view?: BaseView }): BaseObjectLayout[]
  export interface DrawBaseSceneOptions {
    facilities?: BaseFacility[]
    seed?: number
    dpr?: number
    rocketOnPad?: boolean
    debugCoordinates?: boolean
    environment?: boolean
    assets?: Record<string, HTMLImageElement | undefined>
    objects?: BaseSiteObject[]
    view?: BaseView
    camera?: BaseCamera
  }
  export function drawBaseScene(ctx: CanvasRenderingContext2D, width: number, height: number, options?: DrawBaseSceneOptions): BaseFacilityLayout[]
  export function sampleBaseTerrain(x: number, z: number, seed?: number): number
  export const BASE_WORLD_COORDINATES: Readonly<Record<string, Readonly<{ x: number; z: number }>>>
  export const BASE_WORLD_GRID: Readonly<{ units: string; cellSize: number; terrainTileSize: number }>
  export const BASE_SCENE_PARTS: Readonly<Record<string, { w: number; h: number; worldWidth: number }>>
  export const BASE_SCENE_ASSET_MANIFEST: Readonly<Record<string, string>>
}
