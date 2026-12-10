# Mission setup flow

The player chooses work on the Solar System Map, reviews it in Flight Operations, then launches into flight. Flight Operations is its own operations scene, with a distinct background and vehicle render. It does not reuse the Base camera or the old Launchpad page.

## Runtime flow

All setup states use the canonical `/game/missions` URL. The internal `GameState.screen` value selects the current step:

1. `missions`
   - Input: catalog missions, clients, player progression, scene scope, crew, funds.
   - Action: `game.onPickMission(missionId)`.
   - Normal result: `targets`.
   - Fixed-target mission result: `rocket-buy`, or `fab` when a prepared vehicle is already assigned to that exact mission and target.
2. `targets`
   - Input: selected mission plus `feasibleTargetsFor(...)`.
   - Action: `game.onPickTarget(targetId)`.
   - Result: `rocket-buy`, or `fab` when a prepared vehicle is already assigned to that exact mission and target.
3. `rocket-buy`
   - Input: selected mission and target, compatible unlocked `ROCKET_MODELS`, and Franc balance.
   - Company rocket action: `game.onPurchaseRocket(rocketId)` charges the shipment once and creates a distinct physical vehicle in the Hangar.
   - A compatible vehicle assigned to another prepared mission is presented as an explicit move: `game.onMoveStagedRocket(vehicleId)` changes its assignment without another charge and releases its former preparation. `onPurchaseRocket` remains available to build another same-class vehicle without changing the former mission.
4. `fab`
   - Input: mission, target, configured rocket, parts, skills, crew readiness, and pending vehicle location.
   - Gate: `validateBuild(...)` plus `crewRequirementStatus(...)` when crew is required.
   - Action: a prepared Hangar vehicle is transferred to the physical pad, then reviewed in `MissionLaunchControl`. The launch sequence calls `game.onLaunch()` only after ignition completes.
   - Result: `transit` with an active mission run.

## State ownership

- Flow mutation lives in `lib/contexts/useGameLoop.ts`.
- Rocket purchase/fabrication mutation lives in `lib/systems/EconomySystem.ts`.
- Mission, target, rocket, and the `player.stagedRockets` prepared-vehicle ledger live in `GameState` and persist through the existing game-state sync path. The old single pending fields mirror the currently inspected vehicle for legacy surfaces only.
- Tutorial coach selection and rendering live above this boundary in `GameScreenRouter.tsx` and `GameApp.tsx`.
- URL canonicalization lives in `lib/game-route.ts`; the internal setup steps share the mission flow route.
- `LaunchSequenceCanvas` owns the independent launch sky and the mission rocket. It calls `game.onLaunch()` only after ignition completes.

## Visual and interaction contract

- The Solar System Map remains the default new-player destination and the way to choose the mission's destination.
- The Mission Launch Control view is separate from the map and Base. It shows the assigned rocket, mission, destination, payload or cargo, any blocking requirement, a map return action, and the launch action.
- The launch scene uses the same assigned rocket in an independent starfield. Ignition is held until the ascent completes, then the existing flight route begins.
- Keep mission validation, purchase, transfer, and launch mutations in the existing game loop. Presentation components only show the state and dispatch actions.
- The retired `launchpad` screen id only exists for legacy links and saves; old state resolves to the mission map.

## Shared operation path

`MissionOperationRoutes` owns the flight and result screens for catalog, client,
custom-plan, tutorial, shower, and payload missions. Each mission keeps its own
objective and only uses relevant steps: cargo jobs use delivery/unload, orbital
payloads use deployment or scan work, flybys use their orbit objective, and
surface jobs use mining before return/debrief.

The three mining activity views (`MiningTrip`, the local `SolarMiningPreview`,
and `MiningScreen`) now call one parent completion transition. It records the
completed work, sends lander-equipped runs through the shared return landing,
and sends other runs through `onMiningDone`. Their interaction and objectives
remain scene-specific.

Planner destination checks construct a mission from the selected work before
testing target support and rocket fit. A delivery is therefore checked as a
cargo mission, not as the survey-probe payload used for a different plan. Once
selected, planner deliveries continue through the same launch-review and
flight routes as other missions.
