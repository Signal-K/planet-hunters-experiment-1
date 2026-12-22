# First-outpost sandbox audit — Moon, Mars, Mercury, Venus

Date: 2026-12-22
Branch: `freebuff/f057e30abdbb8c013e18580e`
Scope: first outpost from Base to the first client unlock, plus the Venus orbit-only path.

Related: [sandbox setup](setup.md).

## Method

- Seeded one local account per destination with `seed-dev-presets.ts first-outpost-<target>`.
- Used a fresh headless Chromium profile per destination at 1440 × 900.
- Played each supported destination from Base through lander touchdown, outpost kit loading, kit launch, cargo transfer, outpost construction, return flight, kit debrief, and the post-outpost Base.
- Captured one screenshot for every stable state. Screenshots are in `shots/<destination>/`.
- Re-seeded Moon after adding solar-field cleanup to the seed script to confirm a repeat run starts clean.

> The screenshots in `shots/` were captured before the fix pass below. They remain as the original audit evidence. Recapture them if you need images of the fixed UI.

## Sandbox result

| Destination | Fixture | Seeded start | Result |
| --- | --- | --- | --- |
| Moon | `first-outpost-moon` | Base, `STEP 4 · LAND / Plan the landing`, ₣25.0M | Full path completed. 26 screenshots. |
| Mars | `first-outpost-mars` | Base, `STEP 4 · LAND / Plan the landing`, ₣25.0M | Full path completed. 26 screenshots. |
| Mercury | `first-outpost-mercury` | Base, `STEP 4 · LAND / Plan the landing`, ₣25.0M | Full path completed. 26 screenshots. |
| Venus | `first-outpost-venus` | Base, generic `NEXT / Choose the next body`, ₣25.0M | No lander or outpost route. 4 screenshots. |

## Scene count

Supported destinations have **26 captured states** each. These cover **11 distinct screen families**:

1. Base / Hub
2. Mission board / Location panel
3. Rocket build
4. Launch review
5. Launch sequence
6. Flight (Transit)
7. Landing
8. Debrief
9. Cargo loader
10. Cargo transfer / Delivery
11. Outpost construction

Venus has **4 captured states** across 2 screen families (Base and Mission board). It has no rocket build, launch, flight, landing, delivery, construction, or outpost debrief for Venus.

Total screenshots: **82** (26 Moon + 26 Mars + 26 Mercury + 4 Venus).

## Screenshot inventory — Moon, Mars, Mercury

Filenames are the same for each supported destination.

