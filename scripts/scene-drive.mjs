#!/usr/bin/env node
/**
 * Play a scene by hand from the command line, with Liam watching. One browser
 * stays open between commands, so each command continues where the last one
 * left off, the way a person clicks through the game. Every action saves a
 * screenshot and prints its path plus any console errors it caused.
 *
 * This is for using the site, not for tests: no assertions, no scripted
 * flows, nothing to run in CI. See "Cloud sessions" in AGENTS.md.
 *
 *   node scripts/scene-drive.mjs open <scene-id|/route> [--size 926x428]   (phone landscape by default)
 *   node scripts/scene-drive.mjs look                 list the buttons and labels on screen
 *   node scripts/scene-drive.mjs click "<text>"       click a button or label by its text
 *   node scripts/scene-drive.mjs click css=<selector>
 *   node scripts/scene-drive.mjs tap <x> <y>          tap a point (canvas scenes)
 *   node scripts/scene-drive.mjs drag <x1> <y1> <x2> <y2>  press, move and release (draw a box)
 *   node scripts/scene-drive.mjs key <Key> [--hold <ms>]
 *   node scripts/scene-drive.mjs type "<text>"        type into the focused field (click it first); sign in with this
 *   node scripts/scene-drive.mjs signout              forget the signed-in player (local save, session, offline queue), then reopen /
 *   node scripts/scene-drive.mjs wait <ms>
 *   node scripts/scene-drive.mjs shot [--all]         screenshot now; --all = phone, phone landscape, iPad both ways, desktop
 *   node scripts/scene-drive.mjs size <w>x<h>
 *   node scripts/scene-drive.mjs offline on|off       cut or restore the browser's network (airplane mode)
 *   node scripts/scene-drive.mjs close
 *
 * Screenshots go to .scene-shots/ (gitignored).
 * To watch on a desktop, start its viewer first, then run with
 * SCENE_DRIVE_HEADFUL=1 and that desktop's DISPLAY and X authorization.
 * Close an existing driver before changing between headed and headless mode.
 */
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawn, spawnSync } from 'node:child_process'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const shotsDir = join(root, '.scene-shots')
const offlineFile = join(root, '.scene-shots', '.offline')
const PORT = Number(process.env.SCENE_DRIVE_PORT ?? 9333)
// Each independent driver needs its own Chromium profile lock.
const profileDir = join(root, '.scene-shots', `.browser-${PORT}`)
const WEB = `http://localhost:${process.env.LANDNAM_WEB_PORT ?? 4320}`
const VIEWPORTS = { phone: [390, 844], landscape: [926, 428], ipad: [1180, 820], 'ipad-portrait': [820, 1180], desktop: [1440, 900] }

// Resolve the declared web development dependency, independent of global npm installs.
const require = createRequire(join(root, 'web', 'package.json'))
const { chromium } = require('playwright')

const [command, ...rest] = process.argv.slice(2)
const flag = name => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : null }
const positional = rest.filter((a, i) => !a.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--')))

// The browser runs in a detached `serve` process so it outlives each command.
if (command === 'serve') {
  const [w, h] = (flag('--size') ?? '926x428').split('x').map(Number)
  // Cloud workspaces may provide system Chromium without Playwright's browser cache.
  const executablePath = process.env.SCENE_CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
  const context = await chromium.launchPersistentContext(profileDir, {
    viewport: { width: w, height: h },
    headless: process.env.SCENE_DRIVE_HEADFUL !== '1',
    ...(executablePath ? { executablePath } : {}),
    args: [`--remote-debugging-port=${PORT}`],
  })
  context.on('close', () => process.exit(0))
  if (context.pages().length === 0) await context.newPage()
  // `offline on|off` flips a flag file; the browser's owner applies it, since
  // network emulation only lasts as long as the session that set it.
  let offline = false
  setInterval(() => {
    const want = existsSync(offlineFile)
    if (want !== offline) { offline = want; context.setOffline(want).catch(() => {}) }
  }, 200)
  await new Promise(() => {})
}

async function connect() {
  try {
    return await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`, { timeout: 1500 })
  } catch {
    mkdirSync(shotsDir, { recursive: true })
    spawn(process.execPath, [fileURLToPath(import.meta.url), 'serve', '--size', flag('--size') ?? '926x428'], { detached: true, stdio: 'ignore' }).unref()
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 250))
      try { return await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`, { timeout: 1500 }) } catch {}
    }
    throw new Error('Browser did not start')
  }
}

