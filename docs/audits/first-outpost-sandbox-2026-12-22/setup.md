# First-outpost sandbox setup

Use this sandbox to test the first outpost from Base to the first client unlock.
Each early-game destination has one fixture and one seeded local account:

| Key | Destination | Expected first-outpost route |
| --- | --- | --- |
| `first-outpost-moon` | Moon | Lander, then outpost kit and construction |
| `first-outpost-mars` | Mars | Lander, then outpost kit and construction |
| `first-outpost-mercury` | Mercury | Lander, then outpost kit and construction |
| `first-outpost-venus` | Venus | None. Venus is orbit-only in the product. |

## What the fixture provides

Each `first-outpost-<target>` fixture starts at Base (`screen: 'hub'`) one step before the lander launch:

- `francs: ₣25.0M`, `missionsDone: 3`, `explorationUnlocked: true`
- Starter Base placed
- `chartedBodies` contains only the target
- `flyby-<target>` and `orbiter-<target>` are complete
- `landingResearched: true` and `lander-module-t1` is fitted
- Surface Silo holds one full outpost kit: aluminium 4, silicon 4, nickel 2
- Lander mission open, no outpost built, no `landedSites`

The Venus fixture uses the same starting state because the product owns no Venus lander or outpost plan. The Venus run is for testing the orbit-only guidance and the handoff to another landing site.

## Files

- `web/lib/devPresets.ts`: `firstOutpostSandboxFixture`, `FIRST_OUTPOST_SANDBOX_TARGETS`, `FIRST_OUTPOST_SANDBOX_FIXTURES`, registration in `SANDBOX_FIXTURES`
- `web/lib/firstOutpostSandbox.test.ts`: fixture shape and Venus exclusion tests
- `web/scripts/seed-dev-presets.ts`: accepts the four fixture keys; clears the account's saved `solar_fields`, `solar_field_transfers`, and `solar_field_deliveries` rows so a re-seed starts with a clean site
- `web/components/dev/DevShortcuts.tsx` / `web/app/game/stage/StageGallery.tsx`: read sandbox fixtures through `resolvePreset`

## Local setup

Run these steps on localhost only. The seed script refuses non-local PocketBase URLs.

1. Start the local stack from the repo root:

   ```bash
   LANDNAM_WEB_HOST=0.0.0.0 nohup bash scripts/dev-local.sh > /tmp/dev-local.log 2>&1 &
   ```

   Web serves on `http://localhost:4320`, shared PocketBase on `8090`, Landnam PocketBase on `8096`.

2. `scripts/dev-local.sh` now prepares the Takeon runtime before it starts Next, using the Go toolchain in `.tools/go`. If you start Next yourself, or the script reports no Go compiler, run this once:

   ```bash
   export PATH="$PWD/.tools/go/bin:$PATH"
   (cd web && bash scripts/ensure-takeon-go-wasm.sh)
   ```

   Without the runtime, the cargo-transfer screen stays on "Checking delivery receipt" and the outpost field canvas stays black. `web/public/takeon-go` is generated build output; do not commit it.

3. Seed the destination you want from `web/`:

   ```bash
   cd web
   SHARED_PB_SEED_URL=http://localhost:8090 \
   LANDNAM_PB_URL_OVERRIDE=http://localhost:8096 \
   npx --yes tsx scripts/seed-dev-presets.ts first-outpost-moon
   ```

   Use `first-outpost-mars`, `first-outpost-mercury`, or `first-outpost-venus` for the other three. Run the command again before each fresh playthrough. It resets the game save and clears that account's saved solar field rows.

4. Sign in at `http://localhost:4320/game` with:

   - Email: `dev-preset-first-outpost-<target>@example.com`
   - Password: `DevPreset123!`

   Use a fresh browser profile for each run, or clear site data for `localhost:4320`. A reused profile can hold a queued Takeon field save in IndexedDB from the previous run.

5. Open `http://localhost:4320/game/hub` after sign-in. `/game` can resume the previous `missions` screen with no selected body.

