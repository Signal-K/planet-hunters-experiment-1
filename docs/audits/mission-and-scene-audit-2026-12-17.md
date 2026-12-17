# Mission and scene audit — 17 December 2026

This audit reads every mission family and mechanic in the web game against the
scenes that actually render it. It also records a fresh outpost completion
played on the real `/game` route on 17 December 2026.

The source reading covers the working tree with the uncommitted mining
settlement work (branch `freebuff/afe3a53e67e8793326bb3dff`, on top of
`293ed3c3`). Line references are to that tree.

## 1. Short answer

- **The live game has 13 routed screens**, not the 30+ screens many docs still
  describe: `hub`, `surface-silo`, `missions`, `targets`, `fab`, `flight`,
  `landing`, `mining`, `delivery`, `debrief`, `hangar`, `rocket-buy`,
  `mission-history` (`web/lib/game-screens.ts:10-24`). Old screen ids map
  through `LEGACY_SCREEN_IDS` (`web/lib/game-screens.ts:33-34`): `intro`,
  `launchpad` and `mission-planner` → `missions`; `transit` → `flight`;
  `rocket-workshop` → `hangar`; and `galaxy`, `narrative-ledger`,
  `instrument-hub`, `tess-discovery`, `asteroid-discovery`,
  `saturn-storm-search`, `radio-meteors`, `probe-scan`, `probe-watch`,
  `sky-pointing`, `community-research` → `hub`. Parked ids in neither that map
  nor the live list (`hub-subsurface`, `build`, `market`, `refinery`) fall to
  the default screen, `missions` (`web/lib/game-state.ts:49, 196-197`).
  `targets`, `rocket-buy` and `fab` all render the same launch review when a
  mission and target are loaded
  (`web/components/game/MissionSetupRoutes.tsx:122-135`).
- **Most missions are data variants over the same five run screens**:
  `flight → landing → mining → delivery → debrief`
  (`web/components/game/MissionOperationRoutes.tsx`). The type of mission
  changes data, copy and exits, not the scene set.
- **Only some screens and mission flows play inside engine-style layered
  scenes** (a rendered 2D/3D world or simulation layer with UI on top): the
  Hub, transit (2D Canvas + hidden TakeOn simulation host), laser mining
  (PixiJS), TakeOn rover field mining, outpost construction and rover delivery,
  the embedded location scan (hybrid: WebGL globe or TakeOn body with SVG and
  DOM controls), and the timed-anomaly flight and strike. Landing is a hybrid
  of SVG and a masked TakeOn field. The mission board map, planner, debrief,
  Mission Log and Surface Silo are DOM screens, and the board map's worlds are
  permanent SVG placeholders (`MissionBoard.tsx:299-303`).
- **Easiest to understand:** single-target client mining, free mining / open
  prospecting, and flyby. Each has a one-line primer and an obvious order.
- **Hardest to understand because of a design/development gap:** the survey
  probe / planner survey. It is offered to the player, then points at a retired
  Data hub and pauses after launch. Event chains (paused radio confirmation,
  archive unavailable) and rover dispatch / outpost naming are the next worst.
- **Hardest as an intended challenge:** the three-reading satellite location
  scan (separate payload, aim of 18° tolerance, hold to transmit, three times).
  Orbiter insertion timing and timed asteroid/comet beam pockets are also
  intended challenges, but each is wrapped in avoidable copy gaps.
- **Best flows and assets:** the Hub (animated world sim + Blender kit +
  facility hit targets), the shared TakeOn rover field, the PixiJS laser mining
  scene, and the location scan. **Worst:** the SVG-placeholder solar-system map,
  the three different base backdrops, the mixed-svg/TakeOn landing scene, and
  the four-screen rover dispatch detour.
- **Fresh outpost completion passed on `/game`.** With `outposts`,
  `firstOutpostPlacedAt` and `miningSettlements` removed, completing the habitat
  in the TakeOn field wrote `outposts["solar:moon:prime"]` and
  `firstOutpostPlacedAt`, and the Mining settlement panel appeared before and
  after a reload. Details are in section 2.

## 2. Fresh outpost completion check (live `/game`, 17 Dec 2026)

**Setup.** Using the seeded QA account and the running local stack, PocketBase
was patched to a pre-outpost save: `outposts`, `firstOutpostPlacedAt` and
`miningSettlements` were removed; the Moon prime field (`solar:moon:prime`,
revision 63) had its structures cleared and its rover set to
`{ iron-plate: 4, silica: 4, titanium: 2 }` at `(48,48)`, revision 64. Browser
local game state was cleared on each navigation, so every screen loaded from
PocketBase.

**What was pre-seeded.** This was not a from-scratch landing, mining and
shipment run. The save already had the Moon touchdown, the construction-parts
receipts (`deliveryReceipts`) and the earlier base state, and the field
materials were seeded into PocketBase rather than mined and refined locally.
The fresh part played here is the in-field completion: refine glass, place the
foundation, choose Habitat, place the solar array, wait for the habitat to
finish, write the outpost record and show the settlement panel. The shipment
flight and the raw-ore drilling were not replayed.

**Played on `/game/missions`.** The Moon location panel showed the construction
site and `Open site construction`; the Mining settlement panel was **not**
present.

1. `Open site construction` opened `PlayerOutpostField` (TakeOn field, canvas
   world plus DOM controls).
2. `Fuse glass`: cargo became `glass 1 · iron-plate 4 · silica 2 · titanium 2`.
3. `Place habitat foundation`: `habitat-frame` placed at `(49,48)`; cargo
   `iron-plate 2 · silica 2 · titanium 1`.
4. `Choose Habitat`, then `Place solar array` was refused because the faced
   tile held the foundation. The status said to move the rover. `Move rover
   down`, then `Power and complete Habitat` placed the solar array at `(48,50)`.
5. About 31 seconds later the habitat completed. The field saved, read the
   habitat back from PocketBase, and wrote the outpost. The screen showed
   `Habitat saved. Client contracts are now available on the Mission Board.`
   and `First outpost persisted · Mission Board clients unlocked`.
6. `Back to Moon site`: the Moon panel now showed `Habitat built at this site.`
   and the **Mining settlement** panel with `Load a rover payload`. The All
   contracts tab count moved from 0 to 41.
