# SSL-934 / Community Research V1 — release note (2026-12-22)

Branch: `106336206/ssl-934-restore-planet-hunters-as-a-standalone` (base `cycle/12` at `daa2079a`).
Implementation commits: `79f2ef21d6e7684b39ebd2e16876eada1f282ff5` (`79f2ef21`, initial Planet Hunters + weekly receipts) and `2dd11e8618d7aa0855906c6e7064d1b5a4073b32` (`2dd11e86`, receipt-eligibility and late-acceptance hardening); the release note and screenshots are in `cf67c26c` plus a docs follow-up on the same branch.
Hosted staging URL: **not deployed in this session** — no staging credentials or deployment authorization. All hosted staging checks below are **unverified**; local evidence is noted separately.

Visual rebuild (2026-12-22, later commit on the same branch): the Planet Hunters frontend was deleted and rebuilt as one full-screen orbital instrument (see [Visual rebuild](#visual-rebuild-2026-12-22) below). Screenshots of the earlier white-card UI were moved to `pre-rebuild/`; current visuals are in `rebuild/`.

## Short changelog

- Restored **Planet Hunters** as a standalone mission: Hub menu entry after the first outpost (or legacy telescope ownership), restored `tess-discovery` screen/route/help/back handling, retired generic systems stay retired, legacy `galaxy` screen maps to `tess-discovery`.
- Outpost → telescope launch: the Mission Board Storylines chain offers **“Launch Planet Hunters telescope”** once an outpost is placed and no telescope is owned; an existing/legacy owned or in-flight telescope keeps the mission recovered without a duplicate launch.
- New **Planet Hunters screen**: live shared TESS subjects (`subjects` via the authenticated shared PocketBase pipeline), SVG light-curve transit marking (pointer drag and keyboard), `Possible planet` / `No transit` / `Unsure` answers, two-step confirmation, accepted / pending / rejected receipts (pending cards update when the receipt settles), history with preserved legacy records, and a “This week” research tab.
- Practice mode is labelled **Practice · no science credit**; `training-*` answers stay on the device and never create a receipt, shared write, stamp or XP.
- Research receipts framework (`web/lib/research/weekly.ts`, `web/lib/planet-hunters.ts`): Monday 00:00 UTC weeks, separate Game research (0/2) and Citizen science (0/2) quotas, distinct mission IDs only (repetitions/replays never fill extra slots), canonical mission ID/version/receipt ID/track/provenance, deterministic shared record ID, monotonic receipt merge, previous weeks and explicit reward blockers.
- Offline/reconnect recovery: shared classification writes go through the existing outbox as `shared-create` (deterministic record ID); unique-constraint conflicts for `(id, user, subject)` are treated as already applied; pending receipts reconcile on screen mount, shared-auth change/sign-in, online, foreground and a 30 s timer while pending. Rejected receipts are re-checked on mount/sign-in/online/foreground so a late-accepted shared row still upgrades them to accepted, and accepted receipts are never downgraded.
- Post-review hardening (`2dd11e86`): weekly quota slots count only catalogued missions with matching track and supported version that are validated/open today (`available`); unknown, forged, wrong-track/version, pilot or not-open receipts stay in history but cannot fill a slot (the live catalog still only has `planet-hunters` open, so 2+2 stays unreachable until the other missions open). `sanitizeResearchRecords` always derives `weekKey` from `completedAt` and drops stale pending resolution fields; `mergeResearchRecords` keeps the late-acceptance timestamp instead of the earlier rejection timestamp.
- Persistence: `player.researchRecords` added to the save schema with sanitize + remote merge; dev-only `visualFixture` is no longer persisted by `normalizeState` (so seeded/reloaded accounts always use the live feed).
- Tests and fixtures: new unit/component tests (weekly rules, Planet Hunters rules, outbox unique replay, save merge, screen behaviour) and dev presets/scene `ui-planet-hunters` (+ `-launch`, `-locked`).
- Honest scope limits: full Community Research V1 is **not** complete (see matrix). The weekly full reward stays **locked** with blockers shown, no Quicksilver was invented or paid, and Daily Minor Planet is labelled **Pilot · not validated**.

## Visual rebuild (2026-12-22)

Feedback: the first Planet Hunters UI looked like a disjointed web app (white cards, tab strips, pill buttons). It was deleted and rebuilt from scratch as a visual game environment. No logic, state, receipt, weekly, outbox or router modules changed.

What was built:

- **`planet-hunters/OrbitalScene.tsx` + `.module.css`**: full-bleed deep-space scene behind the screen: layered gradient night sky, 118 deterministic stars with twinkle, milky band, Earth limb with ocean/land/clouds/city lights/atmosphere, drifting **PH-1** space telescope SVG (dimmed when not launched, absent when locked), viewfinder reticle, and scene tags (`AWAITING LAUNCH`, `SIMULATION FEED · NO SCIENCE CREDIT`). Exposes `data-testid="planet-hunters-scene"` with `data-scene-mode="locked|launch|active|practice"`. On desktop the telescope and Earth fill a viewport column on the left; on phones the telescope and reticle sit in a scene band above the console.
- **`planet-hunters/ScopePlot.tsx` + `.module.css`**: dark CRT-style light-curve scope on an `800 x 300` viewBox with plot well, grid, corner brackets, axis ticks, amber dip bands with handles and `DIP n` labels, cyan pending band, keyboard cursor, trace underlay and trace. Still supports pointer drag and keyboard marking (arrows, Shift, Home/End, Enter/Space, Backspace/Delete, Escape) and keeps `data-testid="planet-hunters-plot"`, `planet-hunters-mark-<n>`, `planet-hunters-pending-mark`, `planet-hunters-cursor`.
- **Rewritten `PlanetHuntersScreen.tsx` + `.module.css`**: one physical **PH-1 Orbital Photometer** console: navy panel, cream edge, hard drop shadow, screws, lip with status lamp (`TELESCOPE ONLINE`, `NO ORBIT ASSET`, `SYSTEM LOCKED`, `SIMULATION MODE`), recessed rocker-bank mode selector (`Scope` / `Logbook n` / `Week 0/2 · 1/2`), recessed display well, amber tape readout with chunky `Undo mark` / `Clear marks` keys, three chunky verdict keys (amber `Possible planet`, cream `No transit`, blue `Unsure`) with LEDs, and an amber hazard-striped confirmation plate. While confirming, the plate replaces the verdict keys, and on short screens the console scrolls it fully into view. All status states (locked, launch, loading with radar rings, feed error, empty, receipt result, practice notice) are hardware panels inside the display well; history and weekly research are instrument readouts, not cards or tabs.
- **Behaviour kept unchanged**: outpost/telescope gating, launch CTA, live shared TESS feed, transit marking, verdicts, two-step confirm, accepted/pending/rejected receipts with live reconciliation, practice labelled `Practice · no science credit`, history with legacy records, weekly research counters/reward/opportunities/previous weeks, `tess-discovery` help, back navigation, all prior `data-testid`s and tested copy strings.
- **Rules followed**: flat solid panels with cream edges and hard shadows (no glass, blur or iridescent layers), blue + amber + cream palette, keys that sink on press, body prose 14 px or larger (compact mono metadata and key labels 9.5–13 px), 44 px minimum tap targets, reduced-motion fallbacks, no em dashes in UI copy, layered scene objects instead of a single whole-scene image. The instrument-console controls are a deliberate, user-directed exception to the generic `.ln-btn` button style.
- **Tests**: `PlanetHuntersScreen.test.tsx` keeps its 7 tests and adds scene-mode assertions (`locked`, `launch`, `active`, `practice`).

Rebuild checks (local):

| Check | Result |
| --- | --- |
| `cd web && npm run typecheck` | pass (exit 0) |
| `cd web && npm run test:file -- components/game/screens/PlanetHuntersScreen.test.tsx` | 7 / 7 passed |
| Browser renders, phone 432 × 693 (Playwright Chromium, local stack) | stage presets `ui-planet-hunters` (scope, logbook, week), `-launch` (launch state + practice), `-locked`; the three verdict keys end at y 676 of 693, fully visible without scrolling; confirm plate auto-scrolls into view (submit key 564–608); drag and keyboard marking work (`1 dip marked`) |
| Browser renders, desktop 1440 × 900, 1280 × 720, 1024 × 768 | scope and verdict keys fit on the first screen at all three sizes (1024 × 768: no scroll; verdict keys end at y 670 of 768; 1280 × 720: verdict keys end at y 654 of 720, scroll height 726; 1440 × 900: no scroll). Viewport column shows Earth limb, PH-1 telescope and tracking plate |
| Browser renders, landscape phone 844 × 390 | scene column left (telescope + Earth horizon), compact photometer right; plot 156–251, tape row and all three verdict keys 333–382 visible on the first screen (hint line scrolls 55 px) |
| Confirm-plate interaction (Playwright, phone) | while the confirm plate is open, `Undo mark` and `Clear marks` are disabled and a forced click cannot change the pending verdict; plot pointer/key input is blocked while confirming; focus moves to `Confirm and submit` on open, returns to the chosen verdict key on `Change answer`, `Escape` on the plot cancels the plate; the receipt panel takes focus and scrolls the console to the top after submit |
| Real signed-in route `/game/tess-discovery` (seeded `dev-preset-ui-planet-hunters@example.com`) | accepted live submissions on new local QA rows cloned from the existing local TESS-shaped QA row: `qa93404subject1` (TOI 934.04, first rebuild check → logbook count 7) and `qa93405subject1` (TOI 934.05, final code after the audit fixes → **Accepted by the shared science pipeline**; after reload the logbook count was 8 with TOI 934.05 first, badged `Accepted by the shared pipeline`) |

Audit pass (one `freebuff-auditor` run, then fixes made directly): prose raised to the 14 px floor; short-laptop and landscape-phone layouts added (see checks above); dips can no longer be changed while the confirm plate is open; focus continuity and `aria-live` mark count added; plot role changed from `img` to `application`; unused CSS variables, classes, fields and dead cursor code removed. The audit's component/CSS splitting suggestion was not taken: the screen stays one component with shared CSS for now, to keep this change reviewable.

Not repeated in the rebuilt UI: offline pending → reconnect and the accepted practice receipt were last checked live in the browser on the previous UI (logic modules unchanged) and remain covered by the 11 focused test files; the rebuilt UI did render the practice banner and simulated curve live and the error result panel live on the anonymous stage preset (`result status: error`). No hosted staging check was run.

## Checks run (local)

| Check | Result |
| --- | --- |
| `cd web && npm run typecheck` (`next typegen && tsc --noEmit`) | pass (exit 0) |
| Focused Vitest: `planet-hunters`, `research/weekly`, `game-state.research`, `offline/sharedCreate`, `game-screens`, `help/topics`, `mission-board-view`, `screen-layouts`, `runtimeCatalog`, `PlanetHuntersScreen`, `InstrumentFeedSystem` | 11 files / 89 tests passed (after hardening `2dd11e86`); `PlanetHuntersScreen` re-run after the visual rebuild: 7 / 7 passed |
| `node scripts/authoring.mjs check` | 0 errors, 0 warnings, 0 stale |
| `go version` / `go build` / `go test` preflight | **not run** in this session (no Go changes; hosted/WASM QA not attempted) |
| GitHub Actions workflow run | **not run / unverified** (workflow not triggered per instructions) |

## Local QA evidence (not hosted staging)

Environment: local stack only — Next dev `:4320` (forwarded on `:3001` for the preview origin), shared PocketBase `:8090`, Landnam PocketBase `:8096`. The captures in `pre-rebuild/` are unedited captures from the Freebuff preview origin (Playwright-backed cloud browser) at 432 × 693 (phone portrait), taken on implementation commit `79f2ef21`; after hardening `2dd11e86` the week tab was re-checked live (still Game 0/2 · Citizen science 1/2 with `planet-hunters` accepted) and the hardening rules are covered by the 89 focused tests. The captures in `rebuild/` were taken with headless Playwright Chromium against the same local stack after the visual rebuild at 432 × 693 (phone, 2× pixel density) and 1440 × 900 (desktop), including one fresh signed-in submission on the rebuilt UI (see Visual rebuild above).
Account: local seed `dev-preset-ui-planet-hunters@example.com` via `web/scripts/seed-dev-presets.ts ui-planet-hunters`; its persisted state has no `visualFixture`, so the screen used the live shared feed.
Data: five local-only QA subjects in the local shared `subjects` collection (`QA934000001`/TOI 934.01, `QA934000002`/TOI 934.02, `QA934000003`/TOI 934.03 from the first pass; `QA934000004`/TOI 934.04 and `QA934000005`/TOI 934.05 added for the rebuild checks), all with synthetic light curves shaped like TESS subjects. **These are local QA rows, not production or live TESS ingest.** No production test submissions were made.
Network fault injection: to exercise the offline path without stopping the local stack, client `fetch` for `subject_classifications` was rejected, `navigator.onLine` was set false and the `offline` event was dispatched; reconnection restored `fetch`, set `onLine` true and dispatched `online`. This is a client-edge failure simulation, not a physical network disconnect.

Observed results:

1. **Rendered scenes (stage presets):** `ui-planet-hunters` (classify card with visual fixture and legacy history), `ui-planet-hunters-launch` (outpost operating, telescope not launched), `ui-planet-hunters-locked` (build an outpost first) all rendered without app errors. Scene `planet-hunters` is registered in `shared/authoring/qa/scenes.json` and the generated registry. Screenshots: [stage-classify.png](pre-rebuild/stage-classify.png), [stage-launch.png](pre-rebuild/stage-launch.png), [stage-locked.png](pre-rebuild/stage-locked.png).
2. **Signed-in live submission (accepted):** signed in through the real auth sheet; live feed showed `TOI 934.01` (2 of 2 after a prior classification); keyboard-marked one dip (13.76–16.30 d), answered `Possible planet`, confirmed. UI showed **ACCEPTED — Classification accepted**. Server check: shared `subject_classifications` row `wa7wfv6pdote5c5` (`user=3oqqu28psh7wthi`, `subject=a8x3etlcejtxuiz`, `verdict=planet`, `dip_markers=[15.03]`); Landnam save held receipt `planet-hunters:v1:a8x3etlcejtxuiz` as `accepted` with `sharedRecordId`. Screenshot: [live-classify.png](pre-rebuild/live-classify.png).
3. **History + legacy preservation:** history showed `TOI 934.01` accepted, seeded accepted `answered-subject-002`, and `legacy-subject-001` as **Legacy record · preserved** (count 3). Screenshot: [live-history.png](pre-rebuild/live-history.png).
4. **Offline pending → reconnect accepted:** with the client-edge offline simulation, answered `No transit` on `TOI 934.02`. UI showed **PENDING CONFIRMATION**, outbox held one `shared-create` op (`id=3qlntsmb1ga93mc`), shared server had no row for that subject, and the Landnam receipt was `pending`. After restoring the network and dispatching `online`, the outbox drained (0 items), shared row `3qlntsmb1ga93mc` was created once, the receipt became `accepted`, and history showed accepted. Screenshot pending: [live-pending-offline.png](pre-rebuild/live-pending-offline.png). A second repeat on `TOI 934.03` confirmed the pending result card itself flips to **ACCEPTED** when the receipt settles (no reload). Screenshot: [live-recovered.png](pre-rebuild/live-recovered.png).
5. **Duplicate / exactly-once check:** after three live submissions the shared collection held exactly 3 rows (one per subject; no duplicate per retry/reconnect) and the save held 4 accepted receipts (1 seeded + 3 new) with no duplicate receipt IDs. The seeded + new Planet Hunters records dedupe to **1/2 Citizen science** for the week (distinct mission IDs; repeat observations stay in history without filling a second slot).
6. **Practice:** answered the simulated practice curve (`Unsure`). UI showed **PRACTICE · NO SCIENCE CREDIT — Practice complete**. Saved locally as `training-tess-toi-7001`; no receipt, no shared row, weekly counter stayed 0/2 · 1/2.
7. **“This week” tab:** shows week of 2026-12-21, reset countdown, Game research 0/2, Citizen science 1/2 (accepted `planet-hunters`), pending/rejected lines when present, reward **locked** with specific blockers (game missions not open, Daily Minor Planet pilot, Quicksilver rules not approved), opportunity cards with “why it matters”, and previous weeks. Screenshot: [pre-rebuild/live-week.png](pre-rebuild/live-week.png).
8. **Rebuilt UI signed-in submission (accepted):** on the rebuilt screen, two local QA rows cloned from the existing local QA row shape were added to the local shared `subjects` collection. First `qa93404subject1` (TOI 934.04): the real `/game/tess-discovery` route showed it as `Shared observation · 4 of 4`; drag-marked one dip (0.11–2.40 d), answered `Possible planet`, confirm plate scrolled into view, `Confirm and submit` → **Accepted — Classification accepted**; after reload the logbook count was **7** with TOI 934.04 first. After the audit fixes, `qa93405subject1` (TOI 934.05) was run the same way on the final code: drag-marked one dip (0.11–2.40 d) → **Accepted — Classification accepted**; after reload the logbook count was **8** with `TOI 934.05` first, verdict `Possible planet`, 1 dip mark, status `Accepted by the shared pipeline`. The screenshots below are from this final run. Screenshots: [rebuild/phone-confirm-signed-in.png](rebuild/phone-confirm-signed-in.png), [rebuild/phone-result-accepted.png](rebuild/phone-result-accepted.png), [rebuild/phone-history.png](rebuild/phone-history.png).

Not exercised locally:

- Rejection shown live in the browser (reconcile rule “shared read succeeds with no row and nothing queued → rejected” is covered by unit tests; no real pipeline rejection was staged).
- Mission Board Storylines UI click-through of “Launch Planet Hunters telescope” and the actual launch flight (program chain offer is unit-tested; launch card and router target the Storylines tab; the live launch flight was not replayed in this session).
- Landscape phone and desktop layouts were verified after the rebuild (1440 × 900, 1280 × 720, 1024 × 768, 844 × 390) with the verdict keys visible on first screen; emulated touch drag marking was verified during the audit run (mouse drag and keyboard marking were exercised directly).
- Real TESS subject rows, real review-pipeline acceptance/rejection, and multi-device overlap.

## Acceptance matrix

| Area | Requirement | Status | Evidence / notes |
| --- | --- | --- | --- |
| SSL-934 Planet Hunters | Outpost → launch telescope in Earth orbit; standalone mission; Hubble-free flow | Implemented; local unit + stage render; launch flight **unverified** | `runtimeCatalog.ts`, `mission-board-view.ts` (`programChain`), `mission-board-view.test.ts`; stage launch card |
| SSL-934 | Real TESS light-curve access, transit marking, no-transit, unsure | Implemented; local stage + live-feed QA with local TESS-shaped rows; real TESS rows **unverified** | `PlanetHuntersScreen.tsx`, `tess-subjects.ts` |
| SSL-934 | Accepted / pending / rejected receipts, offline/reconnect recovery, previous classifications preserved | Implemented; local browser verified accepted and pending→accepted (injected network fault); rejection and late rejected→accepted reconciliation **unit-tested only** | `usePlanetHunterActions.ts`, `pbOutbox.ts`, `live-*.png`; hosted staging **unverified** |
| SSL-934 | Training/practice labelled, no science credit; candidate ≠ confirmed exoplanet | Implemented; local verified | Practice QA; `planet-hunters.ts`, `InstrumentFeedSystem.ts` |
| Weekly counter | Monday–Sunday UTC; separate 2/2 game + 2/2 science; distinct validated missions only (forged/pilot/not-open excluded); history kept | Implemented; unit-tested (including forged/pilot exclusion and 3+1/4+0/repeat cases); live local week tab verified | `research/weekly.ts`, `weekly.test.ts` |
| Receipts/passport data | Canonical mission ID/version/receipt ID/timestamp/track/agency/provenance; exactly-once merge; legacy non-destructive | Implemented (data + history list); passport UI **not implemented** | `weekly.ts`, `planet-hunters.ts`, `game-state.ts` |
| Weekly reward / Quicksilver | Full reward requires 2+2; one Quicksilver per agency/week exactly once; ledger/pricing | **Blocked** on product decision; no payout invented; gate shows blockers | No approved Quicksilver weekly rules, ledger or pricing exist in repo; full reward stays locked |
| Mission Board + debrief counters | Show 0/2 + 0/2, remaining opportunities, pending vs accepted, reset, previous weeks, why it matters | **Partial**: Planet Hunters “This week” tab does this; Mission Board/debrief integration **not implemented** | Blocked by missing open 2+2 missions for full display |
| Expeditions (SSL-965/981/986/988/991) | Site survey + supply traverse on real terrain, manifests, shared discoveries, engine validation | **Not implemented** | Opportunity cards labelled “Not open yet”; needs terrain/manifest/replay work |
| Second science mission (SSL-966/946/979) | Daily Minor Planet with real image sequences, verified source/licence/protocol | **Blocked / pilot only** | Explicit pilot card; full weekly reward gated until validated |
| Events & replays (SSL-968/939/993) | Orionids/Geminids research links, preview/live/ended/replay, approved replay pricing | **Not implemented** | Needs approved pricing/exclusive reward/compensation rules and event-window audit |
| Community weekly question & aggregate | One meaningful weekly question with real aggregates | **Not implemented** | No fabricated totals shown |
| Retirement protections (SSL-933/953) | Keep generic Data Hub, Community Site, Spaceport, retired instruments retired; keep legacy data readable | Implemented; tests pass | `game-screens.ts`, `GameScreenRouter.tsx`, `game-screens.test.ts`, `help/topics.test.ts` |
| Hosted staging acceptance (all 7 journeys) | Deploy to authorized staging, real browser journeys, isolated QA data, screenshots | **Unverified** | No staging credentials/deployment authorization; local evidence only |
| Go 1.27.x / WASM preflight | Version/build/test preflight and matching `wasm_exec.js` | **Not run** | No Go changes; no hosted build attempted |

## Specific remaining product/data/access decisions

1. **Hosted staging access:** staging deploy authorization/credentials and isolated staging QA accounts + shared data (TESS-shaped subjects, acceptance/rejection fixtures) so the 7 acceptance journeys can be run on hosted staging.
2. **Second science mission (Daily Minor Planet):** approve the genuine image-sequence source, licence, attribution, recipient/acceptance protocol, quality checks and continuing supply. Until then it stays a labelled pilot and the 2/2 citizen-science gate (and full weekly reward) remains closed.
3. **Quicksilver weekly reward:** approve the exact rule/value, currency ledger and payout/reconciliation mechanism for “one Quicksilver per agency per week” (including late acceptance and rollover handling). No payout is currently configured.
4. **Event replays (SSL-941/761):** approve replay pricing, exclusive reward rule and compensation policy for missed-badge cases; confirm Orionids/Geminids UTC windows and which existing Phaethon flyby content is reusable.
5. **Expedition scope:** confirm first expedition body (Titan shoreline vs Moon fallback), versioned manifest fields (seed, zone, terrain fingerprint, engine build, sampling, vehicle/payload) and who owns controlled engine replay validation.
6. **Passport UI (SSL-967):** approve illustration assets and private-still storage rules for dated seals (optional, no auto-upload), plus where weekly stamps surface in Mission Log/debrief.

## Ticket mapping for later Linear updates

| Ticket | What this branch delivers | What remains |
| --- | --- | --- |
| SSL-934 | Standalone Planet Hunters restored; outpost-gated telescope offer; live shared TESS feed; marking/verdicts; receipts; practice; history; local rendered + live/recovery QA | Hosted staging QA; real TESS review rows; live launch flight click-through; rejection live check |
| SSL-974 | Telescope launch step in Storylines after first outpost; launch state helpers; local stage render of unlaunched state | End-to-end deploy/recover actual TESS result on hosted staging |
| SSL-945 / SSL-964 | Canonical receipt schema + IDs, monotonic merge, exactly-once shared create and weekly summary data | Dated passport seals/graphics, private stills and Mission Log integration |
| SSL-967 | Planet Hunters history and weekly tab as interim record view | Approved paper passport UI and seal illustrations |
| SSL-966 / SSL-946 / SSL-979 | Daily Minor Planet pilot card and gated 2/2 reward | Verified data source/protocol; actual moving-object workflow |
| SSL-941 / SSL-761 | Weekly quotas, distinct-mission rule, reward blocker display, repeat-safe history | Quicksilver ledger/payout; event replays and approved pricing |
| SSL-968 / SSL-939 / SSL-993 | Weekly reset/rollover logic and previous-week grouping in data layer | Event research integration; full 2+2 week rehearsal; hosted QA |
| SSL-965 / SSL-981 / SSL-986 / SSL-988 / SSL-991 | Not started (labelled not open in weekly tab) | Expeditions, manifests, shared discoveries, replay validation |
| SSL-928 | Weekly summary data available to debrief | Debrief UI counters/passport presentation |
| SSL-933 / SSL-953 | Retired systems remain retired; legacy classifications/screens preserved; `galaxy` → `tess-discovery`; tests cover retirement | Validate on hosted staging |

## Evidence files

All screenshots are unedited captures of the local app. `pre-rebuild/` holds captures of the earlier white-card UI (logic/live-flow evidence): `stage-classify.png`, `stage-launch.png`, `stage-locked.png`, `live-classify.png`, `live-history.png`, `live-pending-offline.png`, `live-recovered.png`, `live-week.png`.

`rebuild/` holds captures of the rebuilt orbital-instrument UI:
- Phone 432 × 693: `phone-scope.png` (active scope, verdict keys), `phone-confirm-signed-in.png` (marked dip + confirm plate, signed in), `phone-result-accepted.png` (accepted receipt), `phone-history.png` (logbook after reload), `phone-practice.png` (practice banner + simulated curve), `phone-launch.png`, `phone-locked.png`, `phone-week.png`, `phone-week-opportunities.png`.
- Landscape phone 844 × 390: `phone-landscape-844x390.png`.
- Desktop: `desktop-scope.png` and `desktop-confirm.png` (1440 × 900), `desktop-week.png` (1440 × 900), `desktop-1280x720.png` (short laptop fit).
