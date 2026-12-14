import { Assets, Texture } from 'pixi.js'

/** Visible fallback used when a sprite has no texture URL, or its texture fails to
 * load — a magenta-tinted square, rather than a blank/broken render. */
export const PLACEHOLDER_TINT = 0xff00ff // hue-check-ignore: debug sentinel for a missing sprite, never shipped UI

export interface ResolvedTexture {
  texture: Texture
  /** True if this is the magenta placeholder, not the real sprite. */
  isPlaceholder: boolean
}

/**
 * Loads textures by URL for PixiJS scenes, caching them and falling back to a
 * visible placeholder on any failure.
 */
export class AssetManager {
  private cache = new Map<string, Texture>()

  /** Load a texture by path, falling back to the placeholder on failure. */
  async loadTextureByUrl(url: string): Promise<ResolvedTexture> {
    const cached = this.cache.get(url)
    if (cached) return { texture: cached, isPlaceholder: false }
    try {
      const texture = (await Assets.load(url)) as Texture
      this.cache.set(url, texture)
      return { texture, isPlaceholder: false }
    } catch {
      return { texture: Texture.WHITE, isPlaceholder: true }
    }
  }
}
