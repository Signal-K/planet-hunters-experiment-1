#!/usr/bin/env node
// Tells the editor's Simple Browser which page to show (see "Live preview" in AGENTS.md).
// Usage: node scripts/preview-target.mjs <file-or-route>
//        or as a Claude Code PostToolUse hook (reads the hook JSON from stdin).
// Writes web/.dev-follow.json; <DevFollow/> in the page polls /api/dev/follow and navigates.
import { existsSync, renameSync, writeFileSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'web', '.dev-follow.json')
const pending = `${out}.${process.pid}.tmp`

// Filename stem (case-insensitive, prefix match) -> a disposable stage fixture.
// The follower belongs to the editor preview, so it must never open one of the
// authenticated `/game/<screen>` routes just because an implementation file was
// touched. These fixtures are deliberately representative rather than saved
// campaign state; use `node scripts/scene.mjs <id>` for an authored scene.
const SCREENS = [
  ['resume-return-arrived', 'resume-return-arrived'],
  ['flyby-debrief', 'ui-flyby-debrief'],
  ['probe-deployment', 'ui-probe-deployment'],
  ['agency-gradient', 'ui-agency-gradient'],
  ['location-scan', 'ui-location-scan'],
  ['discovery-follow-up-readings', 'ui-discovery-follow-up-readings'],
  ['discovery-follow-up', 'ui-discovery-follow-up'],
  ['takeonpocket', 'ui-timed-asteroid'],
  ['timed-asteroid', 'ui-timed-asteroid'],
  ['timed-comet', 'ui-timed-comet'],
  ['mining-survey', 'ui-mining-survey'],
  ['mission-planner', 'ui-mission-planner'],
  ['planner-survey', 'ui-mission-planner-survey'],
  ['planner-delivery', 'ui-mission-planner-delivery'],
  ['solarvisualfixture', 'solar-visual'], ['solar-visual', 'solar-visual'],
  ['solar-site-delivery', 'solar-site-delivery'],
  ['solar-site-mining', 'solar-site-mining'],
  ['solar-field-mining', 'solar-field-mining'],
  ['solar-playtest', 'solar-playtest'],
  ['research-passport', 'ui-research-passport'],
  ['passport-unconfirmed', 'ui-research-passport-unconfirmed'],
  ['passport-missed', 'ui-research-passport-missed'],
  ['passport-empty', 'ui-research-passport-empty'],
  ['rocket-workshop', 'ui-rocket-workshop'],
  ['ground-telescope-upgrades', 'hub-telescope-upgrades'],
  ['signal-dialogue', 'ui-signal-dialogue'],
  ['surfacesilo', 'ui-surface-silo'],
  ['controlstation', 'ui-instrument-hub'], ['basemenu', 'cp-mid'],
  ['agency', 'hub-first-run'], ['hub-first-run', 'hub-first-run'], ['hub', 'cp-mid'], ['basedock', 'cp-mid'], ['baselayer', 'cp-mid'],
  ['radio-receipt-pending', 'ui-radio-receipt-pending'],
  ['radio-receipt', 'ui-radio-receipt'],
  ['tess-receipt', 'ui-tess-receipt'],
  ['probe-receipt', 'ui-probe-receipt'],
  ['probespectrum', 'ui-probe-science'], ['probe-science', 'ui-probe-science'], ['probe-subsurface', 'ui-probe-subsurface'], ['probescan', 'ui-probe-scan'],
  ['probe-watch', 'ui-probe-watch'], ['mining', 'm1-mining'], ['loop', 'loop-base'], ['freemining', 'ui-free-mining'], ['focusrun', 'ui-focus-run'], ['silofull', 'ui-free-mining-silo-full'], ['radiometeors', 'ui-radio-meteors'], ['hangar', 'ui-hangar-assembly'], ['launchpad', 'ui-launchpad'],
  ['transit', 'sandbox-transit'], ['landing', 'ui-landing'], ['landing-ascend', 'ui-landing-ascend'], ['delivery', 'transport-delivery'], ['debrief', 'm1-debrief'],
  ['instrumenthub', 'ui-instrument-hub'], ['instrumentviewport', 'ui-instrument-hub'],
  ['map-live-event', 'ui-map-live-event'], ['map-event-expired', 'ui-map-event-expired'],
  ['missionboard', 'ui-mission-board'], ['missions', 'ui-mission-board'],
  ['galaxy', 'ui-tess-discovery'], ['tesstraining', 'ui-tess-training'], ['targets', 'ui-target-picker'], ['launch-review', 'ui-launch-review'],
  ['shower-run', 'ui-orionids-shower-debrief'], ['orionids', 'ui-orionids-ready'], ['skyevent', 'ui-orionids-ready'],
  ['site', 'ui-community-research-site'], ['event-before', 'ui-community-research-event-before'], ['leonids', 'ui-community-research-leonids'], ['event-after', 'ui-community-research-event-after'], ['leonids-run', 'ui-leonids-shower-mining-fresh'], ['leonids-events', 'ui-leonids-events'], ['clients-surplus', 'ui-clients-surplus'], ['specials-gold', 'ui-events-specials-gold'], ['specials-silver', 'ui-events-specials-silver'], ['leonids-debrief', 'ui-leonids-shower-debrief'], ['leo1', 'ui-radio-meteors-leo1'], ['geminids', 'ui-community-research-geminids'],
  ['intro', 'm1-intro'], 
]

