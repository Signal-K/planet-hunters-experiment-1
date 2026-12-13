#!/usr/bin/env node
/**
 * Open or verify one independent scene or mission without a browser runner.
 *
 * Usage:
 *   node scripts/scene.mjs list
 *   node scripts/scene.mjs mining
 *   node scripts/scene.mjs orionids-shower --check
 *   node scripts/scene.mjs hub --preset full-base     open a named setup from fixtures/<scene>.toml in the Studio
 *
 * `--check` sends the selected stage to the Cursor/VS Code Simple Browser and
 * waits for its dev bridge to report that the requested screen rendered. The
 * stage wrapper alone is not enough: a preset that names a retired screen used
 * to pass while the router showed the Base instead.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const registry = JSON.parse(readFileSync(join(root, 'qa', 'scenes.json'), 'utf8'))
const [name, ...flags] = process.argv.slice(2)

const entries = [
  ...(registry.scenes ?? []).map(entry => ({ ...entry, kind: 'scene' })),
  ...(registry.missions ?? []).map(entry => ({ ...entry, kind: 'mission' })),
]
const retired = registry.retired ?? []

if (!name || name === 'list') {
  for (const entry of entries) {
    console.log(`${entry.kind.padEnd(7)} ${entry.id.padEnd(24)} ${entry.web ?? '-'}`)
  }
  if (retired.length) {
    console.log(`\nRetired (not launchable; their screen is not in GAME_SCREENS):`)
    for (const entry of retired) console.log(`retired ${entry.id.padEnd(24)} ${entry.web ?? '-'}`)
  }
  process.exit(0)
}

const entry = entries.find(candidate => candidate.id === name)
if (!entry) {
  const gone = retired.find(candidate => candidate.id === name)
  if (gone) {
    console.error(`Scene "${name}" is retired: ${gone.retired ?? 'its screen is not in GAME_SCREENS'}.`)
    console.error('It is kept in qa/scenes.json under "retired" for history. Pick a live scene: node scripts/scene.mjs list')
    process.exit(2)
  }
  console.error(`Unknown scene "${name}". Run: node scripts/scene.mjs list`)
  process.exit(2)
}

const presetIndex = flags.indexOf('--preset')
const preset = presetIndex >= 0 ? flags[presetIndex + 1] : null
const route = preset ? `/game/studio?scene=${encodeURIComponent(entry.id)}&preset=${encodeURIComponent(preset)}` : entry.web ? `/game/stage?preset=${encodeURIComponent(entry.web)}` : '/game/stage'
const open = spawnSync(process.execPath, [join(root, 'scripts', 'preview-target.mjs'), route], { stdio: 'inherit' })
if (open.status !== 0) process.exit(open.status ?? 1)

console.log(`web: http://localhost:4320${route}${route.includes('?') ? '&' : '?'}follow=1`)
if (entry.objective) console.log(`objective: ${entry.objective}`)
if (entry.complete) console.log(`complete: ${entry.complete}`)

if (flags.includes('--check')) {
  // Stage routes must prove the screen rendered, not just that the wrapper mounted.
  // The Studio is an authoring harness, so it keeps the stage-ready marker.
  const selector = route.startsWith('/game/stage') ? '[data-scene-rendered]' : '[data-stage-ready="true"]'
  const check = spawnSync(process.execPath, [join(root, 'scripts', 'dev-check.mjs'), '--route', route, '--see', selector], { stdio: 'inherit' })
  process.exit(check.status ?? 1)
}