// Names for the Scene Monitor: which registered scene and mission are open.
// `open` records them in .scene-shots/current.json so later commands report them too.
const currentFile = join(shotsDir, 'current.json')

function describe(target) {
  const registry = JSON.parse(readFileSync(join(root, 'qa', 'scenes.json'), 'utf8'))
  const mission = (registry.missions ?? []).find(e => e.id === target)
  const scene = (registry.scenes ?? []).find(e => e.id === (mission ? mission.scene : target))
  if (!mission && !scene) return null
  return {
    sceneId: scene?.id ?? mission?.scene ?? '',
    sceneName: scene?.name ?? '',
    flow: scene?.flow ?? '',
    missionId: mission?.id ?? '',
    missionName: mission?.name ?? '',
    objective: mission?.objective ?? '',
    web: (mission ?? scene).web ?? '',
  }
}

function resolveRoute(target) {
  if (target.startsWith('/')) return target
  const info = describe(target)
  if (!info) throw new Error(`Unknown scene "${target}". Run: node scripts/scene.mjs list`)
  return info.web ? `/game/stage?preset=${encodeURIComponent(info.web)}` : '/game/stage'
}

function nextShot(label) {
  mkdirSync(shotsDir, { recursive: true })
  const n = readdirSync(shotsDir).filter(f => /^\d{3}-/.test(f)).length + 1
  return join(shotsDir, `${String(n).padStart(3, '0')}-${label.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}.png`)
}

async function settle(page) {
  if (page.url().includes('/game/stage')) await page.waitForSelector('[data-stage-ready="true"]', { timeout: 60_000 }).catch(() => {})
  await page.waitForTimeout(600)
}

