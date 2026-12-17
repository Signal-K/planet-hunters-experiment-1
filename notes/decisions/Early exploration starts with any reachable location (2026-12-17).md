# Early exploration starts with any reachable location

Liam, 17 December 2026. The early game starts by scanning a location the player
chooses, then goes from there with more challenging missions.

- The Base Next step no longer names the Moon as the only first target. Until
  the scanning satellite has flown, it says "Scan your first location" and opens
  the map with no location selected. The map shows a "Choose your first
  location" prompt.
- `web/lib/next-step.ts` follows any charted body the current agency rocket can
  reach (`agencyReachOrbit` in `web/lib/rockets.ts`), not only the four
  inner-system bodies. Moon stays first when several charted bodies are ready.
  Legacy charts outside the rocket's reach are ignored until a larger hull is
  researched.
- The location panel keeps unreachable bodies visible, explains the orbit gap
  and disables the scan launch there. Reachable bodies launch the scanning
  satellite, then follow flyby, orbiter, lander and outpost in order.
- Opening the Mission Board without a requested site picks the current Next
  step body (for example Mars after its first scan), not a Moon default.
- While the Data hub is retired, the free-flight planner offers mining and
  delivery only, planner survey saved plans are hidden, probe follow-ups stay
  limited to an already-active probe flight, and live copy carries no Data hub
  instructions.
- Outpost site entry uses "Open site construction" in every flow. Player copy
  no longer says "persisted".
