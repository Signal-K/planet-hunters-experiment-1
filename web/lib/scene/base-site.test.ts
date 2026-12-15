import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import site from './base-site.json'

/**
 * Every sprite the site map names must exist in the web build. The art sweep
 * deleted the Exchange and all level 2/3 buildings, so a built Base drew
 * nothing where those structures stand. This test keeps that from returning.
 */
const assetRoot = resolve(process.cwd(), 'public/game/assets')

type Sprite = { src?: string; levels?: Record<string, { src?: string }> }

describe('base site art', () => {
  it('has every structure sprite, including each level', () => {
    const missing: string[] = []
    for (const [kind, sprite] of Object.entries(site.structures as Record<string, Sprite>)) {
      if (sprite.src && !existsSync(resolve(assetRoot, sprite.src))) missing.push(`${kind}: ${sprite.src}`)
      for (const [level, override] of Object.entries(sprite.levels ?? {})) {
        if (override.src && !existsSync(resolve(assetRoot, override.src))) missing.push(`${kind} level ${level}: ${override.src}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('has every backdrop band and apron prop', () => {
    const missing: string[] = []
    for (const bands of Object.values(site.backdrop.biomes as Record<string, Array<{ id: string; src: string }>>)) {
      for (const band of bands) if (!existsSync(resolve(assetRoot, band.src))) missing.push(`${band.id}: ${band.src}`)
    }
    for (const prop of site.operationsApron.props as Array<{ id: string; src: string }>) {
      if (!existsSync(resolve(assetRoot, prop.src))) missing.push(`${prop.id}: ${prop.src}`)
    }
    expect(missing).toEqual([])
  })
})
