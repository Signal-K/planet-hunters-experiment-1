---
type: decision
title: Rover outposts become mining settlements
project: Landnam
status: decided
created: 2026-12-17
---

# Rover outposts become mining settlements (2026-12-17)

## Decision

- A loaded rover can be stationed at an outpost the player has built. The outpost is
  recorded per site (`player.outposts['solar:<body>:<zone>']`) when the habitat is confirmed.
  Old saves that only hold `firstOutpostPlacedAt` get the Moon outpost at their saved Moon
  zone backfilled on load.
- Stationing the rover establishes a **mining settlement** at that site
  (`player.miningSettlements[siteId]`). The rover leaves the launch pad; one settlement per
  site. Rover assembly and the "Return to <body> · dispatch rover" route now work for any
  built outpost, not just the Moon.
- A settlement runs one production cycle per hour, paid through the progress ledger with
  `settlement:<site>:<cycle>` grants so reloads and two devices cannot pay a cycle twice.
  It catches up at most 24 cycles after an absence; older missed cycles are dropped.
- **Early game conversion:** each cycle mines raw ore (2 aluminium, 2 silicon, 2 nickel) and
  automatically converts it 2:1 into building supplies (1 aluminium, 1 silicon, 1 nickel)
  that go into the Surface Silo. Refineries are added later; off-world refineries are not
  built yet and will take the raw output instead of the automatic conversion.
- Legacy one-shot `roverDispatchJobs` from earlier saves still settle once into the Surface
  Silo; no new jobs are created.
- Mining flight returns take only mined ore (`landnam:` keys) off the field rover. Site
  construction stock left in the rover stays in the field and keeps its hold space, so a
  return with leftover outpost stock no longer fails or deletes that stock.
- A mine mission at a site that already has a habitat no longer offers ESTABLISH OUTPOST.

## Code

- `web/lib/systems/MiningSettlementSystem.ts` and `web/lib/systems/RoverDispatchSystem.ts`.
- `web/components/game/MiningSettlementPanel.tsx`; Moon construction panel keeps site stock.
- `pocketbase/solar_fields.go` `extractSolarCargo` keeps non-ore cargo in the field rover.