7. A full reload of `/game/missions` (local state cleared again) showed the same
   built habitat and Mining settlement panel. `Storylines` showed 102 and
   `Special events` showed 7 at this state.

**PocketBase record after completion.**

- `player.firstOutpostPlacedAt = 1797512347366`
- `player.outposts["solar:moon:prime"] = { targetId: "moon", zone: "prime", builtAt: 1797512347366 }`
- `player.miningSettlements = {}`
- `solar_fields` record revision 69 with structures
  `habitat@(49,48)` and `solar-array@(48,50)`

The legacy Moon backfill in `outpostsForPlayer` cannot create this record,
because the starting save had no `firstOutpostPlacedAt` at all. The record came
from the completed habitat write path (`PlayerOutpostField.tsx:39-71` →
`useAuthSync.markFirstOutpostPlaced`, `web/lib/contexts/useAuthSync.ts:736-755`).

Screenshots: `.scene-shots/fresh-outpost-0-before.png`,
`fresh-outpost-1-field.png`, `fresh-outpost-3-persisted.png`,
`fresh-outpost-4-panel.png`, `fresh-outpost-5-reloaded.png`.

**Copy issues seen during the play.**

- The same action has three names: `ESTABLISH OUTPOST` in a mining run
  (`SolarMiningPreview.tsx:181`), `Open site construction` on the Moon panel
  (`MoonConstructionPanel.tsx:63`), `Open this landing site · place foundation`
  in delivery (`DeliveryScreen.tsx:284`), and `Establish your first outpost` as
  the field title. The location summary tells the player to “tap ESTABLISH
  OUTPOST” (`MissionBoard.tsx:1101`), which is not the button on that screen.
- `First outpost persisted` is developer wording in player-facing UI
  (`PlayerOutpostField.tsx:165`).
- The Moon stock panel mixes shipped ore (aluminium, silicon, nickel) with
  recipe items (iron plate, glass, titanium): “Iron plate · 4/2 · 0 more
  aluminium needed” (`MoonConstructionPanel.tsx:55-59`). Nothing explains that
  the delivered ore is traded for the recipe stock.

## 3. Every mission and mechanic, mapped to scenes

### 3.1 Live mission families

| Mission / mechanic | Setup | Run scenes | Ends | Engine-style layered scene? |
| --- | --- | --- | --- | --- |
| Extraction (onboarding M1: `generated-s1-starter-bulk-1`, `generated-s1-volatile-bulk-2`) | Board → launch review | `flight` (TransitScene2D Canvas) → `mining` (Pixi MiningCanvas) → return `flight` → `debrief` | `hub` | Yes |
| Transport (onboarding M2: `lnm_m3_relay_bennu_vesta` (“Belt Courier Run”, authored TOML) and `lnm_m3_relay_itokawa_eros` (“Nickel Line Handoff”)) | Board → launch review | `flight` → `mining` → `flight` to depot → `delivery` (manual TakeOn rover dropoff) → `flight` home → `debrief` | `hub` | Yes |
| Deep-Core Relay (`lnm_relay_psyche_ceres`; tagged TRANSPORT, Free Ops sequence) | Board → launch review | Same five run screens (Psyche → Ceres) | `hub` | Yes |
| Daily client contracts (`dcp-<date>-<client>-…`; three slots per eligible client plus affinity slots) | Board → launch review | `flight` → `mining` (MiningScreen laser) → return `flight` → `homecoming` cargo sheet (live Hub scene + DOM sheet) → `debrief` | `hub` | Yes at run and homecoming; debrief is DOM |
| Daily client build jobs (`dcp-…-construct-*`: fuel depot, battery station, fabrication pad) | Board → launch review | Same flight/mining/home loop; structure applies at debrief (`ConstructionSystem`) | `hub` | Yes (reuses mining run); no build scene |
| Fixed client ladder rows (`generated-s4-metal-prospect-3`, `generated-s4-command-reserve-4/5`) | Board → launch review | Same client mining loop | `hub` | Yes |
| Free mining (`freeops-self-directed-mining`, authored TOML) and open prospecting (`self-directed-prospecting`) | Board → launch review | `flight` → `MiningTrip` (open-ended Pixi run, 80 laser charges, hold capacity) → return `flight` → `debrief` (free haul stored) | `hub` | Yes |
| Materials focus run (`focus-resource-mining`, shown while `resourceFocus` has missing ore) | Board → launch review | Client-style `MiningScreen` loop; partial hauls store in the silo | `hub` | Yes |
| Planner — mine (`self-plan-*`, work `mine`) | Board location panel → embedded `MissionPlannerScreen` (DOM) → launch review (canvas pad) | `flight` → `MiningTrip` (no zone) or `SolarMiningPreview` TakeOn field (zone set) → return → `debrief` | `hub` | Yes at run; setup is DOM |
| Planner — deliver (`self-plan-*`, work `deliver`) | Planner; target is a forward cache or the saved landing site | `flight` → `delivery` (TakeOn rover drive, dump and redock; or timed unload pad over a read-only iso field) → return → `debrief` | `hub` | Yes |
| Planner — survey (`self-plan-*`, work `survey`) | Planner; 1–24 sectors, gated on `data-hub` | `flight` → probe placed on arrival → `debrief` (“survey is paused”) | `hub` | Flight yes; the probe mechanic has no live screen |
| Rover payload and mining settlement (`self-plan-*` with `loadRover`, at a built outpost) | Site panel → planner (`Load a surface rover payload`) → launch review (`Prepare rover` → `Return to <body> · dispatch rover`) | No flight: the loaded pad rover is returned to the site and consumed; the settlement then pays hourly cycles | Site panel | Planner and board are DOM; launch review has a canvas pad; no dispatch scene |
| Location progression: scan / chart → flyby → orbiter → lander → parts & outpost (`story-planet-scan-satellite-launch`, `flyby-<body>`, `orbiter-<body>`, `lander-<body>`, planner deliver) | Board location panel (progression strip and one main action) | Flight → embedded `LocationScan` on the board (chart); flight → DOM debrief (flyby); flight with timed insertion window → DOM debrief (orbiter); flight → `landing` → `debrief` (lander); planner deliver → `delivery` → outpost field (parts) | `hub` / `missions` | Scan, flight, landing and delivery are layered; flyby/orbiter debriefs are DOM |
| Outpost habitat construction (`PlayerOutpostField`) | Moon panel `Open site construction` / `Continue construction` / `Open built habitat`; delivery `Open this landing site · place foundation`; mining preview `ESTABLISH OUTPOST` | TakeOn field: drill/refine, place foundation, choose Habitat, place solar array to power completion | Board (outpost record + client contracts unlock) | Yes |
| Shower runs (`self-directed-orionids-night-run`, `self-directed-leonids-shower-run`, `self-directed-geminids-shower-run`) | Events card or live map marker; only in that shower's window or when the run is already in flight | `flight` → shower-field `mining` variant (Pixi; CATCH 20 fragments) → return `flight` → `debrief` | `missions` / `hub` | Yes |
| Orionids special missions (`self-directed-special-<shower>-…`) and fragment bench | Events tab (badge, gold, Meteorite Mastery or voucher unlocks) | Open-ended `MiningTrip` flight loop; fragments held/redeemed/combined in the Events tab | `debrief` | Yes at run; bench is DOM |
| Timed asteroid and comet mining (PocketBase `anomalies`, no `MISSIONS` row) | Map anomaly marker (exploration unlocked) | `LocationScan` tap-ring “Scan” ×3 (in `missions`) → `Send ship` → `AnomalyFlight` (TakeOnFlight canvas, 5–10 min trip, sample pickups) → `Begin mining` → `TakeOnPocket` beam-timing strike ×3 → `Collect <n> francs` | Map | Flight and strike are layered TakeOn scenes; map and ring scan are DOM/SVG |
| Planetary scan satellite (offered until the first launch) | Board / base Next step (`Launch the scanner`) | `flight` → `LocationScan` embedded in `missions` → `debrief` | `missions` / `debrief` | Flight and scan are layered |
| Agency launches, servicing, probes, exoplanet survey | Catalog rows for telescopes, Saturn imager and servicing appear only while active or recovering (`runtimeCatalog.ts:97-112`); survey probes via planner survey; exoplanet flights only for confirmed discovered worlds | Flight and/or `debrief`; probes pause; no live probe console | Varies | Flight layered; rest parked or DOM |
| Events board and shower chains | Events tab (`mission-board-view.ts:200-300`) | Cards only: `RADIO CONFIRMATION PAUSED`, `SCIENCE MISSION PAUSED`, `ARCHIVE UNAVAILABLE` | — | No scene |
| Base, workshop and launch operations | Hub; `hangar`; `targets`/`rocket-buy`/`fab` → launch review (blocked while the pad needs service); `surface-silo`; `mission-history` | Hub Canvas world + DOM HUD; Workshop room canvas + DOM; LaunchPadView canvas + DOM review; **LaunchSequenceCanvas** overlay; Silo DOM table; Mission Log DOM list | — | Hub, pad and launch overlay are layered; workshop is a canvas card; silo and log are flat |

