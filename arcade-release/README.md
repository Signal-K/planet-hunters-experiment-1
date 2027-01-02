# Landnám — arcade scalpel (isolated review source)
This directory is an independent, reproducible **guest-review source boundary**. It is intentionally not a wholesale React/Swift migration. The previous executor lost the canonical Next source for the actual Jan 1 approved build; the recovered vendor export is immutable, and the source overlay is narrow and reviewable. The real canonical native/web/shared/legacy source is left intact on the main tree. No production or active-review deployment takes place here.

## Reproduce
Requires Python 3.10+, Pillow 10+ (`python -m pip install Pillow`), and Node 18+. If the immutable source review is still hosted:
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
- `../content/levels/*.ssjson` is the editable SSJSON source (the unchanged `.json` files are generated compatibility mirrors) of the six existing missions, using the TakeOn Level/Action contract; `compile-levels.mjs` validates and compiles them into the campaign model. `src/campaign-model.js` is the runtime template for ordered chapters, variants, equipment, precise receipt validation and idempotent settlement. The generated Turbopack bridge only exposes its exports. 96 variant combinations and legacy decoder/settlement parity checked against exact frozen original.
- `build.py` preserves the approved onboarding and mission UI (no redesign). A single interactive campaign document owns mining, workshop/map, return and world. Newcomers go through actual guided Earth placement/assembly/fuel/launch; existing valid local receipts skip the tutorial. Three old URLs are compatibility aliases, not extra interactive world scenes. Actual post-haul Earth geometry mounts the same saved construction renderer.
- Unreachable duplicate Earth/transport geometry and direct-world chunk are excluded physically. The orphan mission/client generator, obsolete scene/academy/refinery registry and separate Saturn discovery images no longer initialize in the arcade chunk. Generic Pixi renderer code remains for Mars/Ceres; its earlier visual style is different from Moon's approved sector renderer, a known later presentation task, not a rewritten game.
- `route-policy.json` lists allowed routes, retired files, parked families and frozen canonical sources. The previous guest runtime remains recoverable in the pinned vendor archive; main native/authenticated routes and legacy migrations are not deleted or altered. No new content or broad feature introduced.

## Save / deployment boundary
This preserves existing **guest review** receipt IDs and data. This is not a real authenticated campaign ledger: no access to `landnam-game-state-v1:user:<id>`, PocketBase `game_states`, `mission_runs` or shared science records. No automatic migration of guest progress, no fake authentication, no duplicate production rewards. The production save migration and source port remain a distinct gate.

## QA
Run `python tests/journey.py phone landscape` using Playwright + WPE with actual input against the normal served entry point; set BASE and WPE_EXECUTABLE for local installation. Tests use no seeded cargo/receipt. Model tests use synthetic storage only for old/new parity. See companion evidence/logs for completed journeys and any unresolved platform/visual problems. Release blocked on real account, physical-device and production route verification.

Review-only; no rollout, migration, or deletion of old source/records.

## TakeOn pilot
Six real game-owned JSON files (one per existing mission) feed the exact guest build. The three scene descriptors, world registry and pinned TakeOn module contract identify reusable renderers; do not replace their game art. The game-specific compiler rejects unknown operations, altered IDs or scene bindings, inconsistent material types and impossible charge budgets. The actual lunar renderer consumes the same compiled mission. Mars/Ceres still use their existing renderer; a live editor adapter is not available yet.

This branch is an isolated authoring review, never the active review or production. Keep guest storage isolated during tests because editing goals/charges can invalidate previous guest receipts. Before any later production rollout, version mission goals/receipts and rehearse migrations.

To run the shared Go authoring validator against the exact game-owned project, check out TakeOn at the source revision pinned in `project.takeon.json`, then run `python arcade-release/validate-takeon.py /path/to/takeon` from the game repo. The module contract digest is checked before compiling its native validator; the Landnám compiler additionally checks game-specific constraints. No TakeOn source is copied into the game.

## Separate Jan 1 arcade-variety review
This review extends the tested TakeOn level editor pilot; do not merge/deploy it directly to production. All six existing game-owned Level/Action JSONs and three scene descriptors remain unchanged. Their `configure-mining` actions already carry terrain, palette, rocket, seed, speed, steering, gap, descent, drift, laser tier and charge budget; the shared sector runtime now consumes these for *all* six fields. The first two lunar fields retain the approved art and layout. Mars uses lower rust plains and wider dune ridges, actual Surveyor/Prospector sprites, continuous crosswind, and a telegraphed lateral dust gust. Ceres uses darker, fractured carbon crust and broad icy rises, signed drift and more frequent falling rubble/ice. The non-lunar profiles smooth inherited micro-ridges and use long, shallow swells; slope is capped by a regression check, keeping the surface lively without exaggerated repeated shelves. Same header, d-pad, charge button, settlement and campaign controls throughout. Sector/collection cues and hazard warnings now have exclusive priority in existing positions, with live warnings always winning. The underlying approved texture is rendered to landscape-specific profiles and restrained surface colours; no background composite contains the craft or hazards. The previous fallback remains recoverable in the pinned vendor export; it is no longer a reachable mining renderer on this isolated build. No extra worlds, routes, modes, accounts or economy systems.

Actual requirements/IDs/order/unlock rules, equipment, charge budgets, receipts and save key remain unchanged. Four human-facing field briefs are updated to describe the actual crosswind/debris rather than the old lane renderer. Hard settings keep their original extra ore, narrower alignment window, deeper seams and harder pace. The bounded deposit allocator preserves the ordered lead when possible and ensures the required material does not disappear beyond the last reachable seam.

Build with the same frozen input as above. Run from repo root:
```
python arcade-release/build.py /path/to/landnam-first-haul-review.zip /tmp/landnam-variety-out
node arcade-release/tests/field-variants.mjs /tmp/landnam-variety-out
node arcade-release/tests/model.mjs /path/to/landnam-first-haul-review.zip
node arcade-release/tests/authoring.mjs
```
Serve the isolated output, set BASE to that loopback address, and run `python arcade-release/tests/journey.py phone landscape`. For an actual harder journey, set `HARD_AT=2,5` before running the same fresh-entry test. It selects Hard + ore through the real mission briefing and waits for naturally scheduled visual hazards rather than inserting or accelerating them. All test actions use genuine user inputs, never seeded progress or receipts. Neither test visits a production domain.

## PWA install icon regression (SSL-1010)
The build derives full-bleed maskable icons from the existing approved shuttle artwork and validates all declared PNG sizes. Run `python arcade-release/tests/install-icons.py /path/to/output` to verify the normal HTTP manifest and every icon, including the opaque mask-safe region. No gameplay changes.
