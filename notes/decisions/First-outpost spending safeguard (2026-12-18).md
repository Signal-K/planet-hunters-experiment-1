# First-outpost spending safeguard (18 Dec 2026)

Follow-up to the paid-rocket and progression work. A fresh account has ₣9.0M
and earns two onboarding debrief floors of ₣13.65M, for ₣36.3M total before
the first outpost. A clean first outpost costs ₣33.5M (seven Explorer builds at
₣4.0M plus the ₣5.5M lander module), a ₣2.8M margin. Optional spending before
the habitat is confirmed could use that margin and strand the account because
no client, free-flight or settlement income exists yet.

## Rule

`web/lib/progression/firstOutpostGuard.ts` compares the first-outpost shortfall
before and after a Francs purchase:

- It computes the cheapest reachable route to a supported outpost for the
  player's current rocket and fitted parts. Each route counts only unmet steps:
  scan, flyby, orbiter, lander rocket, 3 parts-delivery rockets and the lander
  module when needed. Paid staged rockets for that target already cover their
  matching step (up to the number still needed), so their cost is not charged
  again.
- Budget includes current Francs plus onboarding payout floors still due
  (`missionsDone` 0 or 1).
- A purchase is refused when it leaves a positive shortfall that is worse than
  before. Mandatory steps that pay for the next unmet route step (or fit the
  lander module) keep the shortfall the same and stay available. Optional
  spending is allowed only while the remaining route is still affordable.
- A refusal returns a message: “This choice would leave you ₣X short of
  finishing your first outpost. You still need ₣Y for the remaining outpost
  steps.”

## Where it applies

- **Rocket builds** (`applyPurchaseRocket`, `rocketPurchaseRefusal` and the
  `onPurchaseRocket` toast). A fresh account can still build the Moon or Mars
  scan rocket, but a Venus scan is refused because Venus cannot host the first
  outpost and the ₣4.0M detour breaks the ₣2.8M margin. The same guard refuses
  an extra explorer scan or a Prospector upgrade once it would leave the route
  short. After the Moon scan rocket is staged (₣5.0M left, route now ₣29.5M),
  switching to Mars scan and building is refused: it would leave the Moon route
  ₣1.2M short, and Mars gives no credit because its scan rocket is not paid yet.
- **Workshop fits and lander removal** (`applyConfirmShipCustomizerBuild`,
  `shipCustomizerBuildCheck`, `AgencyWorkshopScreen`). Fitting the lander module
  stays allowed because it replaces the ₣5.5M already reserved in the route.
  Expensive optional parts, and removing the lander when a refit would strand
  the account, are refused with the same message. The confirm button and the
  state action share `shipCustomizerBuildCheck` for price, lock and safeguard
  validation.
- The guard ends once `firstOutpostPlacedAt` is set or an outpost exists.
- Blueprint research that costs XP only is not affected.

Live check on `/game` (phone 390×844, fresh account): choosing Venus scan and
tapping `Explorer · Build · ₣4.0M` stayed on `/game/rocket-buy`, showed the
shortfall message, and kept Francs at ₣9.0M with no staged rocket. Choosing
Moon scan and building moved to `/game/fab`, deducted ₣4.0M (₣9.0M → ₣5.0M), and
staged the Moon Explorer. Going back to the map, choosing Mars scan and tapping
build stayed on `/game/rocket-buy`, showed “This choice would leave you ₣1.2M
short of finishing your first outpost. You still need ₣29.5M for the remaining
outpost steps.”, and kept Francs at ₣5.0M with only the Moon rocket staged.

Tests: `web/lib/progression/firstOutpostGuard.test.ts` covers the route count,
₣33.5M cost, ₣2.8M headroom, blocked Venus scan, blocked extra scan/Prospector,
allowed and blocked Workshop fits, blocked lander removal, the full clean
7-rocket + module route ending at ₣2.8M, credited staged rockets plus the
Moon-then-Mars refusal, Prospector/outer and fitted-range route prices,
refunds and free changes, and the guard switching off after the first outpost.