**Scale on 17 Dec 2026.** The static `MISSIONS` list has 14 rows: 5 generated
ladder rows, 4 authored/hardcoded free-op transport and free-mining rows, 4
generated self-directed client-template rows, and 1 open prospecting row
(`web/lib/data/missions.ts:198`). The four generated self-directed client rows
are filtered off the live board while the daily pool exists
(`web/lib/hooks/useMissionRelayModels.ts:71`). Runtime rows add flyby, orbiter
and lander per eligible body, the scanning satellite, live-window showers,
unlocked shower specials, resource focus runs and saved plans
(`web/lib/runtimeCatalog.ts:177-372`). Only two mission TOML files exist:
`shared/authoring/missions/client-contract.toml` and `free-mining.toml`. On
the QA board after the outpost unlocked, the counters read **All contracts
41**, **Storylines 102**, **Special events 7**; before the outpost completion,
All contracts read 0 (client contracts are hidden until
`clientContractsUnlocked`, `MissionBoard.tsx:709-710`).

### 3.2 Mechanics outside mission rows

- **One next step.** The Hub shows one Next step card from `nextStep(player)`
  (resume scan, chart, flyby, orbiter, land, outpost, client work, research;
  `HubScreen.tsx:309-313`, `web/lib/next-step.ts`). The location panel repeats
  the progression as `Scan · Flyby · Orbiter · Lander · Parts & outpost` with
  one main action (`MissionBoard.tsx:1091-1115`).
- **Coaches and Flight Plan.** `FlightPlan`, `trainingCoachSteps` and the
  Extraction/Transport coach copy are not mounted on live `/game` routes:
  `FlightPlan` is only in the stage fixture (`StageClient.tsx:179`); the live
  layout has an empty `flight-plan-slot`. The live first-run guide is the Next
  step card.
- **Base facilities.** Launchpad sheet, Agency Hub/Mission Log, Surface Silo
  route, Workshop. The Base itself is the animated two-canvas scene. Older Base
  services (Exchange, Refinery, Build, Subsurface, Community research, Data
  hub/instruments) are parked
  (`notes/decisions/Parked features removed in cycle 11 (2026-11-27).md`).
- **Launchpad wear and service (launch gate).** After the pad's launch limit,
  `padNeedsService` blocks new launches (`MissionSetupRoutes.tsx:129-140`). The
  Hub marks the pad “Service needed”, adds a “Launchpad service needed” notice
  and offers `Service launchpad` in the launchpad sheet
  (`HubScreen.tsx:182, 212, 398-412`; `useEconomyActions.ts:37`).
- **Rocket classes, hull research and weekly parts.** Pad/agency level gates
  rocket classes in the Workshop and launch review
  (`rocketPadLevel(model) <= padLevel`, `AgencyWorkshopScreen.tsx:61-64,
  130-131`; `MissionLaunchControl.tsx:46`). Research XP unlocks hulls in the
  Workshop (`AgencyWorkshopScreen.tsx:81-84, 175-180`). The Workshop also shows
  the weekly rocket part and research passport progress
  (`AgencyWorkshopScreen.tsx:12, 80, 273-274`); the standalone research screens
  are parked.