| # | Scene | Family | Moon | Mars | Mercury |
| --- | --- | --- | --- | --- | --- |
| 01 | Base, Step 4 land prompt | Hub | [Moon](shots/moon/01-base.png) | [Mars](shots/mars/01-base.png) | [Mercury](shots/mercury/01-base.png) |
| 02 | Mission board, lander next step | Mission board | [Moon](shots/moon/02-mission-board-lander.png) | [Mars](shots/mars/02-mission-board-lander.png) | [Mercury](shots/mercury/02-mission-board-lander.png) |
| 03 | Rocket build for lander | Rocket build | [Moon](shots/moon/03-rocket-build.png) | [Mars](shots/mars/03-rocket-build.png) | [Mercury](shots/mercury/03-rocket-build.png) |
| 04 | Launch review, lander | Launch review | [Moon](shots/moon/04-launch-review.png) | [Mars](shots/mars/04-launch-review.png) | [Mercury](shots/mercury/04-launch-review.png) |
| 05 | Launch sequence, ascent (holding ignition) | Launch | [Moon](shots/moon/05-launch.png) | [Mars](shots/mars/05-launch.png) | [Mercury](shots/mercury/05-launch.png) |
| 06 | Outbound flight | Flight | [Moon](shots/moon/06-flight-outbound.png) | [Mars](shots/mars/06-flight-outbound.png) | [Mercury](shots/mercury/06-flight-outbound.png) |
| 07 | Landing descent | Landing | [Moon](shots/moon/07-landing.png) | [Mars](shots/mars/07-landing.png) | [Mercury](shots/mercury/07-landing.png) |
| 08 | Lander debrief | Debrief | [Moon](shots/moon/08-debrief-lander.png) | [Mars](shots/mars/08-debrief-lander.png) | [Mercury](shots/mercury/08-debrief-lander.png) |
| 09 | Base, Step 5 outpost prompt | Hub | [Moon](shots/moon/09-base-outpost-prompt.png) | [Mars](shots/mars/09-base-outpost-prompt.png) | [Mercury](shots/mercury/09-base-outpost-prompt.png) |
| 10 | Mission board, site stock 0/4, 0/4, 0/2 | Mission board | [Moon](shots/moon/10-outpost-site.png) | [Mars](shots/mars/10-outpost-site.png) | [Mercury](shots/mercury/10-outpost-site.png) |
| 11 | Cargo loader, empty hold | Cargo loader | [Moon](shots/moon/11-cargo-loader-empty.png) | [Mars](shots/mars/11-cargo-loader-empty.png) | [Mercury](shots/mercury/11-cargo-loader-empty.png) |
| 12 | Cargo loader, 3/3 kits loaded | Cargo loader | [Moon](shots/moon/12-cargo-loader-full.png) | [Mars](shots/mars/12-cargo-loader-full.png) | [Mercury](shots/mercury/12-cargo-loader-full.png) |
| 13 | Rocket build for outpost kit | Rocket build | [Moon](shots/moon/13-kit-rocket-build.png) | [Mars](shots/mars/13-kit-rocket-build.png) | [Mercury](shots/mercury/13-kit-rocket-build.png) |
| 14 | Launch review, outpost kit | Launch review | [Moon](shots/moon/14-kit-launch-review.png) | [Mars](shots/mars/14-kit-launch-review.png) | [Mercury](shots/mercury/14-kit-launch-review.png) |
| 15 | Kit launch sequence | Launch | [Moon](shots/moon/15-kit-launch.png) | [Mars](shots/mars/15-kit-launch.png) | [Mercury](shots/mercury/15-kit-launch.png) |
| 16 | Kit outbound flight | Flight | [Moon](shots/moon/16-kit-flight.png) | [Mars](shots/mars/16-kit-flight.png) | [Mercury](shots/mercury/16-kit-flight.png) |
| 17 | Cargo transfer, rover at site | Cargo transfer | [Moon](shots/moon/17-delivery.png) | [Mars](shots/mars/17-delivery.png) | [Mercury](shots/mercury/17-delivery.png) |
| 18 | Cargo transfer, parts stored | Cargo transfer | [Moon](shots/moon/18-parts-stored.png) | [Mars](shots/mars/18-parts-stored.png) | [Mercury](shots/mercury/18-parts-stored.png) |
| 19 | Outpost construction, start | Outpost field | [Moon](shots/moon/19-outpost-start.png) | [Mars](shots/mars/19-outpost-start.png) | [Mercury](shots/mercury/19-outpost-start.png) |
| 20 | Glass fused | Outpost field | [Moon](shots/moon/20-glass.png) | [Mars](shots/mars/20-glass.png) | [Mercury](shots/mercury/20-glass.png) |
| 21 | Foundation placed | Outpost field | [Moon](shots/moon/21-foundation.png) | [Mars](shots/mars/21-foundation.png) | [Mercury](shots/mercury/21-foundation.png) |
| 22 | Habitat selected, solar array powering | Outpost field | [Moon](shots/moon/22-powering.png) | [Mars](shots/mars/22-powering.png) | [Mercury](shots/mercury/22-powering.png) |
| 23 | Outpost built and saved | Outpost field | [Moon](shots/moon/23-outpost-built.png) | [Mars](shots/mars/23-outpost-built.png) | [Mercury](shots/mercury/23-outpost-built.png) |
| 24 | Return flight to Earth | Flight | [Moon](shots/moon/24-return-flight.png) | [Mars](shots/mars/24-return-flight.png) | [Mercury](shots/mercury/24-return-flight.png) |
| 25 | Outpost kit debrief | Debrief | [Moon](shots/moon/25-debrief-kit.png) | [Mars](shots/mars/25-debrief-kit.png) | [Mercury](shots/mercury/25-debrief-kit.png) |
| 26 | Base after unlock, client work | Hub | [Moon](shots/moon/26-base-complete.png) | [Mars](shots/mars/26-base-complete.png) | [Mercury](shots/mercury/26-base-complete.png) |

## Venus screenshots

| # | Scene | Screenshot |
| --- | --- | --- |
| 01 | Base, generic "Choose the next body" prompt | [Venus](shots/venus/01-base.png) |
| 02 | Mission board, no body selected | [Venus](shots/venus/02-map-default.png) |
| 03 | Venus panel: orbit-only, Lander/Outpost unsupported | [Venus](shots/venus/03-map-venus-selected.png) |
| 04 | Alternate CTA result: Mercury, Uncharted and locked | [Venus](shots/venus/04-alternate-mercury.png) |

## Scene quality by phase

