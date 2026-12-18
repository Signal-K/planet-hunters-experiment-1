# Mission board clarity and honest next steps (18 Dec 2026)

Follow-up from the MissionBoard cleanup and progression review; Liam said the
complexity/confusion concern was mainly UI confusion and gameplay complexity.

- The location panel now puts the scan→flyby→orbiter→lander→parts card and its
  primary action first, above construction stock, mining settlement and
  structure lists. The five progress steps use five grid columns.
- Removed the duplicate `Plan another mission` button inside “Other missions
  here”; `Plan a free flight` is the single free-flight entry.
- Locked flyby/orbiter primary buttons are disabled and labelled `Flyby locked`
  / `Orbiter locked`; the summary line carries the reason. Venus copy now says
  orbit-only (no pressure-rated landing kit); unreachable-body copy suggests
  adding range parts.
- Outpost site entry always says `Open site construction` (including built
  habitats). Construction stock separates delivered parts
  (aluminium/silicon/nickel) from site stock (iron plate/glass/titanium) and
  spells out “N silica on site (2 silica per glass)”.
- `nextStep`: the outpost prompt names `Open site construction`; the Base
  advances from “Take your first client job” to next-body after one client
  mission finishes; the Surveyor research prompt waits until the launchpad can
  host the hull. The Workshop research offer is filtered to pad-hostable hulls
  so 40 XP cannot be spent on a hull that cannot fly.
- A staged rocket counts only for its own mission and target:
  `activeStagedRocket(player, missionId, targetId)` gates setup, launch,
  rollout and pad transfer, and switching jobs clears the previous selection.
  This closes the stale-rocket bypass where a Moon scan rocket could launch a
  Mars scan after switching targets. Delivered outpost fields fail closed if
  site stock is unavailable.
- Remaining known confusion: map tool tab totals are raw counts (tests assert
  them); the pre-outpost money corridor has no optional-spend cushion. See
  `docs/audits/progression-map-2026-12-18.md`.

Tests: `web/lib/next-step.test.ts`; `MissionBoard.navigation.test.tsx` and fresh
account/rover journeys pass unchanged.
