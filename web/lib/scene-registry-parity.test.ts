import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DEV_GROUPS, SANDBOX_FIXTURES, resolvePreset } from './devPresets'
import { GAME_SCREENS } from './game-screens'

// qa/scenes.json is the launch registry. `scenes` are scenes a person can open
// and that `scene.mjs --check` must prove; `retired` keeps the rows whose screen
// the router no longer draws, so the history and ticket ids stay findable.
// Native fixtures must resolve unless a row explicitly defers them.
type Row = { id: string; web?: string; native?: string; nativeDeferred?: string }
const root = join(process.cwd(), '..')
const raw = JSON.parse(readFileSync(join(root, 'qa/scenes.json'), 'utf8'))
const registry = raw.scenes as Row[]
const retired = (raw.retired ?? []) as Row[]
const all = [...registry, ...retired]
const swift = ['SceneCatalog.swift', 'SceneCatalog+BaseWorld.swift']
  .map(f => readFileSync(join(root, 'native/App', f), 'utf8')).join('\n')
const nativeIds = new Set([...swift.matchAll(/scene\("([^"\\]+)"/g)].map(m => m[1]))
const webKeys = new Set<string>([...DEV_GROUPS.flatMap(g => g.shots.map(shot => shot.key)), ...SANDBOX_FIXTURES])

describe('scene registry parity', () => {
  it('has unique ids', () => {
    const ids = all.map(s => s.id)
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([])
  })
  it('every iOS fixture exists in SceneCatalog', () => {
    expect(all.filter(s => !s.nativeDeferred && !!s.native && !nativeIds.has(s.native)).map(s => `${s.id} -> ${s.native}`)).toEqual([])
  })
  it('every web fixture exists as a dev preset', () => {
    expect(all.filter(s => !s.web || !webKeys.has(s.web)).map(s => `${s.id} -> ${s.web}`)).toEqual([])
  })
  it('every live scene opens a screen the router draws', () => {
    // A preset that sets a retired screen renders the Base instead. The scene
    // check cannot prove the named scene, so such a row belongs in `retired`.
    const anchored = new Set<string>(GAME_SCREENS as readonly string[])
    expect(registry
      .filter(s => s.web)
      .map(s => ({ id: s.id, screen: (resolvePreset(s.web!) as { screen?: string } | null)?.screen }))
      .filter(({ screen }) => !screen || !anchored.has(screen))
      .map(({ id, screen }) => `${id} -> ${screen ?? 'no preset'}`)).toEqual([])
  })
  it('every authored scene has a registry row', () => {
    const tomls = readdirSync(join(root, 'shared/authoring/scenes')).filter(f => f.endsWith('.toml')).map(f => f.slice(0, -5))
    const ids = new Set(all.map(s => s.id))
    expect(tomls.filter(id => !ids.has(id))).toEqual([])
  })
  it('every authored scene has a standalone fixture file', () => {
    const tomls = readdirSync(join(root, 'shared/authoring/scenes')).filter(f => f.endsWith('.toml')).map(f => f.slice(0, -5))
    const authored = new Set(tomls)
    expect(tomls.filter(id => !existsSync(join(root, 'shared/authoring/fixtures', `${id}.toml`)))).toEqual([])
    expect(all.filter(({ id }) => authored.has(id) && !existsSync(join(root, 'shared/authoring/fixtures', `${id}.toml`))).map(({ id }) => id)).toEqual([])
  })
})
