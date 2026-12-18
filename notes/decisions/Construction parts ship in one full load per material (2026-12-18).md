# Construction parts ship in one full load per material (18 Dec 2026)

Found while playing a fresh account from sign-up. After silicon was delivered
at the Moon prime site, the construction-parts planner defaulted to the next
missing material with its required amount (nickel, 2). Changing the material
to aluminium kept the old amount, 2, so the saved plan carried 2 of the 4
aluminium the site needed. The flight went ahead, the site read 2/4
aluminium, and the extra 4.0M rocket left 6.8M against 8.0M needed for the
two remaining loads. Free mining is locked before the first outpost, so the
account could not finish its first outpost.

## Rule

- On the construction-parts planner, changing the material loads the full
  remaining requirement for that material (bounded by the Surface Silo). The
  quantity stepper cannot go above that requirement, and a hint states how
  many units the site still needs. Materials whose requirement is already met
  are not offered.
- `planQuote` refuses a delivery to the saved landing site unless the amount
  equals the site's remaining requirement for that material. The message names
  the missing amount and asks for one full shipment. This also blocks legacy
  part-load plans before launch.
- The first-outpost guard counts one rocket per missing material, so every
  construction shipment must finish its material to keep that count true.
- The Surface Silo first-outpost kit is unchanged (4 aluminium, 4 silicon,
  2 nickel), three rockets in total.

## Live check

Fresh account, phone 390×844: sign-up → scan → flyby → orbiter → lander →
three parts deliveries → open site construction. After silicon, choosing
aluminium shows 4 in the planner, the hint says the site needs 4, and the
quote blocks 2 with "This site needs 4 Aluminium for construction. Load all 4
in one shipment." The site reads 4/4 aluminium, 4/4 silicon and 2/2 nickel
after three deliveries; the first outpost and client contracts unlock. (The
first client job then needed the separate first-client launch grant; see
"First outpost funds the first client rocket".)

Tests: `web/lib/mission-planner.test.ts` covers short and extra site loads;
`web/components/game/MissionBoard.navigation.test.tsx` covers the planner
switching material from nickel to aluminium and loading 4.
