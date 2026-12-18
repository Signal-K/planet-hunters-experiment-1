# Every mission builds a paid rocket (18 Dec 2026)

Liam asked that sending a satellite/probe, a lander, a rover or an outpost
parts shipment all use the same flow: the player actively builds the rocket and
it costs Francs.

- `web/lib/rockets.ts` now charges the fixed starter build price
  (`ROCKET_PRICES.explorerAfterTraining`, ₣4.0M) for any model listed at zero
  cost, including the fresh-account Explorer. Existing price modifiers still
  apply: progress surcharge after 10 missions, hardware premium for
  rover/lander payloads (reduced by refining and ore-storage levels), and the
  hangar discount.
- `web/lib/contexts/useGameLoop.ts` no longer free auto-assigns the agency
  rocket or auto-stages a vehicle on setup. `rocket-buy` is the entry screen
  whenever the selected mission/target has no compatible paid vehicle staged;
  `fab` opens only after `applyPurchaseRocket` or an explicit staged move.
  `prepareAgencyRocket` is removed from the game context.
- `applyPurchaseRocket` and `rocketPurchaseRefusal` accept the resolved runtime
  mission (catalog, saved plan, daily client offer or scan-target variant) so
  payload type, price and staged payload are correct for custom and daily jobs.
- The launch screen labels the empty state `Build your rocket` / `Not built
  yet` / `Build a rocket first`, shows the price on each build button and says
  that building charges Francs and moves the rocket to the pad. The Workshop
  assemble button says `Build & roll out · ₣X` or `Roll out existing rocket`.
- Money check: start ₣9M + two onboarding debrief floors ₣27.3M = ₣36.3M. The
  clean first-outpost route costs 7 Explorer builds (₣28M) + lander module
  (₣5.5M) = ₣33.5M, leaving ₣2.8M. Optional purchases before the first
  outpost can strand the player; client contracts open after the habitat and
  pay ₣25.68M–₣28.32M each. Full map:
  `docs/audits/progression-map-2026-12-18.md`.
- Staged rocket ownership is scoped to `(missionId, targetId)` via
  `activeStagedRocket`; switching jobs clears a stale selection so a rocket
  built for another target cannot show `READY TO LAUNCH` or launch with the
  wrong payload.
- Tests: `web/lib/rockets.test.ts` (fresh Explorer price),
  `web/lib/systems/EconomySystem.test.ts` (runtime satellite/rover price and
  payload, refusal), `web/lib/launchpad/active-vehicle.test.ts` (staged rocket
  ownership), plus the existing setup/rover journey tests.

See `notes/decisions/Early game focuses on launch and land until the first outpost (2026-12-17).md` and `web/components/game/MISSION_SETUP_FLOW.md`.