- **Workshop.** Hull research with XP, part stations, lander fitting and
  “assemble and roll out” (`AgencyWorkshopScreen.tsx`).
- **Launch sequence.** Hold ignition on the launch review; `LaunchSequenceCanvas`
  plays in place over `LaunchPadView` (`MissionSetupRoutes.tsx:124-135`).
- **Surface Silo panel** (`/game/surface-silo`): storage fill, ore table,
  overflow message (`SurfaceSiloPanel.tsx`).
- **Mission Log / Agency Hub** (`/game/mission-history`): records list with
  procedural destination thumbnails and a Citizen science archive note
  (`MissionHistoryScreen.tsx`).
- **Friends, appearance, settings** (Hub menu sheets); **Orionids global
  shower chrome** (DOM overlay with event art and quiz when a window is live,
  `OrionidsShowerChrome.tsx`).
- **Mining settlement cycle.** Each station rover pays one cycle per real hour
  through idempotent ledger grants, capped at 24 catch-up cycles, and converts
  raw output 2:1 into +1 aluminium, +1 silicon, +1 nickel in the Surface Silo
  (`MiningSettlementSystem.ts`). Refineries are not built yet.

### 3.3 In code and data, but not reachable on live `/game`

These remain in the codebase and saves but have no live route or are paused.
They are listed so the mission map is complete, not as current player features.

- Removed or renamed screen ids no longer have routes. `intro`, `launchpad`
  and `mission-planner` map to `missions`; `transit` maps to `flight`;
  `rocket-workshop` maps to `hangar`; eleven map/instrument/community ids map
  to `hub`; and the remaining parked ids (`hub-subsurface`, `build`, `market`,
  `refinery`) fall to the default screen `missions`
  (`web/lib/game-screens.ts:33-34`, `web/lib/game-state.ts:196-197`).
- **Survey probe loop:** the planner can create survey plans and a probe is
  placed on arrival, but `placeProbe` sets `scanStartedAt: null` so mapping
  waits for a manual SCAN at the retired Data hub (`survey-probe.ts:82-90`);
  debrief copy says “Its survey is paused; your progress has been preserved”
  (`DebriefScreen.tsx:162, 247`). Probe follow-up contracts only appear if they
  are already the active mission (`runtimeCatalog.ts:294-304`).
- **Leonids / Orionids chain steps:** step 2 for Leonids is “radio
  confirmation”, shown as `RADIO CONFIRMATION PAUSED`
  (`mission-board-view.ts:229, 265`); `chainNextScreen` still returns
  `'radio-meteors'` (`orionids/chain.ts`), which now folds to `hub`. World
  Space Week cards show `SCIENCE MISSION PAUSED` (`mission-board-view.ts:288`).
  As of 17 Dec 2026 all three 2026 shower windows have ended (Orionids ended
  8 Nov, Leonids 1 Dec, Geminids 15 Dec; `web/lib/data/sky-events.ts`).
- **Agency launches and servicing:** telescope, Saturn imager and servicing
  missions are included in the catalog only while that flight is already active
  or recovering; they are not offered as new work
  (`runtimeCatalog.ts:95-112`). Probes, community research, consensus review,
  votes, ground telescopes and classification consoles live on parked screens
  only; the Mission Log keeps an archive note.
- **Citizen science archive:** Mission Log records classifications and survey
  history, with a note that these activities are paused.
- **Client surplus sales:** the affinity-3 client surplus sale logic exists
  (`web/lib/client-sales.ts`, `onSellToClient` on the game context,
  `game-context.tsx:567`), but no live component calls it. The only live ore
  sale path is the `Sell` choice on Cargo home (see section 8).

## 4. Which scenes are actually engine-style layered scenes

Definition used here: an **engine-style layered scene** has a rendered world or
environment layer driven by simulation or game state (Canvas2D world painter,
WebGL, PixiJS, TakeOn), with a separate UI and control layer on top.
**Hybrid** mixes hand-drawn SVG/DOM art with a renderer for part of the scene.
**Flat UI** is DOM only.

### 4.1 Live routes and embedded scenes

