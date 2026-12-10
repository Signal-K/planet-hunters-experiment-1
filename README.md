# Landnám

Landnám is a scene-first space-program game for the web. Scenes and missions
are authored once and can be launched independently.

## Start and inspect a scene

```sh
make ensure
node scripts/scene.mjs list
node scripts/scene.mjs orionids-shower-mining --check
```

Open `http://localhost:4320/game/hub?follow=1` in VS Code/Cursor **Simple
Browser: Show** once. The scene command routes that tab to an isolated fixture
and the check command reports whether it mounted. For a one-off interaction,
use `node scripts/dev-check.mjs --route <route> --see <text> --click <text>`.

No Chromium, Chrome, Playwright, Cypress, browser test stack, or screenshot
matrix is required or installed.

## Build

```sh
cd web && npm run typecheck && npm run build
```

Run a focused colocated test only when it covers changed logic. See
[AGENTS.md](AGENTS.md) for the short workflow and
[shared/authoring/README.md](shared/authoring/README.md) for the scene/mission
source model.

## Local mission sandbox

This is the account-free, disposable local tool for trying the existing
mission screens. From the repository root, start it with one command:

```sh
make sandbox-local
```

Open the printed loopback address. No PocketBase, login, remote catalog,
production save, analytics, or staging service is used. The launcher binds to
`127.0.0.1` and clears auth and analytics keys. If a real Go compiler is on
`PATH`, it prepares the repository-pinned Takeon terrain runtime first; if not,
it still starts the existing mission screens and reports that terrain assets
were not rebuilt. (This avoids mistaking desktop applications named `go` for
the compiler.) If web dependencies are absent, it runs `npm ci` against
`web/package-lock.json`.

Useful existing fixtures (add `&localSave=1` to keep a disposable browser-local
save; append `&reset=1` once to restart that fixture):

| Fixture | Local route | Current support |
| --- | --- | --- |
| Close scan | `/game/stage?preset=sandbox%3Aui-location-scan` | Existing scan scene; satellite preparation remains available. |
| Rover delivery | `/game/stage?preset=sandbox%3Asandbox-rover-deployment` | Mission board fixture with raw stock. The current rover contract is disabled; no end-to-end rover deployment is playable here. Recipes are not marked complete or bypassed. |
| Moon mining, low-market prices | `/game/stage?preset=sandbox%3Asandbox-mining-price-low` | Same self-directed Moon mining start and raw stock as the high-market profile; local 0.85× price snapshot. |
| Moon mining, high-market prices | `/game/stage?preset=sandbox%3Asandbox-mining-price-high` | Same mission, raw stock, and starting state; local 1.18× price snapshot. This changes only the test fixture's published quotes, not pricing formulas or client payouts. |
| First outpost | `/game/stage?preset=sandbox%3Asandbox-outpost-preview` | Mission-board preview only; establishment flow is not implemented. |
| Delivery not ready | `/game/stage?preset=sandbox%3Asandbox-delivery-not-ready` | Explicit test fixture only; it does not implement progression gates. |
| Delivery ready | `/game/stage?preset=sandbox%3Asandbox-delivery-ready` | Explicit test fixture only; it does not establish a player settlement or unlock deliveries. |

Run the static shadow-pacing report with custom distance and complexity
factors (these are shadow units, separate from the sandbox's ₣5B test purse):

```sh
node web/scripts/landnam-sandbox-report.mjs 1 1
node web/scripts/landnam-sandbox-report.mjs 1.5 1.25
```

The manifest in `web/lib/devPresets.ts` keeps the scan, rover, outpost, and
ready/not-ready delivery scenarios repeatable. Neptune is an economics-only
row. The report does not alter in-game mission prices. Terrain scenes that
need Takeon's off-Earth renderer are outside this account-free launcher; new
scene work still requires reviewed wireframes and independently placed
Takeon game objects before implementation.

### Mission lifecycle pricing experiment

The same local Moon platinum client contract is available with either
`sandbox-economy-flat` or `sandbox-economy-proportional` in the route's
`preset` parameter. These exact local fixtures wire the quote into the real
launch debit and cargo settlement credit; the normal save path does not carry
the quote or change production pricing. The sandbox still provides the
disposable ₣5B test purse and uses the ordinary mining, cargo, and settlement
steps. Run `node web/scripts/landnam-sandbox-economics-report.mjs 25680000`
to inspect the 3×3 distance/complexity shadow matrix using this fixture's
₣25.68M reference payout. Neptune scan (tier 3×1) and Mars outpost (tier 1×3)
are shadow rows, not playable routes.

The flat-plus-variable model charges ₣75,000 + ₣25,000 per tier product and
credits the reference payout plus ₣250,000 and 4% of reference per tier
product. The proportional model charges 8% and adds 12% of reference per
tier product. In the real Moon contract, tier 1×1 therefore quotes ₣100,000
launch / ₣26,957,200 credit under flat-plus-variable, and ₣2,054,400 launch /
₣28,761,600 credit under proportional. The formulas make distance 3×complexity
1 equal to distance 1×complexity 3 in each model. At tier 1×1, proportional
nets ₣150,000 less after the launch fee; higher tier products increasingly
favor the proportional model's credit but also make its launch cost grow much
faster. Rover, outpost construction, and
settlement/silo delivery remain unsupported by player flows; their manifest
rows are previews/explicit test states, not progression shortcuts.

## Local mining sandbox

Install Go 1.25.6+, Node.js 22+ and npm. From this repository root:

```sh
npm --prefix web ci
make dev-mining
```

Open http://localhost:4320/game?dev=1 and sign in with either local pilot:

| Pilot | Email | Password |
| --- | --- | --- |
| A (map ready) | dev-preset-ui-mission-board@example.com | DevPreset123! |
| B (base ready) | dev-preset-telescope-hub@example.com | DevPreset123! |

Use a private browser window for the second pilot. Open the Solar System map,
select the asteroid or comet, Send ship, Begin mining, then stop the marker in
three pockets and Deliver. See the mineral totals on Community Research's
weekly page. The local map's Dev targets menu can spawn replacement targets
and a 30-second comet for checking expiry.

This mode runs shared auth on 8090, Landnam PocketBase on 8096 and Next.js on
4320. All auth and game API URLs point to localhost; Clerk is disabled.
It uses isolated, gitignored data under `pocketbase/pb_data/mining-dev/` and
`pocketbase/pb_data_shared/mining-dev/`. Restarting preserves claims and
receipts and replenishes missing live target types. The two named fixture
accounts are reseeded on startup, so use them for disposable tests.

Stop with Ctrl+C. Ports must be free before startup. Override with
`SHARED_PB_PORT`, `LANDNAM_PB_DEV_PORT`, and `LANDNAM_WEB_PORT` if needed.
The first run downloads Go modules and the existing preset seeder's `tsx`
runner. The mining challenge works without optional Takeon terrain assets;
map globes use their existing fallback appearance when those assets are absent.

Account-free Takeon mining previews: [asteroid](http://localhost:4320/game/stage?preset=ui-timed-asteroid) · [comet](http://localhost:4320/game/stage?preset=ui-timed-comet). These disposable scenes never write to the weekly treasury.
