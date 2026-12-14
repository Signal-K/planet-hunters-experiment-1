# Landnam codebase audit — 13 December 2026

Scope: the whole repository at `cycle/12` (`420f00776`). This audit answers the four
reported problems: agents test slices instead of the game, the codebase is too big,
change is slow, and much of the code and instructions is orphaned or disjointed.

Method: counts from `git ls-files`, a static import graph over `web/`, four parallel
read-only deep dives, and four commands run on a clean checkout. No player-visible
change was made. The two things I could not do are listed at the end.

---

## 1. Verdict

All four complaints are confirmed. They share one root cause.

**The verification system points away from the game.** The instructions, the registry
and the check script all treat a seeded standalone fixture as "using the site". The
real signed-in loop is an exception that agents are told to avoid. So agents do what
the system rewards: they run the suite, or open a preset that stands alone. The
registry that feeds those presets is stale, and the check only tests that the wrapper
mounted, so a blank screen passes.

| # | Complaint | Evidence in one line |
| --- | --- | --- |
| 1 | Agents test slices, not the game | 14 instruction passages route verification to a seeded fixture, 5 to unit tests, **0** make the real app the default. `scene.mjs --check` asserts only the stage wrapper. **38** registered scenes set a retired screen that the router silently swaps for the Base. |
| 2 | Too much code | 2,691 tracked files, 158 MB. 76,251 web LOC, 33,400 Swift LOC that no rule allows building, 107.8 MB of PNG, 43,340 words of markdown. |
| 3 | Slow change | One screen change sits behind a **319-module, 44,798-LOC** import graph. A new mission type needs **13 edits** and **5 registries** in sync. The suite and lint are both red on a clean checkout. |
| 4 | Orphans and drift | 44 dead web files (4,512 LOC), 272 dead exports, 411 dead CSS classes, 12 instruction references that are broken or point at dead code, a design skill that says the game is in Godot, and an iOS rule that the folder beside it contradicts. |

Typecheck is **11 s** and the full suite is **24 s**. Compile speed is not the problem.
Finding 3 is about how many files and gates a change must pass, not CPU time.

---

## 2. What I ran

| Command | Result | Time |
| --- | --- | --- |
| `cd web && npm run typecheck` | exit 0 | 11 s |
| `cd web && npx vitest run` | **exit 1** — 2 failed, 243 passed, 1 skipped (1,495 tests) | 24 s |
| `cd web && npm run lint` | **exit 1** — 27 font-floor errors in 10 `native/` files | < 1 s |
| `node` import-graph script over `web/components`, `web/lib`, `web/app` | 488 source files, 81 with no importer | — |

The two failing tests on a clean checkout of the current cycle branch:

1. `web/lib/scene-registry-parity.test.ts` — `flight-base -> sandbox-transit-base` is
   in `qa/scenes.json` but not in `devPresets`.
2. `web/lib/authoring/contracts.test.ts` — expects route gaps for `probe-scan`,
   `probe-watch`, `radio-meteors`, `sky-pointing`; gets none, because those screens
   were retired.

`npm run lint` fails before it reaches typecheck, on `native/App/Screens/*.swift`.
Four of its seven steps (`verify:native-text-floor`, `verify:native-tap-targets`,
`verify:native-contrast`, and the hue check) scan a folder the root rules say is out
of scope. The gate can never be green while both rules stand.

**Consequence:** an agent that follows the instructions runs two commands that fail
for reasons unrelated to its change. The rational next move is to ignore them. That
is how "verified" came to mean "the preset mounted".

### The check that lets the wrong screen pass

`scripts/scene.mjs:52` runs `dev-check.mjs --route <stage> --see '[data-stage-ready="true"]'`.
That attribute is set by the stage wrapper, not by the screen. So:

- `web/game-context.tsx` applies a preset with `setState({ ...DEFAULT_STATE, ...preset })`,
  a raw spread that skips `repairStateRoute` in `web/lib/game-state.ts`.
- A preset whose `screen` is in `RETIRED_SCREENS` therefore sets a screen that no
  longer exists in the router.
- `ScreenContent` (`GameScreenRouter.tsx:73-80`) swaps 9 retired screens to `hub`, so
  the Base renders under the preset's name. One retired id, `launchpad`, reaches
  `default: return null`.
- The wrapper still mounts and sets `data-stage-ready`. The check reports success.
- `web/lib/game-screens.ts` lists 17 `RETIRED_SCREENS`; `web/lib/game-types.ts` still
  declares 10 of them in the `Screen` union.

**38 of the 111 registered rows** are affected, not the 13 first reported here. This
file originally listed only the scenes whose ids name the retired screen; it missed
rows that reach one through a shared preset. Counted from the code:

- TESS and instruments: `tess`, `tess-training`, `tess-pointing`, `galaxy`,
  `tess-receipt`, `instrument-hub`, `control-station`, `second-ground-telescope`,
  `craft-service`, `probe-hub`, `agency-programme`, `discovery-follow-up`,
  `discovery-follow-up-readings`.
- Asteroid and Saturn: `asteroid`, `asteroid-discovery`, `saturn`,
  `saturn-storm-search`.
- Community research: `community-research`, its three event rows, its Geminids and
  LEO-1 rows, `sky-pointing`, `agency-research`, and the four `research-passport`
  rows (that feature's preset still sets `community-research`).
- Probes: `probe-scan`, `probe-watch`, `probe-subsurface`, `probe-science`,
  `probe-receipt`.
- Radio meteors: `radio-meteors`, `radio-meteors-leo1`, `radio-receipt`,
  `radio-receipt-pending`.

37 preset cases set a retired screen; the rest reuse one of those presets.

**Resolved, 13 Dec:** the 38 rows are deleted, not parked. So are the 37 preset
cases, 9 authored scenes and 9 fixtures (`asteroid-discovery`, `community-research`,
`galaxy`, `instrument-hub`, `probe-scan`, `probe-watch`, `radio-meteors`,
`saturn-storm-search`, `sky-pointing`), and the `galaxy` step of the
`launch-telescope` flow. The registry is 73 rows, and `scene-registry-parity` now
fails when a row's preset sets a screen outside `GAME_SCREENS`.

The check was observed on a real Chromium 160 with the local stack:

```
$ node scripts/scene.mjs mission-log --check
PASS adhoc (0.1s, 1440x900)

$ node scripts/scene.mjs control-station --check   # row before it was deleted
FAIL adhoc (4.0s, 1440x900) step 0: never saw "[data-scene-rendered]"
page text: Launchpad Agency hub Menu ₣150.0M 14:43 1 ? Launch
```

The FAIL is the intended proof: the router drew the Base under the preset's name
and never set the attribute. The rows that did this are now gone.

A full sweep of all 78 registered rows (73 scenes, 5 missions) printed
`DONE pass=78 fail=0`. The setup needed to repeat it is in
`docs/agents/testing.md`, section "Run the scene check in a cloud session".

---

## 3. Finding 1 — verification drifted off the game

### 3.1 What the instructions say

The chain is `AGENTS.md` → `docs/agents/product.md` → `notes/decisions/` (74 notes) →
`docs/agents/testing.md` → `studio.md` → `scene-tree.md`, plus 4 area files, 5
`CLAUDE.md` pointers, 4 skills, 2 cycle notes and 11 specs: **~40 files in 8 locations,
10,046 words** in the base chain and **30,210** if every pointer is followed.

How each passage defines "test":

| Meaning | Passages |
| --- | --- |
| Seeded standalone fixture / stage preset | 14 — `AGENTS.md:18-21, 36-42, 64-65, 73-75, 90`; `web/AGENTS.md:7-9`; `testing.md:5-9, 11-19, 26, 30, 33`; `workflow.md:17-23`; `qa/README.md:11-15`; `README.md:12-19`; both `.claude/skills` |
| Run the unit suite | 5 — `AGENTS.md:15-16`; `testing.md:21-25`; `web/README.md:36`; `Makefile:test`; 9 CI workflows |
| **The real signed-in game loop** | **0 as the default.** 6 mentions, all restrictive: "Open … **once**" (`AGENTS.md:23`), "use a local account **only** … before a commit that touches it" (`:64`), "Verify **only the changed saved value**" (`:124`) |

Three passages actively push the follower away from the real app:

- `AGENTS.md:64`: "Work in the account-free stage fixture (`/game/stage?preset=`). Use
  a local account only to check the signed-in path".
- `AGENTS.md:73-75`: "Never write an e2e test or scripted flow… Driving the real scene
  with `scene-drive.mjs` is using the site". But `scene-drive.mjs` and `scene.mjs` both
  resolve every target to `/game/stage?preset=`.
- `scripts/preview-target.mjs:14-17`: "the follower … **must never open one of the
  authenticated `/game/<screen>` routes**".

`AGENTS.md` also contradicts itself on tests. Line 19 says "No Playwright, Cypress spec,
e2e suite, or second test stack exists in this repository". Line 86 says "One Cypress
spec exists at Liam's request". Meanwhile 246 test files and 1,495 cases exist, and
`testing.md:21` says `make test` must run before a commit.

### 3.2 What the tests actually cover

- 24 test files read source text with `readFileSync` and assert on JSX strings, class
  names or the absence of retired files. `testing.md` explicitly bans this style.
- `web/components/layout/loopScreenChrome.test.ts` has an `it.each` whose filter removes
  all four names it was given: the block registers **zero** cases.
- 13 modules have their **only** importer in a test file (2,117 LOC). They look live,
  their tests pass, and no player can reach them.
- `MiningCanvas` logs `[MiningCanvas] init failed: Failed to parse URL from
  /game/scenes/mining.scene.json` during the suite. The tests keep going, so a broken
  Pixi scene is invisible.

### 3.3 Why agents behave this way

This is not laziness. The written loop has ten steps before a change can be shown
(section 5). Step 5 says "open the affected scene", and the only supported way to do
that is a fixture that the tooling forbids from being the real app. An agent that
wants a green result has three cheap options: run the suite (24 s), run `--check`
(mount only), or trust the fixture. All three return success without proving that a
player can play.

---

## 4. Finding 2 — size

| Area | Files | Size | Notes |
| --- | --- | --- | --- |
| `web/` | 1,417 | 76,251 ts/tsx LOC + 12,095 CSS LOC | 245 test files (15,948 LOC) |
| `native/` | 713 | 33,400 Swift LOC, 54.5 MB | 51 test files; **no CI job builds or tests it** |
| `.agents/` | 83 | 4.9 MB | design kit: 13 fonts, 34 images, Godot prompts |
| `docs/` | 110 | 21.7 MB | 26 markdown + audits, PDFs, 20 MB archive |
| `pocketbase/` | 83 | 433 KB | live backend; `main.go` 1,411 lines |
| `notes/` | 78 | 119 KB | 77 md (74 decisions, 2 cycles, 1 README), 18,281 words |
| `tools/` | 26 | 284 KB | Blender kit, 2 VS Code extensions, 3 `.vsix` |
| `specs/` | 11 | — | **7 are broken symlinks** into a missing `.knowns/` |
| `games/haphazard-martians` | 0 | — | gitlink only; submodule not initialised |
| `workspace/` | 1 | 2.2 KB | one stray planning file |

Assets: 957 tracked PNG = 107.8 MB. 505 are in `web/public`; about 307 are not
referenced by any web source (~23.7 MB). 10 tracked `.tgz` = 30.8 MB, including two
versions of the Takeon engine declared at once (`0.2.9` and `0.2.5`).

`web/lib` is 390 `.ts` files. Five clusters carry 55% of the LOC: `data` (68 files,
7,701), `engine` (29, 6,118), `authoring` (36, 3,935 — a TOML editor and schema),
`systems` (34, 3,791), `contexts` (15, 3,329 — all state plumbing). Support code
(`authoring` + `contexts` + `offline`) is about as heavy as the game code.

The `native/` rule is the clearest contradiction in the repository. Root `AGENTS.md`
says "Landnam ships only a Next.js web build" and "Do not add iOS". `native/AGENTS.md`
gives an `xcodebuild` command. `notes/decisions/iOS is out of scope for three weeks
(2026-11-26).md` says "No Swift, no native fixtures, no iOS builds" — and 21 native
commits landed after that note, the last on 2026-12-08. Native also keeps features the
notes say were deleted: build screen, subsurface, hangar, rocket builder, market,
refinery, Friends, narrative ledger.

`native/` is 21% of the tracked files, 35% of the bytes, and the largest untested area
in the repository.

---

## 5. Finding 3 — why change is slow

### 5.1 The read surface

Measured transitive import closure:

| Entry point | Modules | LOC | Source |
| --- | --- | --- | --- |
| `web/components/game/GameScreenRouter.tsx` | **319** | **44,798** | 2.1 MB |
| `MissionOperationRoutes.tsx` | 280 | 40,426 | 1.8 MB |
| `MiningScreen.tsx` | 162 | 22,694 | 1.0 MB |
| `devPresets.ts` | 153 | 23,973 | 1.1 MB |

An agent that must "resolve a mechanic from the real component" has to load ~45k LOC
to understand one screen. Past a few thousand lines that stops being reading and
becomes guessing.

### 5.2 The write surface

To add one mission type you edit **13 places**: the TOML source, two generated JSON
files (not by hand), `data/missions.ts`, the new `missions/*.tsx`, both mission
registries, `MissionDefinition.tsx`, `game-types.ts`, `GameScreenRouter.tsx`, one
route file, `qa/scenes.json`, `scripts/preview-target.mjs`, `web/lib/devPresets.ts`,
and a test.

To add one mining deposit kind you edit **11 files** across **5 registries**.

Five registries describe the same set of scenes, and they disagree:
`qa/scenes.json` (111 entries), `web/lib/devPresets.ts` (124 cases), `scripts/preview-target.mjs`
(41 hand-kept rows), `GAME_SCREENS` (13) and the `Screen` union (23). The test failure
in `scene-registry-parity` is that disagreement, caught late.

### 5.3 State

One React context with a value object of ~75 keys, composed from 9 hooks, with
**87 `setState` call sites**. Ten modules handle persistence. One saved value
(`addStamp`) is written from **8 files**, five of them inside `useGameLoop.ts`.
`useGameLoop` (1,296 lines, 54 imports) mixes persistence, domain rules and UI exits.
`useAuthSync` (1,183) mixes auth, migration and storage.

`lib/contexts` has 4 hooks (236 LOC) that nothing imports. The folder is 3,329 LOC.

### 5.4 The gates

A normal change needs about 8 steps: `make ensure`, `predev` (needs Go and a network
fetch of the Takeon toolchain at a pinned SHA), typecheck, a focused test, the scene
check in a browser, `authoring check` if `shared/` moved, `npm run lint` (7 steps) and
often `make test`. Two of those are permanently red (section 2), and `predev` cannot
run at all in a cloud session because Go is not installed.

`npm run test:file -- <path>` is safe, but `npm run test:file` with no path is
`vitest run`, which silently runs the whole suite (246 discovered files). A typo turns
a 1-second check into the whole suite.

CI itself is in good shape: `ci.yml` is path-filtered and honest. But 10 of ~24
expanded jobs across the 9 workflows start a runner on every push and do nothing
(`science-retirement.yml` 9 jobs, `ssl-695-cypress.yml` 1 — all gated behind
`workflow_dispatch`). Two workflows serve code that is not the game.

---

## 6. Finding 4 — orphans and drift

### 6.1 Dead code in `web/`

| Measure | Count |
| --- | --- |
| Source files with no importer (outside route entries) | 48 |
| Confirmed dead (no importer anywhere) | **31 files, 2,395 LOC** |
| Dead in production, kept alive by its only test | **13 files, 2,117 LOC** |
| Total production-dead | **44 files, 4,512 LOC** |
| Exported symbols used nowhere | **272 in 123 files** |
| CSS classes defined, never referenced | **411 of 1,446 (28%)**; `globals.css` 243/438 (55%) |
| `qa/scenes.json` web ids with no preset | 0 |
| Presets never registered | 25 |
| Registered scenes that open a retired screen and show the Base instead | 38 of 111 |

The method was a static import graph resolving relative and `@/` specifiers. The
deep dive found no computed `import()` and no re-export, so the "dead" set is not
hidden behind a dynamic lookup. Before deleting, confirm each path with `rg`: a symbol
can also be reached by a string key.

Largest dead files: `screens/SkyPixels.tsx` (380), `lib/capture/classificationCapture.ts`
(253), `lib/hooks/useBaseCamera.ts` (186), `screens/CommunityBallots.tsx` (157),
`ui/TopBar.tsx` (152), `lib/contexts/useInstrumentFeedNotifications.ts` (124),
`lib/authoring/agent-prompt.ts` (106).

Retired surfaces still shipped:

- 10 retired screen ids remain in the `Screen` union, 17 in `RETIRED_SCREENS`.
- The preview starter save still places `refinery` and sets `agencyLevels.refining`.
- "Stash" is player-visible in `MissionPlannerScreen.tsx:84` and
  `MissionBoard.tsx:1054-1058`, though `product.md:107` says it is gone.
- `lib/deferred-features.ts` holds one constant, read only by a markdown file.

### 6.2 Instructions that point at dead code

This is the join between complaint 1 and complaint 4. The rules name files that no
longer exist or that nothing imports:

- `product.md:13` — "typecheck fails" without `web/lib/narrative-surface.ts` (35 LOC, test-only).
- `product.md:14` — `web/lib/data/narrative-ledger.ts` (missing).
- `product.md:43` — `web/components/game/GameApp.tsx` (missing).
- `product.md:52` — `MiningControls.tsx` (wrong path; it is under `screens/`).
- `product.md` — `shared/community/site.json` (no such folder).
- `product.md:108` — "every sky view is built on `SkyMapBase`" (dead).
- `product.md:72` — community votes via `CommunityBallots.tsx` (dead).
- `docs/STYLE.md:7` — the dock built from `BaseDock` (test-only).
- `docs/design/game-theme-spec.md` — `RoadRover`, `Building`, `BaseLayerScene` described as live.
- `native/AGENTS.md:9` — `native/Landnam.xcodeproj` (missing; only `project.yml` exists).
- `.cursorignore:80`, `.ignore:78` — `scripts/cloud-shot.mjs` (missing).
- 7 of 11 `specs/*.md` are symlinks into a missing `../.knowns/docs/`.

`docs/agents/scene-tree.md` calls itself "a map of what exists today" and says 67 scene
ids and 24 router screens. The registry has 111 and the router has 13 `case` statements.

### 6.3 A skill that describes a different game

`.agents/skills/landnam-design/` is 83 files and 4.9 MB. Its `README.md:3` says the game
is built in **Godot 4.5+**, "ships mobile-first in **landscape**" and "runs across
mobile, web and desktop". It defines its own palette (`--ln-amber #f5a623`), its own
text floor (18px where the rules say 14px) and its own fonts. It ships
`GODOT_TUTORIAL_PROMPT.md`, `GODOT_HOME_SCENE_PROMPT.md` and `godot-icon.svg`. Last
touched 2026-10-16; the repository stopped using Godot long before that.

An agent that discovers a skill named `landnam-design` is taught the wrong engine, the
wrong orientation and the wrong palette before it reads `AGENTS.md`.

Similarly, `docs/STYLE.md` says "Pixel art only", "no orange anywhere" and "no refinery".
Kit v7, the deep dusk palette and the cycle-11 removals all contradict it.

---

## 7. What is healthy — keep this

- `ci.yml` is path-filtered, has a single required gate and does not waste runners.
- `notes/decisions/` is a real decision log with dates, replacements and reasons. It is
  the most valuable document set in the repository. It needs an index, not deletion.
- The scene fixture idea is right. The failure is that it replaced the game instead of
  supplementing it.
- `scene-drive.mjs`, `dev-check.mjs` and the Simple Browser follower are the right tools
  used for the wrong target.
- Typecheck (11 s) and the suite (24 s) are fast. Speed comes from cutting steps and
  read surface, not from build tuning.
- `pocketbase/` is small, tested in CI and correctly the only state store.

---

## 8. Recommended order

Ordered by risk removed per hour. Stages 0 and 1 touch no player-visible code.

### Stage 0 — stop the false green (about half a day)

1. Make `scene.mjs --check` assert something the screen renders (a scene id, a heading,
   a control), not the wrapper attribute. Today it proves nothing.
2. Fix the two failing tests, or delete them if the surface is retired.
3. Fix `AGENTS.md:19-20` (the false "no Cypress" sentence) and pick one test policy.
4. Make `npm run lint` scan only `web/`, or delete the three native verifiers. It cannot
   be green while the iOS rule stands.
5. Repair the preset path: run presets through `repairStateRoute`, or drop the 13
   retired-screen fixtures from `qa/scenes.json`.
6. Delete `docs/agents/scene-tree.md` or regenerate it. It is 66% wrong.

Items 1-5 are done (13 Dec, in this audit's Stage 0). Item 1 now sets
`data-scene-rendered` in `ScreenContent` and `scene.mjs --check` waits for it. Item 2
fixed the preset list and the stale route-gap assertion. Item 3 scoped `npm run lint`
to web. Item 4 corrected the Cypress sentence in `AGENTS.md`. Item 5 deleted the 38
retired rows with their 37 presets and 9 authored scenes; the check now passes for
every row and was seen to PASS and FAIL on Chromium (section 2). Item 6 remains.

### Stage 1 — delete dead weight (one day, no player risk)

| Item | Size | Action |
| --- | --- | --- |
| 44 dead web files | 4,512 LOC | Delete, with the 764 LOC of tests that only cover them |
| 411 dead CSS classes | ~28% of 1,446 | **Done 13 Dec**: 6 dead modules deleted, 343 unused class rules removed after a before/after browser pass |
| 10 retired ids in `Screen` | — | Remove; keep `LEGACY_SCREEN_IDS` for saved state |
| `specs/` | 11 files, 7 broken | Delete the folder |
| `.agents/skills/landnam-design/` | 83 files, 4.9 MB | Archive outside the repo |
| `docs/STYLE.md`, `settings-style.md`, `visual-style-audit-2026-10.md`, `native-audit/AUDIT.md`, `ship-room-sprite-reference` | 5 files | Delete; they describe retired direction |
| `games/haphazard-martians` gitlink, `.gitmodules` entry, `martians-deploy.yml` | 0 files | Delete the submodule entry |
| `workspace/audit/README.md` | 1 file | Delete |
| `tools/landnam-preview/landnam-preview-0.1.1.vsix` | binary | Delete |
| 10 dispatch-gated CI jobs | — | Delete; they start runners to do nothing |
| 307 unreferenced `web/public` PNGs | 23.7 MB | Delete after one asset reference pass |

**Started 13 Dec.** The import graph found more than the 44 first reported: 60 dead
source files (5,962 LOC) and 28 tests that covered only them (1,750 LOC). They are
deleted, with 65 dead exports in 32 files. The set includes whole dead clusters:
the Control Station, instrument feeds and subject loaders, ballots and consensus,
the citizen-science ingest scripts, and the unused stage UI. Three authoring CLI
entry points, the seed script and the config files were kept because scripts run
them. The scene check still passes (`mission-log`), and typecheck, vitest and lint
are green.

A second group deleted `specs/`, the 4.9 MB design skill, the 0.1.1 VSIX, three
retired style documents, the martians submodule entry and its deploy workflow, and
four workflows that only ran dead pipelines or dispatch-only jobs. It also deleted
58 PNGs (5.8 MB) with no reference in code, the asset manifest or any data file. The
first pass also caught what a plain name scan misses: the laser textures are built
from a name scheme, so they were restored after the browser showed 404s. The Base
and mining scenes render in Chromium after the pass.

The CSS pass is done. A fresh scan found 355 unused class names of 1,135. Six CSS
modules had no importer and were deleted. A brace-aware script removed the rest by
selector and kept comments, `@media` and `@font-face` blocks intact: 20 files
changed, 2,611 lines deleted. The scan first removed `.backend-status--online` and
`.backend-status--offline`, which `BackendStatus` builds as
`backend-status--${health}`, and the `ln-scene-panel--` and
`earth-base-structure--` families; the script now keeps every class with those
prefixes. Six screens (Base hub, Mission Board, mining, Mission Planner, debrief,
flight) were screenshotted before and after in Chromium and look unchanged. The
scan now reports no unused rule; the only leftovers are words in comments. Lint,
typecheck, vitest and the authoring check pass. The production build still stops at
`prebuild`, which needs Go; PostCSS parsed all 13 changed CSS files with 0 errors.

The PNG pass is done. The baseline dwell (78 rows) found no image 404s, only the
known 22 `wasm_exec.js` misses from the missing Go runtime. The manifest held 200
entries; 174 PNGs were named only by the manifest. Deleting them and sweeping again
found 1,818 image 404s across 24 files: 23 terrain plates that the Base requests by
path and `control-station.png`. All 24 are restored with their manifest entries. The
final sweep has no image 404s. 105 PNGs (1.7 MB) stay deleted. Ten sprites that the
manifest test names and 36 that the base-world TOML names are kept. The earlier 189
count was stale; the manifest now holds 95 entries.

Follow-up check (13 Dec): the only loader of `/game/assets/manifest.json` is
`GameCanvas`, and no file renders `<GameCanvas>`; `MiningCanvas` takes other names
from the same barrel. A five-screen play with a built Base (hub `cp-mid`, map,
launch review, mining, debrief) logged zero manifest requests, zero image 404s and
no broken images. The Base drew its launchpad, Surface storage and Agency hub. The
deletions stand; nothing needed a restore.

Real-loop play (13 Dec, `localhost`; `127.0.0.1` served blank pages): built Base
`cp-mid` (launchpad, Surface storage, Agency hub) and `loop-base` (launchpad,
workshop, Agency hub, Surface storage); the map; and a full Phobos scan from
`cp-mid` — launch review, held ignition, a 36 s flight, three orbital captures,
`SCAN COMPLETE`, then Phobos `CHARTED` back on the map. Both runs logged zero
image 404s, zero broken `<img>` elements and zero manifest requests. Mining and
debrief did not run in this session: the charted Phobos offered only a flyby, not
a mining mission. Their presets passed the earlier five-screen pass with the same
clean result. Nothing asked for deleted art, so nothing was restored.

Mining and debrief (14 Dec, `localhost`, `cp-mid`): the Phobos scan charts the
body but does not open its surface. `Plan a mission` refused the saved mining
plan with "Fly by Phobos first." The Phobos flyby ran through launch review,
held ignition, arrival and `RETURN TO BASE`. The surface then offered `Land and
send rover`; the Mining trip flew out, mined 6 units with the laser, returned,
`SETTLE CARGO` sold all 6 for ₣5,427,200, and the debrief read `MISSION Mining
trip · RETURNED FROM Phobos · Sold · 6 units` with the vehicle cost and net.
Every screen logged zero image 404s and zero broken images (60 images on the
debrief). The only 404 was `/takeon-go/wasm_exec.js`. No deleted art was
requested, so nothing was restored.

GameCanvas removal (14 Dec): the plays above confirmed that no page renders it.
`web/lib/engine/GameCanvas.tsx`, its barrel export and `AssetManager.loadManifest`
are deleted. The manifest file stays: `scripts/sync-native-assets.mjs` reads it
for the native report and `manifest.test.ts` guards its entries. Typecheck
passes.

Retired `Screen` ids (14 Dec): done. `launchpad` stays in the union because the
launch flow sets it and `useGameLoop`, `loadPlannedCargo` and
`MissionRunLifecycle` read it. The other nine (`tess-discovery`,
`asteroid-discovery`, `saturn-storm-search`, `radio-meteors`, `probe-scan`,
`probe-watch`, `instrument-hub`, `sky-pointing`, `community-research`) are out
of the union, the location set, the back map, the route layouts and the
program-phase labels. Code that pointed at them now points at `hub`, which is
what the router drew for them anyway. `LEGACY_SCREEN_IDS` and `RETIRED_SCREENS`
still map old saves and links. Typecheck passes, 39 focused tests pass, and a
launch from `cp-mid` reached the Moon transit after ignition.

A second full sweep of all 78 rows passed (`DONE pass=78 fail=0`), and a dwell pass
(2.2 s on each of the 78 stage pages, with `page.on('response')` recording every
404) found **no missing art**. The only 404 on 22 scenes is `/takeon-go/wasm_exec.js`:
that folder is gitignored and `predev` generates it with Go, which a cloud VM does
not have. The 58 deleted PNGs are therefore unused, not merely unreferenced.

Expect the repository to drop from 2,691 to about 2,300 files and from 158 MB to about
110 MB without changing what a player sees.

### Stage 2 — `native/` is parked (14 Dec)

Liam chose to park it. The 713 files (33,400 Swift LOC, 54.5 MB) are deleted from the
tip, and every one stays in history at `3cb0b6ad2` on `cycle/12`.

The authoring pipeline is now web-only: the compiler no longer writes Swift outputs,
validation skips native source paths, the engine map reports 0 native components, and
the three Swift parity tests are gone. The native-only scripts, package scripts,
container mount and Claude read rules are gone too. Old authoring `native` fields stay
as metadata; nothing reads them.

Checks after the cut: authoring check 0 errors, engine map current, typecheck 0, full
web suite 216 files and 1,353 tests pass.

### Stage 3 — put the game back in the loop (one to two days)

1. Rewrite `AGENTS.md` step 5: the acceptance path is the real `/game` route with one
   reusable local account, played like a person. The stage fixture becomes a debugging
   tool, not the proof.
2. Delete the `preview-target.mjs` guard that forbids `/game/<screen>`, and delete the
   41-row hand-kept screen table in favour of the one registry.
3. Add the three checks a change must actually satisfy: the screen renders, the one
   changed value saves, and the same value is there after a reload.
4. Keep unit tests for saves, migrations, the outbox, payments and mission transitions.
   Delete the 24 source-text tests.

**Started 14 Dec.** Step 5, the cloud-session rule, `testing.md`, `workflow.md`,
`web/AGENTS.md` and the root README now name the real `/game` route with the
reusable local account as the acceptance path; the stage fixture is a debugging
tool. `testing.md` lists the three checks: the screen renders, the changed value
saves, and the value survives a reload. `preview-target.mjs` no longer rewrites
`/game/<screen>` to a stage preset, so the follower opens the game the player
uses. The 41-row file-to-fixture table stays for now; Stage 4 replaces it with
the registry.

The local stack now starts without system Go: `scripts/ensure-pocketbase.sh`
downloads a pinned Go toolchain into `.tools/` for the one-time binary build,
and `dev-local.sh` starts Next directly so the Go-only WASM predev is skipped.
The real `/game` route was played with a local account and stayed signed in
after a reload. Three source-text test files and the one source-text case in
`HubScreen.test.ts` are deleted; the suite is 213 files and 1,340 tests.

The dev seed script runs again: `solarLandingPreview` loads
`@takeon/solar-preview` with a dynamic import, so tsx can seed without the WASM
runtime. The seeded `ui-agency-gradient` account changed the sky-event city to
London and kept it after a reload (latitude 52, timezone Europe/London).

### Stage 4 — shrink the change surface (one to two weeks, one scene at a time)

1. One registry: generate `qa/scenes.json`, `devPresets` keys and `preview-target` from
   `shared/authoring/`. Delete the other four lists.
2. Move `devPresets.ts` (1,554 LOC) out of the boot path so it is not in every screen's
   import graph.
3. Split `useGameLoop` (1,296) and `useAuthSync` (1,183) along one line: persistence,
   domain rules, and UI exits. Route every saved value through one writer. Start with
   `addStamp`, which has 8 callers.
4. Merge the four mining layers (`MiningController` 1,367, `MiningCanvas`, `MiningScreen`,
   `MiningSystem`) behind one interface.
5. Split `docs/agents/product.md`: a rules page of at most one page, and the history in
   `notes/decisions/`. It is 5,937 words, 105 bullets and 41 ticket ids.

**Started 14 Dec.** `shared/authoring/qa/scenes.json` is the one registry.
`scripts/generate-scene-registry.mjs` writes the runtime copy, the DEV panel
groups and the preview map; the hand-kept `DEV_GROUPS` array and the
`preview-target` `SCREENS` table are gone. `sync:shared --check` reports drift.
The 81 registered rows pass the scene check, and the focused registry tests
pass.

**Step 2, 14 Dec.** The game provider, the game layout and Settings load
`devPresets` only when a `?preset=` or `?dev=1` route asks for it.
`DevShortcuts` is a `next/dynamic` chunk. Normal routes no longer include the
fixture data. The Dev panel and its 69 presets were seen on `/game/hub?dev=1`;
`/game?preset=cp-mid` and `/game/hub` still load.

**Step 3, 14 Dec.** `web/lib/game-state-write.ts` is the one writer for a
player change. Every product caller now uses `writePlayer`, `writeResearchStamp`
or `stampPlayer`; `addStamp` is imported only by that writer and tests.
Mission-run queue writes live in `web/lib/mission-run-sync.ts`. `useGameLoop`
receives a `GamePersistence` port from `useGamePersistence`, so it imports no
PocketBase, outbox, run-table or Orionids writer. `useAuthSync` keeps auth,
account UI and routing; local account-save slot reads and clears go through
`web/lib/account-save-slot.ts`. `useRemoteGameState` owns the `game_states` load,
compare-and-swap save, outbox queue, reset delete and launch-receipt repair.
Live proof on 14 Dec: a Moon mining run opened `in_progress` / `transit`,
changed to `in_progress` / `debrief` with `{"nickel":1}`, and closed
`completed` / `debrief`. A run whose id was lost on reload also closed on
debrief. A second save check charted the Moon with the scanning satellite,
ran the flyby, reloaded `/game/hub`, and read the same chart and flyby back
from the remote row. The scanning satellite charts; the flyby no longer does.
The Program/Operations list also locks an uncharted flyby with "Chart this
location with the scanning satellite first"; this was seen live for Mercury.
**Location order, 14 Dec.** `web/lib/mission-order.ts` is the one chart -> flyby
-> surface gate. The mission board, planner and launch check call it. The
surface button needs a completed flyby; an orbital survey stops at the chart.
61 focused tests pass. Items 4-5 remain.

---

## 9. What I could not check

- **The 13 retired-screen fixtures are a code-path finding, not an observed one.** I
  started `next dev` on port 3002 and opened `/game/stage` in the browser. Both the
  suspect preset (`ui-tess-discovery`) and a control (`m1-hub`) rendered an empty body,
  because the preview origin was blocked for Next dev assets (`allowedDevOrigins`) and
  the HMR socket returned 502. After reading `ScreenContent`, the cause is the silent
  swap to the Base, not a blank screen; `launchpad` is the only retired id that reaches
  `null`. I did not view the game. Confirm it by loading
  `http://localhost:4320/game/stage?preset=ui-tess-discovery` on a machine with the
  normal stack.
- **`predev` cannot run in a cloud session.** It needs Go (`ensure-takeon-go-wasm.sh`)
  and Go is not installed here. The documented `make ensure` path was therefore not
  exercised.
- The dead-export and dead-CSS counts are textual scans. Verify each with `rg` before
  deleting.
- I did not audit `pocketbase/` routes, `tools/blender`, or `shared/authoring` contents
  in depth. The first is small and CI-tested; the other two are healthy by size.

---

## Appendix — exact numbers

```
tracked files            2,691        bytes 158 MB
web                      1,417        ts/tsx 76,251 LOC    css 12,095 LOC
native                     713        swift 33,400 LOC     size 54.5 MB
docs                       110        26 md, 20 MB archive
.agents                     83        4.9 MB
notes                       78 files  77 md, 18,281 words
pocketbase                  83        433 KB
tools                       26        284 KB
specs                       11        7 broken symlinks
src files (web)            488        unreferenced 81 -> 48 outside routes
dead web code               88 files   7,712 LOC deleted 13 Dec (60 source, 28 test)
dead exports               272 in 123 files
dead CSS classes           0 unused / 1,042 class names
qa scenes                  111 rows   73 live, 38 retired, 25 presets unregistered
Screen union                23 ids    13 valid, 10 retired
GameScreenRouter closure   319 modules 44,798 LOC
tests                      245 tracked, 246 discovered, 1,495 cases, 15,948 LOC, 24 s
typecheck                  11 s       exit 0
lint                       < 1 s      exit 1, 27 native font errors
instruction chain          ~40 files  10,046 words (30,210 with notes + specs)
real-app-first passages     0 of 19 written verification passages
```