| Screen / scene | Render layers | Verdict |
| --- | --- | --- |
| `hub` (Earth Base) | `BaseWorldCanvas` animated Canvas2D world sim + `drawBaseScene` facility canvas (`@takeon/base-scene`, Blender kit sprites) + transparent DOM facility buttons aligned over it + DOM HUD and sheets (`HubScreen.tsx:168-179, 278-291`) | **Engine-style layered scene** (strongest in the game) |
| `missions` (Mission Board, main view) | DOM `ScreenFrame` + CSS `GalaxyMap`; every map node and the selected-location globe are `TakeonBodyPlaceholder` SVG (`MissionBoard.tsx:299-303, 411-420`) | **Flat UI / menu with embedded scenes** |
| → `LocationScan` (embedded in `missions`) | CSS/SVG star field and satellite/beam overlay + WebGL `MapPlanet3D` body (or TakeOn `TakeOnPocket` canvas for timed targets) + DOM controls (`LocationScan.tsx:163-188`) | **Hybrid layered scene** |
| → `AnomalyFlight` / `TakeOnPocket` (embedded in `missions`) | TakeOnFlight canvas + DOM controls; TakeOn seeded body canvas + DOM tap footer (`MissionBoard.tsx:1018-1048`) | **Engine-style layered scenes** |
| → `PlayerOutpostField` (portal over the board from `MoonConstructionPanel`; inline in `SolarMiningPreview` and `DeliveryScreen`) | TakeOn `TakeOnMount` canvas (Pixi + WASM) + DOM status/controls (`PlayerOutpostField.tsx:107-167`) | **Engine-style layered scene** |
| `targets`, `rocket-buy`, `fab` | All resolve to `MissionLaunchControl`: Canvas2D `LaunchPadView` (`@takeon/base-scene` pad drawing) + DOM briefing/rocket choices; `LaunchSequenceCanvas` overlay at ignition (`MissionLaunchControl.tsx:81-110`, `MissionSetupRoutes.tsx:122-135`); DOM recovery card when mission/target missing | **Illustrated canvas pad + DOM overlay** |
| `flight` (Transit) | Visible `TransitScene2D` Canvas2D (stars, rocket, route) + DOM HUD; `TakeOnFlight` canvas is kept offscreen as the simulation host only (`TransitScreen.tsx:236-249`) | **Engine-style layered scene** (custom 2D renderer, TakeOn simulation) |
| `landing` | `LandingScene`: hand-drawn SVG stars, planet limb, lander and flame + masked read-only `TakeOnMount` iso field fading in + optional Canvas2D `SolarOrbitGlobe`/`SolarSurface` behind an env flag (`LandingScene.tsx:120-176`); DOM `SceneFrame` chrome (`LandingScreen.tsx:104-127`) | **Hybrid layered scene** (mixed art stacks) |
| `mining` | PixiJS `MiningCanvas` loads `mining.scene.json` + procedural laser field; DOM `MiningControls` and Menu overlay (`MiningCanvas.tsx:178-195`, `MiningScreen.tsx:619-800`); `MiningTrip` uses the same Pixi canvas with its own DOM controls (`MiningTrip.tsx:78-92`) | **Engine-style layered scene** |
| → `SolarMiningPreview` (zoned mining) | TakeOn `TakeOnMount` rover field + DOM buttons/status (`SolarMiningPreview.tsx:142-181`) | **Engine-style layered scene** |
| `delivery` | TakeOn `TakeOnMount` canvas + DOM actions: either interactive rover drive/dump/redock or timed unload pad over a read-only iso field (`DeliveryScreen.tsx:250-355`); construction-parts variant opens `PlayerOutpostField` | **Engine-style layered scene** |
| `debrief` | DOM `BoardFrame` + styled terrain backdrop; small Canvas2D `SolarOrbitGlobe` inset (SVG placeholder while loading or on error) (`DebriefScreen.tsx:134-141, 236-241`); Pixi `ScrapSequenceCanvas` for ship destruction only | **Flat results board with small canvas inset** |
| `homecoming` (sheet in the run, not a route) | Full live `HubScreen` base scene as the background + DOM cargo split sheet (`HomecomingScreen.tsx:74-80`) | **Engine-style layered scene + sheet** |
| `hangar` (Workshop) | Canvas2D `WorkshopRoomCanvas` room drawn by `drawWorkshopRoom` + rocket/part `<img>` art + DOM fit/research controls (`AgencyWorkshopScreen.tsx:185-253`) | **Canvas room card + DOM controls** (not a simulated world) |
| `surface-silo` | Pure DOM header, meter and table (`SurfaceSiloPanel.tsx:31-55`) | **Flat UI** |
| `mission-history` | DOM `BoardFrame` “Agency Hub” list; Canvas2D `DestinationLandscape` thumbnails on records (`MissionHistoryScreen.tsx:54, 115`) | **Flat UI with canvas thumbnails** |
| Global background / overlay | `HubWorldBackground` (`TerrainScene`, Blender terrain PNG bands) behind every boxed non-hub screen (`GameLayoutClient.tsx:331-338`); `OrionidsShowerChrome` DOM overlay with event images (`OrionidsShowerChrome.tsx:131-143`) | Static backdrop; DOM overlay |

### 4.2 Which mission flows run inside engine-style scenes

| Mission / mechanic | Core play scene | Engine-style layered? |
| --- | --- | --- |
| Client mining (M1, daily, fixed ladder, build jobs) | Pixi `MiningCanvas` + `MiningControls` | **Yes** |
| Free mining, open prospecting, focus run, shower runs | Pixi `MiningTrip` / `MiningScreen` (CATCH overlay on shower runs) | **Yes** |
| Zoned field mining | TakeOn field (`SolarMiningPreview`) | **Yes** |
| Outpost habitat build | TakeOn field (`PlayerOutpostField`) | **Yes** |
| Transport, construction-parts delivery, forward-cache delivery | TakeOn field (`DeliveryScreen`) | **Yes** |
| Standard transit and return | Canvas2D `TransitScene2D` + hidden TakeOn simulation host + DOM HUD | **Yes** (custom world layer) |
| Chart / location scan | WebGL `MapPlanet3D` or TakeOn `TakeOnPocket` + SVG overlay + DOM controls | **Yes, hybrid** |
| Timed asteroid / comet | TakeOnFlight (`AnomalyFlight`) + TakeOn `TakeOnPocket` strike | **Yes** for flight and strike; ring scan is DOM/SVG |
| Orbiter insertion | Same `TransitScreen` flight scene, arrival button and 8 s window | **Yes** (flight); no separate orbit scene |
| Flyby | `TransitScreen` flight → DOM debrief | **Yes** (flight only) |
| Standalone lander | `TransitScreen` flight → `LandingScreen` hybrid → DOM debrief | **Partly** |
| Satellite / telescope launch | `TransitScreen` flight → DOM debrief | **Yes** (flight only) |
| Rover payload staging and settlement dispatch | DOM board panel + DOM planner + launch review with canvas pad; no flight scene | **No** (canvas pad on review only) |
| Locations / mission board browsing, planner, debrief settlement, mission log, silo | DOM screens | **No** |
| Events cards, chains, Orionids bench | DOM in Events tab / global overlay | **No** |

### 4.3 Shared engines and assets

- **TakeOn rover engine (`@takeon/engine`, `@takeon/pixi`, WASM
  `takeon-0.3.0-solar.1.wasm`)** through `TakeOnMount`: used by
  `SolarMiningPreview`, `PlayerOutpostField`, `DeliveryScreen`, and as a
  read-only backdrop in `LandingScene`. Shared six-wheel rover model
  (`highObliqueRover.ts`), saved solar-field revisions (`SolarFieldSync.ts`),
  body-based terrain colours (`terrainColour.ts`).
- **`@takeon/base-scene`** `drawBaseScene`: Hub facility canvas, `LaunchPadView`
  and the Workshop room site assets.
- **`@takeon/flight-engine`** `TakeOnFlight`: hidden simulation host in
  `TransitScreen`; visible in `AnomalyFlight`. `TakeOnPocket` seeded body
  canvas for timed targets and the scan.