if (command === 'close') {
  try { const b = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`, { timeout: 1500 }); await b.contexts()[0]?.close() } catch {}
  console.log('closed')
  process.exit(0)
}

if (!command || command === 'help') {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0])
  process.exit(0)
}

if (command === 'open') {
  // Account-free stage fixtures only need the web server. A missing backend
  // must not hold the scene driver behind the full-stack startup lock.
  const target = positional[0] ?? '/game/stage'
  const route = resolveRoute(target)
  let webReady = false
  if (route.startsWith('/game/stage') || route.startsWith('/game/studio')) {
    try {
      const response = await fetch(WEB + route, { signal: AbortSignal.timeout(60000) })
      webReady = response.ok
    } catch { /* Fall back to starting the stack. */ }
  }
  if (!webReady) {
    const ensure = spawnSync(join(root, 'scripts', 'ensure-stack.sh'), { stdio: 'inherit' })
    if (ensure.status !== 0) process.exit(ensure.status ?? 1)
  }
}

const browser = await connect()
const page = browser.contexts()[0].pages()[0] ?? await browser.contexts()[0].newPage()
// A CDP reconnect can restore Chromium's window dimensions. Reapply the
// chosen device size so a click or screenshot stays on the same viewport.
const viewportFile = join(shotsDir, `.viewport-${PORT}.json`)
try {
  const saved = JSON.parse(readFileSync(viewportFile, 'utf8'))
  if (saved.width > 0 && saved.height > 0) await page.setViewportSize(saved)
} catch { /* First use of this browser. */ }
const setViewport = async (width, height) => {
  await page.setViewportSize({ width, height })
  mkdirSync(shotsDir, { recursive: true })
  writeFileSync(viewportFile, JSON.stringify({ width, height }))
}
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push(String(e)))

let label = command
switch (command) {
  case 'open': {
    const size = flag('--size')
    if (size) { const [w, h] = size.split('x').map(Number); await setViewport(w, h) }
    const route = resolveRoute(positional[0] ?? '/game/stage')
    await page.goto(WEB + route, { waitUntil: 'domcontentloaded', timeout: 90_000 })
    mkdirSync(shotsDir, { recursive: true })
    writeFileSync(currentFile, JSON.stringify({ ...(describe(positional[0] ?? '') ?? {}), route }))
    label = `open-${positional[0]}`
    break
  }
  case 'click': {
    const target = positional.join(' ')
    const locator = target.startsWith('css=')
      ? page.locator(target.slice(4))
      : page.getByRole('button', { name: target, exact: false }).or(page.getByText(target, { exact: false }))
    await locator.first().click({ timeout: 10_000 })
    label = `click-${target}`
    break
  }
  case 'drag': {
    // Press, move in steps, release: how a person draws a box or drags a slider.
    const [x1, y1, x2, y2] = positional.map(Number)
    await page.mouse.move(x1, y1)
    await page.mouse.down()
    await page.mouse.move(x2, y2, { steps: 8 })
    await page.mouse.up()
    label = `drag-${x1}-${y1}-${x2}-${y2}`
    break
  }
  case 'tap': {
    const [x, y] = positional.map(Number)
    await page.mouse.click(x, y)
    label = `tap-${x}-${y}`
    break
  }
  case 'key': {
    const hold = Number(flag('--hold') ?? 0)
    if (hold > 0) { await page.keyboard.down(positional[0]); await page.waitForTimeout(hold); await page.keyboard.up(positional[0]) }
    else await page.keyboard.press(positional[0])
    label = `key-${positional[0]}`
    break
  }
  case 'signout': {
    await page.evaluate(async () => {
      localStorage.clear(); sessionStorage.clear()
      const dbs = (await indexedDB.databases?.()) ?? []
      await Promise.all(dbs.map(d => d.name && new Promise(done => { const r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = () => done(null) })))
    })
    await page.context().clearCookies()
    await page.goto(WEB + '/', { waitUntil: 'domcontentloaded', timeout: 90_000 })
    label = 'signout'
    break
  }
  case 'type': {
    await page.keyboard.type(positional.join(' '), { delay: 15 })
    label = 'type'
    break
  }
  case 'wait':
    await page.waitForTimeout(Number(positional[0] ?? 1000))
    label = `wait-${positional[0]}`
    break
  case 'size': {
    const [w, h] = (VIEWPORTS[positional[0]] ?? positional[0].split('x').map(Number))
    await setViewport(w, h)
    label = `size-${w}x${h}`
    break
  }
  case 'look': {
    const items = await page.locator('button, a, [role="button"], h1, h2, h3, [data-testid]').evaluateAll(els => els
      .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight })
      .map(e => { const r = e.getBoundingClientRect(); const t = (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 50); return `${e.tagName.toLowerCase()}${e.dataset.testid ? `[${e.dataset.testid}]` : ''} "${t}" @${Math.round(r.x + r.width / 2)},${Math.round(r.y + r.height / 2)}` })
      .filter(s => !s.includes('""') || s.includes('[')))
    console.log(`url ${page.url().replace(WEB, '')}`)
    console.log([...new Set(items)].join('\n'))
    break
  }
  case 'offline': {
    const on = positional[0] !== 'off'
    if (on) writeFileSync(offlineFile, '1'); else rmSync(offlineFile, { force: true })
    await page.waitForTimeout(600)
    label = `offline-${on ? 'on' : 'off'}`
    break
  }
  case 'shot':
    break
  default:
    console.error(`Unknown command "${command}". Run: node scripts/scene-drive.mjs help`)
    process.exit(2)
}

if (command !== 'look') {
  await settle(page)
  if (command === 'shot' && rest.includes('--all')) {
    const original = page.viewportSize()
    for (const [name, [w, h]] of Object.entries(VIEWPORTS)) {
      await page.setViewportSize({ width: w, height: h })
      await settle(page)
      const file = nextShot(`${name}-${w}x${h}`)
      await page.screenshot({ path: file })
      console.log(file)
    }
    if (original) await page.setViewportSize(original)
  } else {
    const file = nextShot(label)
    await page.screenshot({ path: file })
    console.log(file)
  }
}
if (errors.length) console.log(`console errors:\n${errors.slice(0, 5).join('\n')}`)
if (command !== 'look') {
  // Fields for the Scene Monitor step row (AGENTS.md, Cloud sessions); add caption and image.
  const at = new Date().toISOString()
  const vp = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  let current = {}
  try { current = JSON.parse(readFileSync(currentFile, 'utf8')) } catch {}
  const preset = new URL(page.url()).searchParams.get('preset') ?? new URL(page.url()).pathname
  const { sceneId = '', sceneName = '', missionId = '', missionName = '', objective = '' } = current
  console.log('monitor ' + JSON.stringify({ doc_id: at.replace(/[-:.]/g, ''), at, scene: sceneId || preset, sceneName, missionId, missionName, objective, preset, action: [command, ...rest].join(' '), viewport: vp ? `${vp.width}x${vp.height}` : '', errors: errors.slice(0, 5) }))
}
await browser.close() // disconnects; the served browser keeps running
