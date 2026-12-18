# Reuse a staged rocket for another mission (18 Dec 2026)

Follow-up to the paid-rocket flow and first-outpost safeguard. With a paid
rocket already staged, picking another mission used to clear the selection and
open `rocket-buy` again. The old rocket stayed stranded while the new job
demanded a fresh purchase. On a fresh account the spending guard then refused
that second build, so the player could not start another mission until the
first rocket launched or was removed.

## Rule

- `web/lib/launchpad/stage-reuse.ts` finds the rocket a newly picked mission
  will fly. An exact `(missionId, targetId)` rocket wins. Otherwise the
  selected, launchpad, then Workshop rocket that passes `vehicleReadiness` for
  the new job is re-aimed to the new mission and target. Its hull, fit, stage
  and location stay the same; its payload and delivery target update, and rover
  jobs get the cargo drill. No Francs are charged for a re-aim.
- The old mission is not left with a ghost rocket: the same staged record moves
  to the new job. Incompatible rockets (for example a rocket without a fitted
  lander for a lander job) stay in place, and the new job still opens
  `rocket-buy`.
- A re-aim still obeys the other paid-rocket rules: a satellite rocket cannot
  switch into a rover job without paying the hardware premium, and a free
  re-aim that would break the first-outpost budget (for example moving a fresh
  account's Moon scan rocket to Venus) is refused. Picking a target after a
  targetless mission uses the same reuse helper.
- `/game/missions` always opens the Mission Board, including on a cold load or
  a direct URL while the saved screen is `fab`, `rocket-buy` or `targets`. The
  old hydration and route guards treated `/game/missions` as an internal setup
  step and trapped the player on the launch review.
- A mission pick works from `missions`, `launchpad`, `targets`, `rocket-buy`,
  `fab` and `hangar` (plus Orionids entries from any screen).
- The Base launchpad details show `New mission` beside `Continue preparation`
  while a rocket is staged, and the Base mission building entry always opens
  the Mission Board instead of redirecting to `fab`.

## Live check

Phone 390×844 on a fresh account (₣9.0M): built the Moon scan Explorer
(₣5.0M left, rocket staged on the launchpad), opened `/game/missions` directly
(now the board), picked Mars scan and tapped its scan launch. The game went
straight to `/game/fab` with `Launch scanning satellite to Mars` and the same
Explorer selected, ready to launch, with ₣5.0M and one staged rocket re-aimed to
Mars. The same result held from the Workshop with the rocket waiting in the
hangar. The Base launchpad drawer showed `Close`, `New mission` and `Continue
preparation`; `New mission` opened the board.

Tests: `web/lib/launchpad/stage-reuse.test.ts` covers pad and Workshop re-aim,
exact-job preference, selection priority, incompatible rockets, rover payload
separation, first-outpost re-aim refusal and payload/drill updates.
`web/lib/game-route.test.ts` covers mission picks from setup and Workshop
screens. Existing first-outpost guard and paid-rocket tests still pass.