- **PixiJS**: `MiningCanvas` loads `mining.scene.json` and
  `ScrapSequenceCanvas` handles destruction. `mining.scene.json` is the only
  one of the six `web/public/game/scenes/*.scene.json` files loaded by
  production route code (`MiningCanvas.tsx:181`); the other five appear only in
  data and registry files (`web/lib/data/scenes.ts`,
  `web/lib/engine/authored-scenes.json`,
  `shared/engine/game-map.generated.json`), not in a live loader.
- **WebGL**: `MapPlanet3D` for the location-scan globe and the Hub's Earth
  inset.
- **Custom Canvas2D painters**: `BaseWorldCanvas` + `lib/world/world-sim`
  (Hub world), `TransitScene2D` (flight), `SolarOrbitGlobe`/`SolarSurface`,
  `DestinationLandscape`, `WorkshopRoomCanvas`.
- **2D art and sprites**: rocket assets and livery (`/game/assets/rockets`,
  `rocket-assets.ts`), Blender base kit sprites (`structureSprite`), terrain
  kit bands (`TerrainScene`), Orionids event art.

## 5. Easiest and hardest to understand

This ranks comprehension, not completion time or skill. A long, clear run ranks
higher than a short, confusing one.

### 5.1 Ranked easiest → hardest

| # | Mission / mechanic | Why | Main cause |
| --- | --- | --- | --- |
| 1 | Single-target client mining contract | One-line primer “Fly out, drill the minerals the client ordered, and bring the cargo back to Earth”, steps `Launch › Mine › Return` (`mission-primers.ts:239`); clear gate line and payout on the card | Clear |
| 2 | Free mining / open prospecting | “No client and no order to fill… store the haul in your silo” (`mission-primers.ts:231-235`); Menu explains every mining control (`MiningScreen.tsx:47-53`) | Clear |
| 3 | Flyby | “Fly to the destination for a close pass without landing or collecting ore” (`mission-primers.ts:121`); auto flight and debrief | Clear |
| 4 | Own-program satellite / telescope launch | “Carry your own satellite up, release it into orbit, and bring the ship home” (`mission-primers.ts:142-148`); mild oddity: target label “Destination not selected” | Mostly clear |
| 5 | Standalone lander | “Fly to the body and make a controlled landing… no rover or mining run is involved” (`mission-primers.ts:117`); one extra prep step: fit the lander in the Workshop | Mostly clear |
| 6 | Workshop hull research and fitting | One sentence names hull, XP cost and mission alternative (`AgencyWorkshopScreen.tsx:174-181`); stat chips (`40U cargo`, `Laser T2`) are unexplained shorthand | Jargon |
| 7 | Outpost habitat construction | Disabled-in-order buttons and fixed recipe copy make the build itself clear (`PlayerOutpostField.tsx:145-163`); three names for entry, stock/recipe mix, “persisted” copy | **Design gap** + mild logistics puzzle |
| 8 | Location scan / chart | Strong in-scene phase headings: Release the satellite → Aim the dish → Signal locked · send to Earth (`LocationScan.tsx:156-159`); drag-aim on a thin track and the rocket launch leg are undersold | **Intended challenge** + minor gap |
| 9 | Cargo home settlement sheet | Three labelled choices with hints and per-unit controls (`HomecomingScreen.tsx:29-33`); conflicts with “Ore is stored, never sold” and “units left behind” copy | **Design/documentation conflict** |
| 10 | Two-leg transport / construction-parts delivery | Primer is clear (`mission-primers.ts:209`); there are two delivery mechanics (manual TakeOn drive vs 8 s timer unload) and “construction parts” model is unexplained | **Mixed**: intended logistics + gap |
| 11 | Orbiter insertion | Clear primer (`mission-primers.ts:125`), but the flight says “align the probe before the window closes” with no alignment control, and the 8 s window needs two taps (`TransitScreen.tsx:289-290`) | **Intended timing challenge + copy gap** |
| 12 | Mining settlement / rover dispatch | Panel is explicit but describes a four-screen detour: planner → tick “Load a surface rover payload” → save → prepare rover → return here; repeats “Do not launch a mining flight” (`MiningSettlementPanel.tsx:63`) | **Design gap** |
| 13 | Timed asteroid / comet mining | “Scan the target: tap the pulsing ring” reuses “Scan” for a different action; 5–10 min wait; payout wording mixes francs and an unexplained treasury (`MissionBoard.tsx:1020-1047`) | **Intended beam challenge + gap** |
| 14 | Events / shower chains / special missions | On 17 Dec 2026 no window is live; cards show `RADIO CONFIRMATION PAUSED`, `SCIENCE MISSION PAUSED`, `ARCHIVE UNAVAILABLE`; bench terms (`HELD`, `CAUGHT`, `REDEEMED`, `MAKE FIREBALL`, `Meteorite Mastery`) are unexplained | **Design gap** |
| 15 | Survey probe / planner survey | Instruction points at a retired Data hub; probe is placed with `scanStartedAt: null` and the debrief calls the survey paused; follow-up contracts are effectively unreachable | **Design gap (hardest overall)** |

### 5.2 The two kinds of “hardest”

**Hardest intended challenge: the three-reading satellite location scan
(charting).** The player must first launch the scanning satellite, then
separate the payload, aim the dish into a lit sector (18° tolerance) and hold to
transmit, three times (`SurveyScanSystem.ts:13-14`, `LocationScan.tsx:156-240`).
It is the gate to every surface mission, so a player who cannot aim is blocked.
The in-scene copy is the best in the game, so the difficulty reads as fair. The
only avoidable parts are that the launch leg is undersold by the Base card
(“Launch the scanner”) and that drag-aim sits on a thin track with small arrow
buttons.

**Hardest design/development gap: the survey probe / planner survey.** A
player can choose Survey in the planner, read “Press SCAN at the Data hub to
start”, fly the mission and place a probe, then find that the Data hub screen
was retired to the Hub and the debrief says the survey is paused
(`mission-planner.ts:69, 132`, `DebriefScreen.tsx:162, 247`). Nothing in the
live game explains how to resume it, and probe follow-up contracts cannot
normally be started. The mission cannot be understood or finished as written.
Runners-up for gap-driven confusion: event chains with paused steps and
unexplained badge jargon; rover dispatch/settlement and outpost naming; and the
timed-anomaly reward story.

