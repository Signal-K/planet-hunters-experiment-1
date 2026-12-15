# Landnam agent guide

Landnam ships only a Next.js web build. `AGENTS.md` is
canonical; area files point here. Keep work small, scene-first, and fast.

## Codex sessions

Start a playable local game from the repository root with `make dev`.
Run `make doctor` first if it does not start: it checks Node 24, the three
ports, disk space and the PocketBase binaries, then prints one fix per miss.
Wait for the launcher to print **Ready**, then open `http://localhost:4320/game`
on the same computer. Create an ordinary local account for saved gameplay.
On a cloud preview, use `make dev-cloud` (binds `0.0.0.0:4320` and proxies
both PocketBase stores through `/_dev/pb/*` on the preview origin).
Keep the launcher running and use Ctrl+C to stop it. Each checkout owns its
two PocketBase stores. Restart it to resume the same pilot.

Use the README’s **Play locally** prerequisites on a fresh computer. The build
needs Node 24, writable storage, and authenticated read access to the pinned
TakeOn source. The launcher selects Docker Compose or private binaries. This
is the default for Codex playthroughs, including saved-progress checks.

## Fast loop

1. Confirm you are on the current cycle branch: `cycle/<N>` for the active
   Linear cycle, the highest `cycle/*` on origin. Never assume a number.
   Inspect `git status --short`, and read the active Linear `SSL-*` issue plus
   its latest comment.
2. Find the authored scene or mission in `shared/authoring/`, then its web
   implementation from the map below.
3. Implement web before starting another slice.
4. Run the smallest relevant type/build or colocated test. Do not run broad
   suites by default.
5. Play the affected screen on the real `/game` route with the reusable local
   account, in the VS Code/Cursor Simple Browser. `node scripts/scene.mjs
   <scene> --check` is a render smoke check: it waits for the requested screen
   to render and reports its real viewport, but a mount is not proof. The stage
   fixture (`/game/stage?preset=`) is a debugging tool, not the acceptance path.
   There is no Playwright and no second test stack. One Cypress spec exists at
   Liam's request (Orionids badge chain; see Rules). Colocated Vitest tests cover
   logic. Neither replaces a played scene (cloud: `scene-drive.mjs`).

Open `http://localhost:4320/game/hub?follow=1` once using **Simple Browser:
Show**. `make ensure` starts the local stack if needed. The dev bridge follows
`scripts/preview-target.mjs`, so agents can route and exercise the tab through
`scripts/dev-check.mjs` without controlling the desktop.

## Cloud sessions (Claude Code remote, `CLAUDE_CODE_REMOTE=true`)

Liam follows these sessions from the Claude app, not an editor, so the work has
to be visible to him as it happens.

- One scene or flow at a time. Name it (its `qa/scenes.json` id) before
  editing, and finish, show and commit it before starting the next. Do not
  batch several scenes into one pass.
- Confirm a change by playing the scene, the way a person would:
  `node scripts/scene-drive.mjs open /game/<screen>` for the real route (or a
  scene id for its debugging fixture), then `look` (what is on
  screen and where), `click "<text>"`, `tap x y`, `key ArrowDown --hold 800`,
  `wait`, `shot --all`. One browser stays open between commands, so state
  carries over. Each action saves a screenshot; look at it.