| Phase | Quality | Notes |
| --- | --- | --- |
| Base / Hub | Good | Clear prompt, step strip, and primary CTA. Same composition for all four targets. Background is the same Earth steppe. |
| Mission board / Location panel | Good | Clear stage cards, next-step card, and target selection. Lander route and site-stock states read well. Mars shows moons; Mercury and Venus do not. |
| Rocket build | Good | Two hull cards, clear fit and price. Explorer is the only fitting hull for both jobs. |
| Launch review | Good, with one overlap | Pad scene and summary are clear. The `SELECTED` badge covers the `EXPLORER` card title. |
| Launch sequence | Good | Hold-to-ignite adds action. Rocket stack, boosters, flame, and ascent read clearly. Same scene for lander and kit launches, with payload copy only on the prior screen. |
| Outbound flight | Adequate | Sparse but readable. The rocket starts over the `Earth` label. The destination is a plain cyan circle for every target; only the name changes. A `Rocket Revolution badge · Silver` toast overlaps the lower right. |
| Landing | Basic | The lander sprite is clear, but the slide-in tile background looks like a small square patch behind it. The planet is a smooth colored arc; Mars is brown, Mercury is gray, Moon is gray. No terrain, atmosphere, or target-specific landing detail. |
| Debrief | Good | Strong layout, clear mission outcome, and a target-specific planet illustration. Lander debrief shows `+12 XP`; kit debrief shows `10 units` and `+0 XP`. |
| Cargo loader | Very good | Strong visual loading metaphor, silo balance, marketplace fee, and clear 0/3 → 3/3 progress. Names match the site stock and manifest. |
| Cargo transfer | Very good | The Takeon isometric field is clear and target-tinted. Rover, grid, resource nodes, cargo manifest, and site lock are readable. `Dump cargo at building site` works from the spawn tile. |
| Outpost construction | Good visually, weak state copy | The field, minimap, structure progress, and grant banner are clear. Label and state mismatches listed below reduce confidence. |
| Return flight | Adequate | Same Transit family as outbound. Shows `RETURNING TO EARTH`, two `Earth` labels, and the rocket overlaps the destination circle. |
| Post-outpost Base | Good | Clean handoff to `CLIENT WORK / Take your first client job`. |

## Consistency across destinations

### Consistent behavior

- Supported targets use the same component sequence, order, and primary labels.
- Starting state is identical: ₣25.0M, one full kit, lander fitted, target charted and orbited.
- Same cost path on all three supported targets: ₣25.0M → ₣21.0M after lander build → ₣17.0M after kit build → ₣21.0M after the ₣4.0M first-outpost grant.
- Same cargo manifest and amounts at every screen: Aluminium 4, Silicon 4, Nickel 2 (10 units total).
- Same debrief outcomes: lander `+12 XP`, kit `10 units` and `+0 XP`.
- Final Base state is identical: `CLIENT WORK / Take your first client job` and `Open the board`.
- Mission board, cargo loader, launch review, and outpost construction interaction paths are identical.

### Differences between targets

| Area | Moon | Mars | Mercury | Venus |
| --- | --- | --- | --- | --- |
| Flight time (outbound and return) | Orbit 3, about 30 s displayed | Orbit 4, about 41 s displayed | Orbit 1, about 9 s displayed | No flight |
| Moon/planet info | No moons listed | Phobos and Deimos shown | No moons | No moons |
| Outpost field tint | Moon gray | Mars rust/orange | Mercury warm gray | No field |
| Debrief planet art | Moon-specific | Mars-specific | Mercury-specific | No debrief |
| Landing planet color | Gray | Brown | Gray | No landing |
| Next-step copy | `Lander fitted.` / `Plan lander` | `Lander fitted.` / `Plan lander` | `Lander fitted.` / `Plan lander` | Orbit-only note and alternate CTA |

The support gap for Venus is the largest consistency difference. Moon, Mars, and Mercury follow the same route; Venus starts in the same fixture shape but cannot advance beyond orbit.

## Findings and defects

### High

1. **Venus is a dead end for the first-outpost sandbox.**
   - The fixture seeds a lander module and a full outpost kit, but the product has no Venus lander or outpost plan.
   - Base shows the generic `NEXT / Choose the next body` prompt instead of explaining that Venus cannot host an outpost.
   - The Venus panel explains the restriction well, but its only CTA, `Next supported landing site · Mercury`, opens Mercury as `Uncharted` with the flyby locked. In this sandbox it leads to a scan step, not a ready first-outpost site.
   - Fix options: seed one additional landing-ready route for the Venus account, or make the CTA label state that the alternate site first needs charting; update the Base prompt to name the Venus restriction.