**Mixed cases worth naming separately.** Orbiter insertion and timed
asteroid/comet mining are intended challenges wrapped in fixable copy gaps.
Outpost construction is a fair logistics puzzle wrapped in naming and material
model gaps. Cargo home mixes a clear three-choice sheet with a rule conflict
about selling ore.

**Client contract lock.** Hiding client contracts until the first outpost is a
deliberate onboarding gate (0 → 41 contracts on the board in the live check).
The gap is in the wording: the lock line always says “Deliver parts to the
Moon” (`MissionBoard.tsx:1256`), `MoonConstructionPanel` is rendered only for
`moon` (`MissionBoard.tsx:1056`), and the site summary tells the player to tap
`ESTABLISH OUTPOST` (`MissionBoard.tsx:1101`). Other bodies with an outpost
record have the settlement panel but no matching construction-parts panel.

## 6. Best and worst flows

### Best flows

1. **Client mining contract.** One primer, one gate line, one fixed run order
   and a labelled debrief ledger (`MissionDebrief` rows: mining fee, transport
   fee, contract value, vehicle, net). The player always knows the next screen.
2. **Hub Next step + location progression strip.** One card on the Base and one
   `Scan → Flyby → Orbiter → Lander → Parts & outpost` strip on the map; the
   best comprehension devices in the game (`HubScreen.tsx:309-313`,
   `MissionBoard.tsx:1091-1115`).
3. **Location scan.** One heading and one sentence per phase, aligned/locked
   feedback, hold progress (`LocationScan.tsx:156-159, 235`).
4. **Mining controls and Menu.** One control set across laser and rover modes,
   FIRE/DRILL/SCAN/CATCH rules, a seam aim cue and a one-minute target
   (`MiningScreen.tsx:47-53`, `MiningControls`, `product.md` pacing rule).
5. **Outpost field step gating (verified live).** Buttons enable in the fixed
   order glass → foundation → choose Habitat → solar array; the completion
   message names the unlock (`PlayerOutpostField.tsx:160-165`).
6. **Launch review.** Canvas pad with the actual vehicle, `Selected` / `Does
   not fit` / `Choose stored rocket` / `Build · price` choices (`MissionLaunchControl.tsx:100-110`).

### Worst flows

1. **Rover dispatch / mining settlement.** Four screens (location panel →
   embedded planner → launch review → location panel) to station a rover, with
   a hidden checkbox in the planner, a button whose label changes from `Prepare
   rover` to `Return to <body> · dispatch rover`, and copy that tells the
   player not to launch a mining flight (`MiningSettlementPanel.tsx:63`,
   `MissionPlannerScreen.tsx:98-108`, `MissionLaunchControl.tsx:73-95`).
2. **Outpost entry and material model.** `ESTABLISH OUTPOST` vs `Open site
   construction` vs `Open this landing site · place foundation`; Moon-only
   parts panel; stock and recipe listed side by side without the conversion
   explained (`SolarMiningPreview.tsx:181`, `MoonConstructionPanel.tsx:47-63`,
   `DeliveryScreen.tsx:284`).
3. **Survey probe.** Offered in the planner, then paused with instructions to
   open a retired screen (section 5.2).
4. **Events chain.** Paused radio step, paused science missions, archive
   unavailable; badge and inventory jargon on the Events tab
   (`mission-board-view.ts:229-288`).
5. **Orbiter insertion.** “Align the probe” describes no control; the 8 s
   window starts on the first tap with no visible timer bar
   (`TransitScreen.tsx:289-290`).
6. **Delivery dual mechanics.** Manual TakeOn rover drive/dump/redock for
   outpost parts and the tutorial leg, versus an 8 s automatic unload pad for
   other deliveries, with no warning which one the player will get
   (`DeliveryScreen.tsx:256-336`).
7. **Timed anomaly.** A tap-ring “Scan” (three taps), the same word as the
   orbital scan, then a 5–10 minute wait, then a beam strike; the reward line
   says francs while the decision note and server receipt also describe a
   weekly treasury (`MissionBoard.tsx:1020-1047`, `treasury.go`).

## 7. Best and worst asset setups

### Best

- **Hub (Earth Base).** The only screen with a true animated world simulation
  layer (`BaseWorldCanvas` + `lib/world/world-sim`), a separate facility canvas
  drawn by `@takeon/base-scene`, real Blender kit sprites by level, DOM hit
  targets placed on the drawn objects, DOM HUD and sheets on top
  (`HubScreen.tsx:130-179, 278-330`). This matches the “one side-on view of the
  base” decision best.
- **TakeOn rover field.** One engine and one rover across field mining, outpost
  construction, delivery and the landing backdrop; persistent revisioned
  fields; body-based terrain colours (`TakeOnMount`, `SolarFieldSync.ts`,
  `terrainColour.ts`).
- **Laser mining.** Dedicated Pixi scene JSON, procedural laser field and
  per-target palettes behind one shared control set (`MiningCanvas.tsx:178-195`).
- **Location scan and anomaly flight.** Recent precedent for full-bleed
  layered scenes: WebGL/TakeOn body rendering with coherent SVG/DOM overlays
  (`LocationScan.tsx:163-188`, `AnomalyFlight.tsx`).
- **Rocket continuity.** One rocket drawing is reused from the pad through
  launch, flight and return (`LaunchPadView`, `LaunchSequenceCanvas`,
  `TransitScene2D`, `livery`).

### Worst

- **Solar-system map bodies.** Every world on the highest-traffic screen is a
  seeded SVG circle (`TakeonBodyPlaceholder`, `MissionBoard.tsx:299-303`). It is
  a permanent renderer, not a loading fallback, while `LocationScan` already
  uses `MapPlanet3D` WebGL for the same bodies. This is the largest gap between
  the scene-first rule and the live game.
- **Three base render stacks.** Live Hub (`BaseWorldCanvas` + `drawBaseScene`),
  pre-game/auth backdrop (`WorldBackdrop` = `BaseWorldCanvas` +
  `EarthBaseModules` DOM sprites, used by `web/app/page.tsx:20` and
  `AuthGateSheet.tsx:186`), and boxed-screen backdrop (`HubWorldBackground` =
  `TerrainScene` PNG bands, `GameLayoutClient.tsx:331-338`). The same Earth base
  is drawn three different ways.
