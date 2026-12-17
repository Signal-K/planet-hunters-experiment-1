# Early game focuses on launch and land until the first outpost

Liam, 17 December 2026. At the start, players have no construction options
and no client work. They must build an outpost first, which means they must
launch and land. The early game focuses on that path.

- Before the first outpost habitat is complete, the Mission Board hides client
  contracts at every stage, including brand-new saves. The All contracts tab
  shows the outpost lock line instead of client offers.
- Before the first outpost, the shared free-flight planner is closed. The
  location panel does not show "Plan a free flight" or "Plan another mission",
  the contracts empty state does not offer it, and Storylines lists only the
  launch-and-land chains (flyby, orbiter, lander) with no free-flight planning
  buttons or mining/delivery copy.
- A normal fitted lander shows one route to the surface: "Plan lander". The old
  rover-outpost planner shortcut is kept only for saves with a legacy rover
  landing receipt.
- Construction parts delivery after touchdown stays available because it is
  how the player finishes the first outpost. A standalone lander touchdown
  before the first outpost tops the Surface Silo up to the construction supply
  kit (4 aluminium, 4 silicon, 2 nickel) so a fresh account always has the
  materials for the first outpost. An existing save that already landed
  without the kit is topped up once on load and stores a grant flag, so
  spending the kit does not refill it. Saves with a built outpost get no kit.
  A parts delivery always saves the landing site's persistent solar field and
  does not depend on a preview flag. The Base Agency Hub client network also
  stays locked until the first outpost.
- The site construction panel and stock check work on any landed body, not
  only the Moon. Every standalone landing site uses the same starter outpost
  recipes and opens the same outpost construction field.
- After the first outpost is built, client contracts, the mining settlement
  panel, and the shared planner (mining and delivery) open as before.
