# Scene verification

The workspace-owned **Landnam Preview** extension is a thin web interaction surface. It opens a populated disposable sandbox fixture (not an account or saved player state), embeds one persistent preview panel, and shows its follower heartbeat. It never manages the local stack: run `make ensure` separately when needed. Its bridge turns ordinary game-screen targets and authoring-file changes into playable stage fixtures. Scene updates do not require reloading Cursor. Install `tools/landnam-preview/landnam-preview-0.1.5.vsix` locally during development.

Confirm a change by using the scene, never by writing an e2e test or scripted
flow. Locally the Landnam Preview panel is the surface; in a cloud session
`node scripts/scene-drive.mjs` (open, look, click, tap, key, shot) plays the
scene in one persistent browser and saves a screenshot per action (see "Cloud
sessions" in AGENTS.md). There is no e2e suite or separate test stack.

1. Run **Landnam Preview: Open** from the Command Palette. Its status bar item
   must read `Landnam Preview`, not its warning state.
2. Run a single authored scene: `node scripts/scene.mjs mining --check`.
   This sends the independent stage fixture to the registered follower, checks
   that the requested screen rendered (`[data-scene-rendered]`, not just the
   stage wrapper), and reports the actual viewport in the terminal and tab banner.
3. For a one-off interaction use
   `node scripts/dev-check.mjs --route /game/stage?preset=ui-mining --see "FIRE" --click "FIRE"`.
4. Inspect the real scene for readable text, usable controls, clipping, and
   whether the gameplay object is the thing being acted on.

`make test` runs the authoring check, the colocated Vitest suite and shared Go
core tests. Its output filters preserve failure exit codes. Run it before a
commit; for one file use
`cd web && npm run test:file -- <path>`.

Use a small source check only when it protects changed logic. The acceptance
check is the independent mission or scene fixture, not a repository-wide test
suite. Record the scene, viewport, and commands actually used in the Linear
handoff.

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

SSL-872 retired five such test files; Git history is their archive. Route
behavior remains covered by game-route, game-screens and screen-layouts tests.
The cycle-validation workflow runs the complete web suite once, including the
mission subset, and runs the authoring check in that same job.

## Verify a changed saved choice in the same slice

Start or reuse the local stack before implementing a saved feature. In the
cloud, keep `bash scripts/dev-local.sh` in a live execution session. Check
`http://localhost:8090/api/health`, `http://localhost:8096/api/health` and
`http://localhost:4320/api/backend-health`; the web endpoint must report both
backends healthy. Do not launch duplicates over an existing healthy stack.

Seed a disposable account once using the existing fixture that matches the
feature (from `web/`):

```sh
SHARED_PB_SEED_URL=http://localhost:8090 LANDNAM_PB_URL_OVERRIDE=http://localhost:8096 npx --yes tsx scripts/seed-dev-presets.ts ui-agency-gradient
```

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