- **Landing scene.** Hand-drawn SVG planet, stars, lander and flame, a masked
  read-only TakeOn iso field, and an env-gated Canvas2D solar renderer in one
  view (`LandingScene.tsx:120-176`). It reads as several art systems stacked.
- **Debrief, Mission Log and Surface Silo.** Debrief is a DOM results board
  with a small Canvas2D globe inset (`DebriefScreen.tsx:134-141, 236-241`);
  Mission Log is a DOM list with canvas thumbnails; Surface Silo is a DOM table
  (`SurfaceSiloPanel.tsx:31-55`) even though the silo is an object on the Base.
- **Stale scene contracts and registries.** `shared/authoring/scenes/*.toml`
  declares runtime surfaces that no longer match the code: `transit.toml` says
  `surface = "dom"` while transit renders Canvas2D; `fab.toml` says `dom` while
  the route renders the `LaunchPadView` canvas plus DOM review; `targets.toml`
  says `canvas` with a target picker while `targets` now renders the launch
  review. `web/lib/data/scenes.ts` still describes Subsurface and a
  `target-picker.scene.json` canvas map, and still says transit is 3D. Five of
  the six `web/public/game/scenes/*.scene.json` files are not loaded by any
  production route (only `mining.scene.json` is loaded, by `MiningCanvas`).
  `qa/scenes.json` registers 76 entries (4 aliases) for 13 live routes and 5
  sample missions.
- **Docs that describe a different screen set.** `docs/agents/product.md`
  mixes parked surfaces (Exchange, refinery, Data hub, Community research,
  instrument consoles) with present-tense rules. Its rule that “every gameplay
  screen is a real illustrated or rendered scene” does not match the DOM
  map/silo/debrief, and “Ore is stored, never sold” does not match the live
  `Sell` option on Cargo home (`HomecomingScreen.tsx:29-33`;
  `HomeDeliverySystem.ts`).

## 8. Other copy and rule conflicts found

- **Store vs sell.** `product.md:107` says ore is stored, never sold, and free
  mining only stores; `HomecomingScreen.tsx:29-33` offers `Sell` with an “Open
  market” hint; `DebriefScreen.tsx:391` says “Free mining only stores ore” next
  to a `Sold · N units` row (`DebriefScreen.tsx:417`); `SurfaceSiloPanel` says
  overflow is “left behind when you next fly”, which contradicts the decision
  that a full silo never blocks storing
  (`notes/decisions/A full silo never blocks storing a haul (2026-11-16).md`).
- **“Chart” terminology.** The same step is “Scan / Charted” on the panel,
  “Chart … with the scanning satellite” in gate text, “scanning satellite
  launch” for the mission, “Location scan” on the scene, and “survey” for both
  that scan and the separate probe plan (`MissionBoard.tsx:1091-1115`,
  `mission-order.ts`, `mission-planner.ts`).
- **“Outpost” means three things.** The habitat record in `player.outposts`,
  client-built structures (`clientStructures` on the board), and the
  `Lander → Parts & outpost` programme step.
- **Tutorial copy no longer matches the live route.** `FlightPlan` and the
  Extraction/Transport coach steps are not mounted on `/game`; the live guide
  is the Next step card. `docs/tutorial-spec.md:9` still says “Place Launchpad
  → Extraction → Transport → Build Storage Silo → Free Ops” (the stage table
  starts at line 13), while new saves already start with the launchpad, hangar,
  control station (Agency Hub) and Surface Silo
  (`web/lib/data/starter-base.ts:7`) and unlock via charting the Moon.
- **Client contract lock text is Moon-specific** even though outposts and
  settlements are keyed by body and zone (`MissionBoard.tsx:1256`,
  `MiningSettlementSystem.ts`).

## 9. Recommended order of fixes (design/development gaps only)

1. **Make the solar-system map a real rendered scene.** Use `MapPlanet3D` or
   TakeOn bodies for the map nodes and selected-world globe, attach the
   location actions to the selected world, and reuse the `LocationScan`
   renderer that already works. This closes the largest scene-rule gap on the
   highest-traffic screen.
2. **Resolve the paused mechanics the UI still offers.** Either hide planner
   survey work, probe follow-ups and event chain steps while their screens are
   parked, or restore a minimal probe/radio surface; remove every “Data hub”
   instruction from live copy. Keep the paused label only where a save already
   owns paused progress.
3. **Unify the outpost path and copy.** One entry name (`Open site
   construction`), one action for rover dispatch from the site panel, plain
   wording for the material conversion and “persisted”, and a construction
   panel for every supported body instead of only the Moon.
4. **Fix orbiter insertion.** Either add a real align control or rename the
   wording (“Insertion ready · open the window”), show the 8 s window as a
   timer, and explain the two taps before arrival.
5. **Settle the ore rules in code and copy.** Choose store-only or allow
   selling, then align `HomecomingScreen`, `DebriefScreen`, `SurfaceSiloPanel`,
   `HomeDeliverySystem` and `product.md`.
6. **One delivery rule.** Pick manual rover or automatic unload, or explain
   before launch which one applies; label construction-part deliveries.
7. **Bring scene contracts and registries back to truth.** Update or retire
   `shared/authoring/scenes/*.toml` surface declarations, `web/lib/data/scenes.ts`,
   unused scene JSON references and the stale screen lists in docs.
8. **Consider scene treatment for debrief and silo later.** They are results or
   reference surfaces today; if the “every gameplay screen is a scene” rule
   stays strict, attach them to the Base or destination instead of standalone
   DOM boards.

## 10. Limits

- This is a read-only source audit plus one live outpost completion and reload
  on `/game`; no other mission was replayed for this report. The Moon mining
  run and settlement cycle results quoted here come from the earlier checks in
  this session, not from new plays today.
- The audit did not inspect pixels of every scene at every viewport; rendering
  classifications come from the components, scene registries and the played
  outpost flow.
- The QA browser session keeps showing a `NOT SYNCED` chip in screenshots even
  though PocketBase received the outpost record and the reload restored it.
  That chip is a pre-existing session issue, not part of the outpost path.
- Event dates and the daily contract count change over time; the counts in
  section 3 are for 17 December 2026.