2. **Re-seeding did not reset the saved outpost site.**
   - The first repeated Moon run reached the outpost site stock screen and showed `Habitat built. / Open site construction` instead of new stock. The game save reset, but the `solar_fields` row in Landnam PocketBase still held the old field.
   - Fixed in `web/scripts/seed-dev-presets.ts`: seeding a `first-outpost-*` key now deletes that user's `solar_fields`, `solar_field_transfers`, and `solar_field_deliveries` rows.
   - Verified with a second Moon run: site stock returned to Aluminium 0/4, Silicon 0/4, Nickel 0/2 and the full path completed again.

3. **The Takeon runtime is not prepared by the direct `dev-local.sh` launch.**
   - Without `web/public/takeon-go/wasm_exec.js`, the cargo-transfer screen stays on `Checking delivery receipt` and `Preparing rover`, with a black canvas. Console logged `404 /takeon-go/wasm_exec.js`.
   - Running `web/scripts/ensure-takeon-go-wasm.sh` once fixed it.
   - This is a setup trap, not a gameplay regression. `setup.md` now calls it out. A tester who starts with `scripts/dev-local.sh` and skips this step will think cargo transfer is broken.

### Medium

4. **Outpost construction says `Back to mining` in the outpost-kit path.**
   - The player arrived from cargo transfer, not mining. The button should say `Back to site` or `Back to <target>`.
   - Survives on all three supported targets and in screenshots 19–23.

5. **Outpost construction showed different resource names from the cargo manifest.**
   - Cargo loader and site stock: Aluminium 4, Silicon 4, Nickel 2.
   - Rover cargo in the field showed `IRON PLATE 4`, `SILICA 4`, `TITANIUM 2`.
   - After glass fusion it showed `GLASS 1`, `IRON PLATE 4`, `SILICA 2`, `TITANIUM 2`.
   - The delivered kit now keeps its manifest names in the field (`ALUMINIUM`, `SILICON`, `NICKEL`). The local mining field keeps its mined names.

6. **`SOLAR not powering` shows after the outpost is fully built.**
   - Screenshot 23 on Moon, Mars, and Mercury shows `HABITAT complete`, `Outpost built · Clients open`, and `GRANT ₣4.0M` while `SOLAR` reads `not powering`.
   - The stage check looks for a powered `habitat-frame`; once the frame becomes a completed `habitat`, that check turns false. This makes the final state look unfinished.

7. **The first `Power Habitat` click fails on a blocked tile.**
   - On every supported target, the first attempt shows `Could not place solar array. Move to a clear tile in front of the rover, then retry.`
   - Moving the rover down one tile fixes it. The message does not say which direction to move, and the rover starts facing the tile that the foundation blocks.
   - This is reproducible and adds an avoidable failure at the last construction step.

8. **`Choose Habitat` state is not persisted.**
   - After placing the foundation and choosing Habitat, reloading or reopening the field resets the habitat step to `choose`, even though the foundation is still placed. The player must click `Choose Habitat` again.
   - Observed on the first Moon run after reopening the site. All three targets share the code path.

9. **Return flight has duplicate Earth labels and contradicts the next-step copy.**
   - Flight header shows `Earth → Earth` in the scene data and two `Earth` labels on the map.
   - The note says `Next: land on Earth and close the mission`, but no landing screen plays on return. The return flight goes straight to the outpost kit debrief.
   - Same on all three supported targets (screenshot 24 and 25).

10. **Launch review selected-card title had low contrast.**
    - On the launch review, the selected `EXPLORER` card inherited near-black button text on the slate-blue selected background. The title now uses the light instrument ink, and the selected action uses cyan. The selected card stays distinct through its lighter background and cyan border.

### Low

11. **Outbound flight start overlaps the rocket and `Earth` label, and keeps the badge toast.**
    - At flight start the stack sits over the `Earth` label. The `Rocket Revolution badge · Silver` toast remains in the lower-right corner during transit.
    - Same on Moon, Mars, and Mercury.

12. **Mission board next-step copy reads as a state, not an action.**
    - The card shows `NEXT STEP` / `Lander fitted.` with a `Plan lander` button. The summary repeats the current state rather than naming the next action.

13. **Lander debrief toast sits in the lower-right corner.**
    - `Touchdown confirmed — surface operations underway` overlaps the debrief background near the card edge. It is readable but visually detached from the outcome card.

## Fix pass — 2026-12-22

All findings below were addressed after the original capture. Focused tests and `npm run typecheck` pass. A fresh Moon run from Base through outpost unlock and kit debrief was checked on local `/game` at 1440 × 900, plus Venus Base and panel checks.

