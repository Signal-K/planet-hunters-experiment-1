# Landnám — arcade scalpel (isolated review source)
This directory is an independent, reproducible **guest-review source boundary**. It is intentionally not a wholesale React/Swift migration. The previous executor lost the canonical Next source for the actual Jan 1 approved build; the recovered vendor export is immutable, and the source overlay is narrow and reviewable. The real canonical native/web/shared/legacy source is left intact on the main tree. No production or active-review deployment takes place here.

## Reproduce
Requires Python 3.10+ and Node 18+. If the immutable source review is still hosted:
```sh
python fetch_vendor.py /tmp/landnam-frozen-base
python build.py /tmp/landnam-frozen-base /tmp/landnam-arcade-out
```
Alternatively use frozen Jan 1 ZIP `landnam-first-haul-review.zip` with SHA256 `25c9f9f04791f3addfd5f5c36ff332caf4e82eec8fa0846cd9668fb32755f5f4`:
```sh
python build.py /path/to/landnam-first-haul-review.zip /tmp/landnam-arcade-out
node tests/model.mjs /path/to/landnam-first-haul-review.zip
```
Input file hashes and the full vendor manifest are checked; never build from a mutable active URL. A complete offline frozen archive is included in the companion source proof ZIP. The output directory must not exist. Production deploy config is intentionally not part of this project. Serve the output with `python -m http.server 8757 -d /tmp/landnam-arcade-out`; normal entry is `/game/arcade-review/`.

## Source ownership
- `src/campaign-model.js` is the single campaign model owning six stable mission IDs, ordered destination chapters, rocket registry, variants, equipment, precise receipt validation, minerals, purchases and idempotent settlement. The generated Turbopack bridge only exposes its exports. 96 variant combinations and legacy decoder/settlement parity checked against exact frozen original.
- `build.py` preserves the approved onboarding and mission UI (no redesign). A single interactive campaign document owns mining, workshop/map, return and world. Newcomers go through actual guided Earth placement/assembly/fuel/launch; existing valid local receipts skip the tutorial. Three old URLs are compatibility aliases, not extra interactive world scenes. Actual post-haul Earth geometry mounts the same saved construction renderer.
- Unreachable duplicate Earth/transport geometry and direct-world chunk are excluded physically. The orphan mission/client generator, obsolete scene/academy/refinery registry and separate Saturn discovery images no longer initialize in the arcade chunk. Generic Pixi renderer code remains for Mars/Ceres; its earlier visual style is different from Moon's approved sector renderer, a known later presentation task, not a rewritten game.
- `route-policy.json` lists allowed routes, retired files, parked families and frozen canonical sources. The previous guest runtime remains recoverable in the pinned vendor archive; main native/authenticated routes and legacy migrations are not deleted or altered. No new content or broad feature introduced.

## Save / deployment boundary
This preserves existing **guest review** receipt IDs and data. This is not a real authenticated campaign ledger: no access to `landnam-game-state-v1:user:<id>`, PocketBase `game_states`, `mission_runs` or shared science records. No automatic migration of guest progress, no fake authentication, no duplicate production rewards. The production save migration and source port remain a distinct gate.

## QA
Run `python tests/journey.py phone landscape` using Playwright + WPE with actual input against the normal served entry point; set BASE and WPE_EXECUTABLE for local installation. Tests use no seeded cargo/receipt. Model tests use synthetic storage only for old/new parity. See companion evidence/logs for completed journeys and any unresolved platform/visual problems. Release blocked on real account, physical-device and production route verification.

Review-only; no rollout, migration, or deletion of old source/records.