## Manual playthrough (Moon, Mars, Mercury)

1. **Base** shows `STEP 4 · LAND` and `Plan the landing`. Click it.
2. **Mission board** selects the target. The stage bar shows Scan/Flyby/Orbiter complete, Lander fitted, Outpost after touchdown. Click `Plan lander`.
3. **Rocket build** opens. Build the `Explorer` (₣4.0M).
4. **Launch review** shows the target lander touchdown, payload `Standalone lander`, and `Launch mission`. Click it.
5. **Launch sequence**: hold the ignition button for about 4.6 seconds until the flight screen opens.
6. **Flight** shows `To <target>` with a countdown of about 9s (Mercury), 30s (Moon), or 41s (Mars).
7. **Landing** plays the descent. Wait for the debrief.
8. **Debrief** shows the lander touchdown, program outcome, and `+12 XP`. Click `Return to Base`.
9. **Base** shows `STEP 5 · OUTPOST` and `Open <Target> missions` (`Open Moon missions`, `Open Mars missions`, or `Open Mercury missions`). Click it.
10. **Mission board** shows the target as Outpost / See site stock, with site stock `Aluminium 0/4`, `Silicon 0/4`, `Nickel 0/2`. Click `Load the outpost rocket`.
11. **Cargo loader**: load aluminium, silicon, and nickel (each comes from the silo, no fee), then click `Send loaded kit to the Explorer pad`.
12. **Rocket build**: build the Explorer again (₣4.0M). Launch and hold ignition as in steps 4–5.
13. **Flight** carries the outpost kit to the target.
14. **Cargo transfer**: wait for the rover scene to load. Click `Dump cargo at building site`. Click `Open site construction` on the same screen.
15. **Outpost construction**:
    - Click `Fuse glass`.
    - Click `Place foundation`.
    - Click `Choose Habitat`. This choice persists when you reload or reopen the same site in this browser.
    - If `Power Habitat` reports that the solar array needs a clear tile, the status names the move direction. On the default heading it says `Move the rover one tile down (↓), then try again.` Move the rover with that control, then click `Power Habitat` again.
    - Wait for `Habitat saved · Clients open` and `Outpost built · Clients open` (`GRANT ₣4.0M`). The stage strip shows `HABITAT complete` and `SOLAR powered`. The field auto-saves when the habitat is complete; the explicit `Verify habitat` button can appear briefly before auto-save.
16. Click `Back to site` to return to the cargo transfer screen. Click `Return rover to ship`.
17. **Return flight** shows `RETURNING TO EARTH` and the route labels `<target> → Earth`. After it ends, the kit **debrief** opens directly (no return landing scene). Click `Return to Base`.
18. **Base** now shows `CLIENT WORK / Take your first client job` and `Open the board`. Balance is ₣21.0M.

## Venus playthrough

1. Sign in with the Venus account and open `/game/hub`.
2. Base shows `ORBIT ONLY / Venus cannot host an outpost`, with the note that Venus is orbit-only and the action `Open the map`. Venus is not offered as an outpost route.
3. Click `Open the map`, then select `Venus`.
4. The Venus panel shows `Orbit established`, Lander `Unsupported`, Outpost `Unsupported`, and the note: "Venus is orbit-only: no pressure-rated landing kit is available in the Workshop, so landers and outposts are not supported there."
5. The only action is `Chart the next landing site · Mercury`. Mercury is `Uncharted` in this fixture, so the button opens Mercury at the scan step. The label says that charting comes first.

Do not expect a lander or outpost path on Venus. The product still has no Venus surface route, and the fixture keeps the same inventory shape as the other targets for testing.

## Checks

```bash
cd web
npx vitest run lib/firstOutpostSandbox.test.ts lib/next-step.test.ts lib/takeon/moonConstruction.test.ts components/game/screens/TransitScreen.travel.test.tsx components/game/screens/MissionLaunchControl.rover.test.tsx
npm run typecheck
```

## Evidence

Screenshots and findings: [audit.md](audit.md).