| # | Status | Change |
| --- | --- | --- |
| 1 | Fixed | Base now shows `ORBIT ONLY / Venus cannot host an outpost`. The Venus panel CTA now says `Chart the next landing site · Mercury` because Mercury is uncharted in this fixture. |
| 2 | Fixed | `seed-dev-presets.ts` clears `solar_fields`, `solar_field_transfers`, and `solar_field_deliveries` for `first-outpost-*`. |
| 3 | Fixed | `scripts/dev-local.sh` exports `.tools/go/bin` when present and runs `web/scripts/ensure-takeon-go-wasm.sh` before Next starts. |
| 4 | Fixed | The outpost-kit field back button now says `Back to site` (or `Back to <target>` when opened from the destination panel). |
| 5 | Fixed | Delivered-kit field cargo and procedure copy use `Aluminium`, `Silicon`, and `Nickel`; local mining fields keep mined resource names. |
| 6 | Fixed | After habitat completion the Solar stage shows `powered` instead of `not powering`. |
| 7 | Fixed | A refused placement now finds a clear one-tile move and names the direction, for example `Solar array needs a clear tile. Move the rover one tile down (↓), then try again.` |
| 8 | Fixed | `Choose Habitat` persists per site in browser storage, so reload or reopening the field keeps the habitat selected. |
| 9 | Fixed | Return flight labels the origin body and `Earth` (`Moon → Earth`, not `Earth → Earth`). The note now says the next step is the mission debrief on Earth. |
| 10 | Fixed | The selected launch-review card uses light title ink and cyan selected-action text on the slate card. |
| 11 | Fixed | Transit labels sit below the rocket path, and the launch badge toast no longer covers transit. The badge is still granted. |
| 12 | Fixed | The mission-board next-step summary now says `Plan the lander flight.` above the `Plan lander` action. |
| 13 | Fixed | The touchdown toast was removed; the debrief card owns the landing outcome. |

### Remaining context after fixes

- The screenshots are pre-fix and were not recaptured.
- Venus stays orbit-only at product level. The fixture keeps the same lander/kit inventory shape, and the map CTA now clearly sends the player to chart Mercury first.
- Habitat selection persistence is browser-local. It survives reload and reopening the same site in that browser, not a switch to another device.
- The blocked-tile helper suggests a valid adjacent move. It does not move the rover for the player.
- Return flights still go straight to the kit debrief; the copy was corrected instead of adding a return landing scene.
- Scene quality notes that remain design observations, not fixed defects: the landing scene is basic (small square tile patch, smooth planet arc), the outbound destination is a plain cyan circle for every target, the Base uses the same Earth steppe background for all four targets, and Mars shows moons while Mercury and Venus do not.
- Verification covered Moon end to end and Venus Base/panel checks. Mars and Mercury share the same code paths and were played fully before the fix pass; they were not replayed after it. `scripts/dev-local.sh` syntax and the Takeon runtime step were checked, but a fresh cold start of the local stack was not run while the existing stack was healthy.

## Recommended order of work (addressed)

1. Keep the seed cleanup check in CI or a smoke script by seeding the same key twice and confirming site stock returns to 0/4, 0/4, 0/2.
2. Keep the Venus Base prompt and the `Chart the next landing site · Mercury` handoff copy aligned if the fixture gains a ready alternate site.
3. Keep the outpost labels, final `SOLAR powered` state, and persisted habitat choice covered by focused tests or a manual smoke check.
4. Keep the blocked-tile guidance in sync with the rover controls if the field heading changes.
5. Recapture screenshots if a current visual record is needed.

## Post-landing corner HUD captures (2026-12-22)

After the fix pass, Landing, Cargo transfer and Outpost construction moved to the shared `PostLandingHud` and `FieldMinimap`: one white/electric header card top-left, the minimap top-right, and one control card bottom-left. These mobile portrait captures (about 500 × 693) show the result:

| Screen | Capture |
| --- | --- |
| Landing | [hud-landing.png](hud-landing.png) |
| Cargo transfer | [hud-delivery.png](hud-delivery.png) |
| Outpost construction | [hud-outpost.png](hud-outpost.png) |

The procedure dialog opened with the same white card and dark navy text. The 82 screenshots in `shots/` remain the pre-fix record and are kept out of git.

## Reproduction notes

- Commands and reset steps: [setup.md](setup.md).
- The playthrough was done at 1440 × 900 in headless Chromium. Powering the habitat took about 45–55 seconds in that software-rendered run. It does not measure player hardware.
- All screenshots are real captures of the local app. No screenshot was edited.
