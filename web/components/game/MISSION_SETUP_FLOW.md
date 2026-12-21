# Mission setup flow

The player chooses work on the Solar System Map, reviews it in Flight Operations, then launches into flight. Flight Operations uses the Hub's Earth Base as its launch site: the same terrain, biome, time of day and facility layout, with the mission rocket on the pad.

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
   - Company rocket action: `game.onPurchaseRocket(rocketId)` charges the shipment once and creates a distinct physical vehicle in the Hangar. **Every mission type** — scanning satellite, flyby, orbiter, lander, rover and construction-parts delivery — starts here when no compatible vehicle is already staged for that mission and target; there is no free auto-assigned agency rocket. The starter Explorer is charged the fixed ₣4.0M build price on a fresh account.
   - Price and staged payload use the resolved runtime mission (static catalog, daily pool, saved plan or scan-target variant), so rover hardware premiums and custom payloads match the job.
   - A compatible vehicle assigned to another prepared mission is presented as an explicit move: `game.onMoveStagedRocket(vehicleId)` changes its assignment without another charge and releases its former preparation. `onPurchaseRocket` remains available to build another same-class vehicle without changing the former mission.
   - The screen shows `Build your rocket`, an `Empty pad` site label, the price on each build button (`Build · ₣X`) and the note that building charges Francs and moves the rocket to the pad. The primary action stays disabled as `Build a rocket first` until a vehicle is on the pad.
4. `fab`
   - Input: mission, target, configured rocket, parts, skills, crew readiness, and pending vehicle location.
   - Gate: `validateBuild(...)` plus `crewRequirementStatus(...)` when crew is required.
   - Action: a prepared Hangar vehicle is transferred to the physical pad, then reviewed in `MissionLaunchControl`. The launch sequence calls `game.onLaunch()` only after ignition completes.
   - Result: `transit` with an active mission run.

## State ownership

- Flow mutation lives in `lib/contexts/useGameLoop.ts`.
- Rocket purchase/fabrication mutation lives in `lib/systems/EconomySystem.ts`. The launchpad roll-out (`fab`) only runs after `applyPurchaseRocket`, a stored-vehicle move or the legacy hangar transfer; setup never stages a rocket by itself.
- Mission, target, rocket, and the `player.stagedRockets` prepared-vehicle ledger live in `GameState` and persist through the existing game-state sync path. The old single pending fields mirror the currently inspected vehicle for legacy surfaces only. A staged vehicle counts only for the exact mission and target it was built for (`activeStagedRocket`); switching to another job clears the previous selection, so an old rocket never shows as ready or launches a different payload.
- Tutorial coach selection and rendering live above this boundary in `GameScreenRouter.tsx` and `GameApp.tsx`.
- URL canonicalization lives in `lib/game-route.ts`; the internal setup steps share the mission flow route.
- `LaunchSequenceCanvas` overlays the ignition hold on the Hub launch site and lifts the mission rocket from its pad. It calls `game.onLaunch()` only after ignition completes.

## Visual and interaction contract

- The Solar System Map remains the default new-player destination and the way to choose the mission's destination.
- The Mission Launch Control view is separate from the map. It shows the assigned rocket on the Hub's Earth Base, plus the mission, destination, payload or cargo, any blocking requirement, a map return action, and the launch action.
- The launch scene uses the Hub's Earth Base as its backdrop and the same assigned rocket on its pad. Ignition is held until the ascent completes, then the existing flight route begins.
- Keep mission validation, purchase, transfer, and launch mutations in the existing game loop. Presentation components only show the state and dispatch actions.
- The retired `launchpad` screen id only exists for legacy links and saves; old state resolves to the mission map.
