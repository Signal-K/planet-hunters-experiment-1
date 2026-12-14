# Scene verification

The workspace-owned **Landnam Preview** extension is a thin web interaction surface. It opens the real `/game` route with the reusable local account, embeds one persistent preview panel, and shows its follower heartbeat. It never manages the local stack: run `make ensure` separately when needed. Its bridge keeps ordinary game-screen targets on the real route; authoring-file changes open a stage fixture for debugging. Scene updates do not require reloading Cursor. Install `tools/landnam-preview/landnam-preview-0.1.5.vsix` locally during development.

Confirm a change by using the scene, never by writing an e2e test or scripted
flow. Locally the Landnam Preview panel is the surface; in a cloud session
`node scripts/scene-drive.mjs` (open, look, click, tap, key, shot) plays the
scene in one persistent browser and saves a screenshot per action (see "Cloud
sessions" in AGENTS.md). There is no e2e suite or separate test stack.

1. Run **Landnam Preview: Open** from the Command Palette. Its status bar item
   must read `Landnam Preview`, not its warning state.
2. Smoke-check one scene: `node scripts/scene.mjs mining --check`. This sends
   the stage fixture to the registered follower, checks that the requested
   screen rendered (`[data-scene-rendered]`, not just the stage wrapper), and
   reports the actual viewport. A pass proves the screen renders; it does not
   prove the real route or a saved value.
3. For a one-off interaction use
   `node scripts/dev-check.mjs --route /game/hub --see "Launch" --click "Launch"`.
   Add `?preset=` only to debug a fixture.
4. Inspect the real scene for readable text, usable controls, clipping, and
   whether the gameplay object is the thing being acted on.

## Run the scene check in a cloud session

`node scripts/scene.mjs <id> --check` needs two things: the dev server on
`http://localhost:4320`, and one browser page that runs the app and holds
`/game/stage?follow=1`. That page sends the follower heartbeat. Without it the
check prints `No live editor preview is registered`.

A bare cloud VM has no fonts. Chromium then stops on the first text layout with
`FATAL:third_party/skia/src/ports/SkFontMgr_FontConfigInterface.cpp: Not
implemented`, and the page closes. Install one font and a fontconfig file first:

```sh
mkdir -p ~/.local/share/fonts ~/.config/fontconfig ~/.cache/fontconfig
curl -fsSL -o ~/.local/share/fonts/DejaVuSans.ttf \
  https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf
cat > ~/.config/fontconfig/fonts.conf <<'EOF'
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>~/.local/share/fonts</dir>
  <cachedir>~/.cache/fontconfig</cachedir>
</fontconfig>
EOF
export FONTCONFIG_FILE="$HOME/.config/fontconfig/fonts.conf"
```

Install the browser once per machine:

```sh
npm i -g playwright && npx playwright install chromium
```

If Chromium stops with `error while loading shared libraries`, download the
packages it names and add the unpacked libraries:

```sh
cd /tmp && apt-get download libglib2.0-0t64 libnss3 libnspr4 libasound2t64 \
  libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libgbm1 libgtk-3-0t64 \
  libpango-1.0-0 libx11-6 libxcomposite1 libxdamage1 libxext6 libxfixes3 \
  libxkbcommon0 libxrandr2 libxshmfence1
for f in *.deb; do dpkg -x "$f" "$HOME/chromelibs"; done
export LD_LIBRARY_PATH="$HOME/chromelibs/usr/lib/x86_64-linux-gnu:$HOME/chromelibs/lib/x86_64-linux-gnu"
```

Keep one follower page open. This script runs in the background and prints
`ALIVE` every 5 s:

```js
// /tmp/follow.cjs
const { chromium } = require('playwright')
;(async () => {
  const ctx = await chromium.launchPersistentContext('/tmp/pw-follow', {
    headless: true, viewport: { width: 1440, height: 900 },
  })
  const page = ctx.pages()[0] || await ctx.newPage()
  await page.goto('http://localhost:4320/game/stage?preset=m1-hub&follow=1',
    { waitUntil: 'load', timeout: 60000 })
  console.log('FOLLOWER UP')
  setInterval(async () => {
    const state = await page.evaluate(() => ({
      href: location.href,
      rendered: document.querySelector('[data-scene-rendered]')?.getAttribute('data-scene-rendered') ?? null,
    })).catch(error => ({ error: error.message }))
    console.log('ALIVE', JSON.stringify(state))
  }, 5000)
})().catch(error => { console.log('FAIL', error.message); process.exit(1) })
```

```sh
NODE_PATH=$(npm root -g) nohup node /tmp/follow.cjs > /tmp/follow.log 2>&1 &
sleep 15 && tail -3 /tmp/follow.log
```

Run one scene, then every registered row:

```sh
node scripts/scene.mjs mission-log --check
node -e "const j=require('./qa/scenes.json');for(const s of [...j.scenes,...j.missions])console.log(s.id)" \
  | while read -r id; do node scripts/scene.mjs "$id" --check; done
```

The full sweep takes about 2 minutes for 78 rows. On 13 Dec 2026 all 78 passed.
A `FAIL` line also prints the page text, so the report shows what the screen
drew instead.

### Catch missing art by dwelling

`--check` returns as soon as the screen renders, so late image loads can escape it.
Some art is also loaded by a name scheme, not a literal path, and a static scan
misses it. Open every row, wait 2.2 s and record each 404:

```js
// /tmp/dwell.cjs — run with: NODE_PATH=$(npm root -g) node /tmp/dwell.cjs
const { chromium } = require('playwright')
const fs = require('node:fs')
;(async () => {
  const qa = JSON.parse(fs.readFileSync('qa/scenes.json', 'utf8'))
  const rows = [...qa.scenes, ...(qa.missions ?? [])]
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const log = []
  let current = ''
  page.on('response', r => { if (r.status() === 404) log.push(`${current}\t${r.url()}`) })
  for (const row of rows) {
    current = row.id
    await page.goto(`http://localhost:4320/game/stage?preset=${encodeURIComponent(row.web)}`, { waitUntil: 'load', timeout: 45000 })
    await page.waitForTimeout(2200)
  }
  fs.writeFileSync('/tmp/dwell.log', log.join('\n') + '\n')
  await browser.close()
})()
```

On 13 Dec 2026 this found no missing art across all 78 rows. The only 404 was
`/takeon-go/wasm_exec.js`, which `predev` generates with Go.

`make test` runs the authoring check, the colocated Vitest suite and shared Go
core tests. Its output filters preserve failure exit codes. Run it before a
commit; for one file use
`cd web && npm run test:file -- <path>`.

Use a small source check only when it protects changed logic. The acceptance
check is the real route played like a person; the fixture is a debugging tool,
not a repository-wide test suite. Record the route, viewport, and commands
actually used in the Linear handoff.

A change is accepted when all three hold:

1. The changed screen renders on the real `/game` route.
2. The changed value saves through the normal signed-in UI.
3. The same value is there after a reload without `preset` or `preview`.

## Mining timing checks (local only)

The scene driver takes 3 to 5 seconds per action, longer than the laser window (about 2 seconds at ground speed 56). To test a timed hit by hand, open `/game/stage?preset=m1-mining&miningSpeed=0.1` (ground at a tenth speed; `off` clears it; dev server on loopback only), poll `look` until the cue says FIRE NOW, then `tap 864 366` (the Fire button; a `click` never settles because the button pulses). `&scroll=0` holds the field still instead.

## Keep tests proportional

Keep behavioral checks for saves/migrations, offline queues, allocation and
payments, mission transitions, telescope production, reward eligibility and
shared authoring contracts. Use focused tests while editing; the full suite is
a commit/merge check, not a substitute for playing a scene.

Do not add tests that only search a component for a JSX tag, button label,
class name, exact font shorthand or the absence of retired files. They couple
refactors to implementation spelling and do not prove the screen works. Check
those changes in the playable fixture. Keep architecture/contract checks when
they protect a specific failure (for example, server/client import boundaries
or authored fixture coverage).

SSL-872 retired five such test files. This Stage 3 pass removed three more
(`loopScreenChrome`, `SurveySheet`, `ui-strings`) and the one source-text case
in `HubScreen.test.ts`; the remaining `readFileSync` tests read data, TOML,
schemas or architecture boundaries. Git history is their archive. Route
behavior remains covered by game-route, game-screens and screen-layouts tests.
The cycle-validation workflow runs the complete web suite once, including the
mission subset, and runs the authoring check in that same job.

## Verify a changed saved choice in the same slice

Start or reuse the local stack before implementing a saved feature. In the
cloud, keep `bash scripts/dev-local.sh` in a live execution session. The first
run downloads a pinned Go toolchain into `.tools/` and builds
`pocketbase/.bin`; no system Go is needed. Without Go the Takeon WASM build is
skipped and the app uses its fallback renderer. Check
`http://localhost:8090/api/health`, `http://localhost:8096/api/health` and
`http://localhost:4320/api/backend-health`; the web endpoint must report both
backends healthy. Do not launch duplicates over an existing healthy stack.

Seed a disposable account once using the existing fixture that matches the
feature (from `web/`):

```sh
SHARED_PB_SEED_URL=http://localhost:8090 LANDNAM_PB_URL_OVERRIDE=http://localhost:8096 npx --yes tsx scripts/seed-dev-presets.ts ui-agency-gradient
```

If the seed script stops on the `@takeon/solar-preview` export, use
"LOCAL: CREATE TEST ACCOUNT" on `/game` instead; it creates a reusable local
account without the seed runner.

This account is `dev-preset-ui-agency-gradient@example.com` with local-only
password `DevPreset123!`. Reuse it after setup; reseeding overwrites its saved
fixture and is not a reload check. Use a different existing preset for other
features when needed.

On the normal `/game` route, make the changed choice, observe sync, reload
without a stage/preset query, and confirm that one value. Record the observed
value/route once. Do not replay unrelated missions or reopen a completed check
unless the relevant save/auth code changes. Stage fixtures prove rendering;
unit merge tests prove their tested logic; neither is a signed-in reload.

If a service fails, inspect its actual process/log and the failing health
endpoint, attempt one targeted restart, then report the specific blocker once.
Continue other authorised work instead of repeatedly carrying an unspecified
persistence task between turns. Never label unobserved verification as passed.