const ROUTE_PRESETS = {
  'surface-silo': 'ui-surface-silo',
  hub: 'cp-mid', mining: 'm1-mining', hangar: 'ui-hangar-assembly', launchpad: 'ui-launchpad',
  transit: 'sandbox-transit', landing: 'ui-landing', delivery: 'transport-delivery', debrief: 'm1-debrief',
  'probe-watch': 'ui-probe-watch', 'instrument-hub': 'ui-instrument-hub', 'second-ground-telescope': 'ui-second-ground-telescope', 'flight-return': 'ui-flight-return', 'craft-service': 'ui-craft-service', 'agency-programme': 'ui-agency-programme', 'agency-research': 'ui-agency-research', refinery: 'ui-refinery', missions: 'ui-mission-board', galaxy: 'ui-tess-discovery',
  targets: 'ui-target-picker', intro: 'm1-intro',
}

const stage = (preset) => `/game/stage?preset=${encodeURIComponent(`sandbox:${preset}`)}`

function authoredStage(id) {
  const scene = join(root, 'shared', 'authoring', 'scenes', `${id}.toml`)
  if (existsSync(scene)) {
    const state = readFileSync(scene, 'utf8').match(/^state\s*=\s*"([a-z0-9-]+)"\s*$/m)?.[1]
    // The base script's canonical state is deliberately empty. The editor
    // preview should instead expose tappable structures and a working dock.
    if (state) return stage(state === 'sandbox-hub' ? 'cp-mid' : state)
  }
  // An instruction or feedback file can outlive its scene script. Keep the
  // editor panel playable rather than falling back to the authoring grid.
  return stage('cp-mid')
}

function stageRoute(route) {
  const url = new URL(route, 'http://landnam.local')
  if (url.pathname === '/game/stage') return route
  if (url.pathname === '/game/studio') return authoredStage(url.searchParams.get('scene') ?? 'hub')
  const screen = url.pathname.match(/^\/game\/([^/]+)$/)?.[1]
  if (!screen) return route
  const preset = ROUTE_PRESETS[screen] ?? 'cp-mid'
  return stage(preset)
}

function toRoute(input) {
  // A scene script, its feedback or its notes: show it in the Scene Studio.
  const authored = input.replace(root + '/', '').match(/^shared\/authoring\/(?:scenes|feedback)\/([a-z0-9-]+)\.toml$/)
    ?? input.replace(root + '/', '').match(/^shared\/authoring\/instructions\/scenes\/([a-z0-9-]+)(?:\.next)?\.md$/)
  if (authored) return authoredStage(authored[1])
  if (input.startsWith('/')  && !input.includes('.')) return stageRoute(input)
  if (/^\/?(web\/)?app\/game\//.test(input.replace(root + '/', ''))) {
    const m = input.match(/app\/game\/(?:\([^)]*\)\/)?([^/]+)/)
    // A file directly in a route group (layout, loading, GameLayoutClient.tsx) is not a route; fall through.
    if (m && m[1] !== '[screen]' && !m[1].includes('.')) return stageRoute(`/game/${m[1]}`)
  }
  const stem = (input.split('/').pop() ?? '').replace(/\.(module\.css|test\.tsx?|tsx?|css)$/, '').toLowerCase()
  const hit = SCREENS.find(([k]) => stem.startsWith(k))
  if (hit) return stage(hit[1])
  return null
}

let input = process.argv[2]
if (!input) {
  try { input = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path } catch { /* no stdin */ }
}
if (!input || !/(^\/)|web\//.test(input) || /\.(test|spec)\./.test(input)) process.exit(0)
// Whatever file is edited, keep the Scene Studio's active scene declaration current.
spawnSync(process.execPath, ['--no-warnings', join(root, 'scripts', 'studio.mjs'), 'touch', input], { stdio: 'ignore', timeout: 8000 })
const route = toRoute(input)
if (!route) process.exit(0)
// Rename keeps the polling API from observing a partially-written JSON file,
// including when the host write is crossing Docker Desktop's bind mount.
writeFileSync(pending, JSON.stringify({ route, file: input, ts: Date.now() }))
renameSync(pending, out)
console.log(`preview -> ${route}`)