- Show Liam the scene before the first edit and after every visible change on
  the Landnam Scene Monitor, https://claude.ai/artifact/3ZGpA51ywSzD3mXd9Dy1Hu
  (he keeps it open in the Claude app; every session posts to this one URL).
  Once per session: `Artifact` `action: "read"` on that URL (uploads to an
  artifact the session has not read are refused) and ArtifactData `get`
  `status/now` for its `version`. Per step: `scene-drive.mjs` prints a
  `monitor {...}` line; upload the screenshot (Artifact, `url` = monitor,
  `asset: true`, `file_paths`), then one ArtifactData `batch`: `set`
  `steps/<doc_id>` with that line's fields plus `caption` and `image: <asset
  url>`, and `update` `status/now` (`if_version`) with `{scene, sceneName,
  missionName, objective}` from the same line plus `{ticket, ticketTitle,
  ticketUrl}` from the Linear issue, `doing`, `waiting` (true when you need
  his answer) and `updatedAt`.
  The caption says what you did and what happened. The page source is
  `docs/scene-monitor/index.html`; republish it with `url` set to the
  monitor, never as a new artifact. SendUserFile (`display: "render"`) is
  the fallback. Send the three viewports
  (`shot --all`) before committing.
- Stop at each shown change long enough for feedback when Liam is responding;
  his feedback on the current scene beats the plan.
- Feedback that applies beyond the current scene is a rule: write it as a
  note in `notes/decisions/` and a line in `docs/agents/product.md` in the same
  commit, and mirror the note into Craft (folder Landnam decisions).
- Work on the real `/game` route with the reusable local account. Use the
  account-free stage fixture (`/game/stage?preset=`) only to debug one screen
  in isolation.
- Cloud sessions have no Docker stack and no running backend. Before driving a
  scene or checking a backend change, start the local one (add
  `LANDNAM_WEB_HOST=0.0.0.0` when a preview proxy must reach it):
  `LANDNAM_MINING_DEV=1 nohup bash scripts/dev-local.sh > /tmp/dev-local.log 2>&1 &`
  (shared PB :8090, Landnam PB :8096 with `LANDNAM_DEV_ANOMALIES=1`, web :4320),
  then check `/api/health` on both. `pocketbase/` here mirrors
  `tickets-please/backend/landnam`; port any backend change to both copies.
  `ERR_CONNECTION_REFUSED` in `scene-drive` means the stack is not running.
- Never write an e2e test or scripted flow to prove a change works. Driving
  the real scene with `scene-drive.mjs` is using the site; a spec file, test
  runner or long automated playthrough is not.

## Rules

- Work directly on the current cycle branch (`cycle/<N>`, matching the active
  Linear cycle); never push to `main`. One coherent ticket outcome
  is one commit. Use Linear for the task record and handoff.
- Web is the only supported target. Do not add desktop, Electron, Godot,
  or e2e test suites (Playwright/Cypress
  specs, scripted playthroughs). `scripts/scene-drive.mjs` drives the real
  scene by hand and is allowed.
  One Cypress spec exists at Liam's request: the Orionids badge chain,
  `web/cypress/e2e/orionids-chain.cy.ts` (`npm run test:cypress:orionids`,
  local stack only). `scripts/loop-play.mjs` is a third exception, also at Liam's
  request (27 Nov): it plays the core loop (Base, Map, launch, mine, debrief, silo)
  through `scene-drive.mjs` and writes a contact sheet to `.scene-shots/loop/index.html`.
  Do not add others.
- Every gameplay surface is an in-world scene, not a card grid. Every scene and
  mission must have an authored fixture and a deep link. Register it in
  `shared/authoring/qa/scenes.json`; `npm run sync:shared` writes the runtime
  registry and preview map.
- Scene and mission data lives in `shared/authoring/`; run
  `node scripts/authoring.mjs check` after changing it. Never hand-edit its
  generated runtime outputs.
- Use shared tokens only. Text is at least 14px and taps are at least 44px.
  Keep the shared HUD (except inside mining scenes, which show only the Menu
  button; see docs/agents/product.md), offline outbox, sign-in requirement, and real-scene
  interaction model intact.
- Do not use a user’s device or desktop. The editor Simple Browser is the
  supported interactive surface.
- Keep discovery bounded: `rg -n`, then read a small window. Do not open
  `web/package-lock.json`, generated theme files, assets, or build output.

## Verification

Web: `cd web && npm run typecheck`, then a focused `npm run test:file -- <path>`
when logic changed, and the changed screen played on the real `/game` route.
State exactly what ran and what was skipped; source checks never substitute for
a played scene.

## Saved-feature verification (Liam, 29 Nov 2026)

- For a feature that saves player choices or progression, prepare the existing
  local stack and one reusable seeded account at the start of the slice. Verify
  all three endpoints (shared :8090, Landnam :8096, web :4320) before opening
  the scene. Use `scripts/dev-local.sh` and the existing seed command; do not
  invent another runner or auth system.
- Keep the stack in a live execution session and retain its session ID. A
  background PID or successful web render does not prove both backends are up.
  Reuse a healthy stack and the account; do not rebuild/reseed every turn.
- Verify only the changed saved value: change it through the normal signed-in
  UI, observe sync, reload the normal route without `preset`/`preview`, and
  confirm the value. Do this within the feature slice, not as a separate
  recurring task or an excuse to replay every mission.
- If infrastructure fails, diagnose the actual endpoint/process once and make
  one targeted recovery attempt. Then record the exact failure and continue
  independent authorised work. Never keep handing back the same vague
  "signed-in persistence remains" caveat. Never claim proof not observed.
- No new e2e suite, verification tooling, permission request or mandatory
  repeated full-loop run is implied. See docs/agents/testing.md for commands.

## Commit

After a verified ticket outcome: inspect `git status --short`, stage the task
from the repository root with `git add .`, review the staged diff, then commit
without bypassing hooks. Subject format:

`🚀🐺 ↝ [SSL-123]: Concise outcome`

Use two distinct non-face emoji and every worked SSL key. Rebase and push to
the current `cycle/<N>` branch, then close the loop in Linear for every SSL key
in the commit:

1. Comment with the commit hash, the proof and the remaining caveats.
2. Set the status: **Done** when the ticket's outcome is shipped (caveats go in the
   comment, not in the status); **In Progress**
   only when part of the ticket is still unbuilt, and say what in the comment.
3. Make sure the ticket is in the current cycle; add it if it is not.

A pushed commit whose ticket still reads Todo or Backlog is unfinished work.

## Map

| Area | Web |
| --- | --- |
| Routing | `web/components/game/GameScreenRouter.tsx` |
| Independent scene | `web/app/game/stage/` + `web/lib/devPresets.ts` |
| Missions | `web/components/game/Mission*`, `web/lib/mission-flow.ts` |
| Mining | `web/components/game/screens/MiningScreen.tsx` |
| Scene contracts | `shared/authoring/` + `web/lib/engine/` |
| State and sync | `web/lib/game-state*.ts`, `web/lib/offline/` |

Read `notes/decisions/` (Liam's decisions, a ZenNotes vault; newest wins) and
`docs/agents/product.md` for product rules, `docs/agents/studio.md` for
scene authoring, and `docs/agents/testing.md` before calling a ticket complete.
