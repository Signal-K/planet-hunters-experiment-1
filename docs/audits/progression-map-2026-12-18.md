# Progression map, blockers and UI clarity (2026-12-18)

This is the full option map for a player account after the 18 Dec paid-rocket
change. It covers every target, the per-location chain, what can be done in
parallel, where Francs run out, what can cut a route off, and the UI/gameplay
confusion fixed in this pass.

## 1. Rules that shape every route

- **Every flight builds a rocket for Francs.** There is no free auto-staged
  rocket. `rocketPrice` charges `ROCKET_PRICES.explorerAfterTraining` (₣4.0M)
  for the starter Explorer on a fresh account, and `applyPurchaseRocket` is the
  only way a vehicle reaches the pad. This applies to scanning satellites,
  flybys, orbiters, landers and construction-parts deliveries alike.
- **Rockets are per mission.** A compatible vehicle already staged for the same
  mission and target can be moved onto the pad without paying twice; changing
  target re-aims a compatible paid rocket. Building another flight needs another
  build.
- **Price modifiers** (`web/lib/rockets.ts`): +2% per mission after 10 missions
  (capped +100%); rover/lander payloads start at 3× list price and drop by 0.4×
  per refining + ore-storage level; a hangar gives no discount at level 1 and
  10% / 20% at levels 2 / 3 (levels 2+ are not purchasable in live progression).
  The starter surface silo counts as ore-storage level 1, so a rover flight on a
  fresh account costs **₣10.4M** (4M × 2.6), not 4M. A lander mission is a
  `deep-space-survey` payload, so it pays the normal Explorer price; the filler
  cost is the fitted lander module.
- **Lander module:** ₣5.5M in the Workshop, unlocked at 2 missions. It stays
  fitted while kept fitted; removing it and fitting it again charges ₣5.5M
  again (`EconomySystem.ts` refit path), so it is not a one-time purchase.
- **Location order is one gate:** chart (scan satellite) → flyby → orbital
  insertion → standalone lander touchdown → construction parts → outpost
  habitat. A mission cannot skip an earlier step on the same body.
- **First outpost unlocks the economy:** before the first habitat is confirmed,
  client contracts, the shared free-flight planner and the mining settlement
  panel are hidden. After it, client work, free flights and settlements open on
  every charted body.
- **First-two-mission payout floor:** `calibrateOnboardingPayout` tops any
  completed mission payout up to **₣13.65M** while `missionsDone` is 0 or 1.
  The floor applies to the first two debriefs regardless of mission type, which
  is what funds the early launch-and-land chain.
- **Outpost recipes** (all supported bodies use the starter recipes): a site
  shipment kit is 4 aluminium → 4 iron plate, 4 silicon → 4 silica, 2 nickel →
  2 titanium. Foundation: 2 iron plate + 1 glass (2 silica) + 1 titanium.
  Solar array: 2 iron plate + 2 silica. Power then completes the habitat.

## 2. Every target (35)

Reach without range parts: **E** = Explorer orbit 5 (13 targets), **P** =
Prospector orbit 7 (14 more, 27 total), **R** = orbit 8–9 needs fitted range
parts (8 targets). Range parts add orbit reach on the fitted loadout; the
fullest auto-picked loadout at 8 missions gives +6, so Prospector reaches orbit
13 and all 35 targets are reachable without the Surveyor.

Lander and outpost are supported on **30** targets. Venus and the four gas
giants are **orbit-only**: scan, flyby and orbiter work; no lander or outpost
mission is generated.

| Body | Type | Orbit | Archetype | Reach | Lander / outpost |
| --- | --- | --- | --- | --- | --- |
| Mercury | planet | 1 | S | E | yes |
| Venus | planet | 2 | S | E | orbit-only |
| 433 Eros | asteroid | 2 | S | E | yes |
| 25143 Itokawa | asteroid | 2 | S | E | yes |
| 101955 Bennu | asteroid | 2 | C | E | yes |
| 4 Vesta | asteroid | 3 | S | E | yes |
| 162173 Ryugu | asteroid | 3 | C | E | yes |
| Moon | planet | 3 | S | E | yes |
| Mars | planet | 4 | S | E | yes |
| 16 Psyche | asteroid | 4 | M | E | yes |
| Phobos | planet | 4 | S | E | yes |
| Deimos | planet | 4 | S | E | yes |
| 1 Ceres | asteroid | 5 | C | E | yes |
| 21 Lutetia | asteroid | 6 | C | P | yes |
| Jupiter | planet | 6 | gas giant | P | orbit-only |
| Europa | planet | 6 | icy | P | yes |
| Io | planet | 6 | S | P | yes |
| Ganymede | planet | 6 | icy | P | yes |
| Callisto | planet | 6 | icy | P | yes |
| Saturn | planet | 7 | gas giant | P | orbit-only |
| Titan | planet | 7 | icy | P | yes |
| Enceladus | planet | 7 | icy | P | yes |
| Mimas | planet | 7 | icy | P | yes |
| Tethys | planet | 7 | icy | P | yes |
| Dione | planet | 7 | icy | P | yes |
| Rhea | planet | 7 | icy | P | yes |
| Iapetus | planet | 7 | C | P | yes |
| Uranus | planet | 8 | gas giant | R | orbit-only |
| Miranda | planet | 8 | icy | R | yes |
| Ariel | planet | 8 | icy | R | yes |
| Umbriel | planet | 8 | C | R | yes |
| Titania | planet | 8 | icy | R | yes |
| Oberon | planet | 8 | icy | R | yes |
| Neptune | planet | 9 | gas giant | R | orbit-only |
| Triton | planet | 9 | icy | R | yes |

Orbit distribution: O1 1, O2 4, O3 3, O4 4, O5 1, O6 6, O7 8, O8 6, O9 2.

## 3. Options for one location

Every target offers the same branching point: scan it now, defer it, or stop
after any orbit step. The only finish line is outpost construction on one of
the 30 supported bodies.

| Step | How it starts | Cost / requirement | What it unlocks |
| --- | --- | --- | --- |
| 1. Scan | `Launch scanning satellite` (runtime variant targets the chosen body); complete 3 orbital readings | Explorer rocket ₣4.0M; first two debriefs include the ₣13.65M floor | Charted body: flyby, orbiter and lander rows appear |
| 2. Flyby | `Fly by <body>`; paid rocket | ₣4.0M | Orbital insertion on that body; first flyby also unlocks exploration (`explorationUnlocked`) |
| 3. Orbiter | `Insert orbiter`; paid rocket | ₣4.0M; requires the flyby first | Lander mission on that body (plus 2-mission lander unlock) |
| 4. Lander | `Plan lander`; needs lander module fitted in Workshop | ₣5.5M module + ₣4.0M rocket; not on Venus/gas giants | Touchdown record at the prime site; tops the Surface Silo up to the first-outpost parts kit (4 Al, 4 Si, 2 Ni) once |
| 5. Parts | `Plan construction-parts delivery` for aluminium, silicon and nickel (one plan per mineral, 3 flights) | 3 × ₣4.0M rockets; cargo is taken from the Surface Silo | Site stock: 4 iron plate, 4 silica, 2 titanium; `Open site construction` becomes available |
| 6. Habitat | `Open site construction`: Fuse glass → Place habitat foundation → Choose Habitat → Place solar array (powers completion) | Foundation 2 plate + 1 glass + 1 titanium; array 2 plate + 2 silica | `firstOutpostPlacedAt` set; clients, free flight and settlement open |

Branch details:

- **Skip landing, keep orbiting:** scan + flyby + orbiter on any body costs
  ₣12.0M in rockets and needs no lander. Useful for charting all 35 bodies but
  never opens clients by itself.
- **Orbit-only bodies (Venus, Jupiter, Saturn, Uranus, Neptune):** the chain
  stops at orbiter. The location panel explains orbit-only and offers the next
  supported landing site instead of a dead-end lander button.
- **Lander first, parts later:** touchdown records the site and grants the
  one-time supply kit; the outpost is not built until the 3 shipments arrive
  and the habitat is powered.
- **Lander on any of the 30 supported bodies:** each supported orbit ≤5 body
  is a valid first outpost with the Explorer. The Moon is the opening/default target and sits inside
  Explorer reach (orbit 3); Mercury (orbit 1) and Eros/Itokawa/Bennu (orbit 2)
  are nearer, and every orbit ≤5 body costs the same Explorer rockets for the
  first outpost. Outer bodies need range parts first (₣1.3M–₣26M
  engine/fuel/booster parts and mission count unlocks).
- **Extra outposts:** after the first habitat, the client economy is open. Each
  additional outpost on another body needs that body's scan + flyby + orbiter +
  lander (if not already done) and three fresh parts deliveries. Typical
  marginal cost for an already-charted, already-orbited body: 1 lander rocket
  ₣4.0M + 3 delivery rockets ₣12.0M = ₣16.0M (plus ₣5.5M if no lander module
  is fitted, or if it was removed and must be refitted). Outposts are optional
  after the first.

## 4. Parallel progression options

### A. Grind one location (for example, Moon)

1. Scan Moon (₣4M) → flyby (₣4M) → orbiter (₣4M) → fit lander module (₣5.5M)
   and land (₣4M) → 3 parts deliveries (₣12M) → build habitat at Moon.
2. First outpost opens the board: 8 clients, 27 offers, payouts
   ₣25.68M–₣28.32M each (see §5).
3. Stay on Moon: client contracts (any charted reachable target), free-flight
   mining/delivery plans to Moon, and a mining settlement. Station a loaded
   rover at the Moon outpost (one paid rover-payload rocket, ₣10.4M on a fresh
   account) to earn +1 aluminium, +1 silicon, +1 nickel per hourly cycle
   (2 raw → 1 supply; up to 24 cycles of catch-up). Repeat Moon missions and
   client work there for income; the 35-target map is not forced.

### B. Visit everywhere (all 35 targets)

- Chart all 35 with 35 scan flights (₣4M each = ₣140M at base Explorer price;
  the first two flights get the onboarding floor, later flights pay 0 until
  client work is open). Optimization: unlock the first outpost first, then
  client payouts fund the tour.
- Flyby + orbiter every body: 70 more flights (₣280M at base price). Flyby
  and orbiter cost nothing else; orbiter unlocks the lander row everywhere.
- Land and build outposts on the 30 supported bodies if desired: each needs
  4 rocket builds (lander + 3 deliveries = ₣16M) plus a ₣5.5M lander module
  (refit cost applies again if it was removed). 5 orbit-only bodies stop at
  orbiter.
- Range parts are the live route to the 8 outer targets (orbits 8–9). Surveyor
  is not usable in live progression (see blockers).

### C. Other mission branches (after the first outpost)

- **Client contracts (daily pool):** beyond mine/deliver and survey work, the
  pool includes 3 **CONSTRUCT** build jobs for eligible clients (fuel depot,
  battery station, fabrication pad). They stage and build a structure at the
  target for the normal client payout band (₣25.68M–₣28.32M at 7 missions),
  need a paid rocket, and are optional for outpost progression.
- **Authored transport contracts:** two-leg jobs mine a mineral on one body and
  deliver it to a second body, with a transport-fee split. They carry a
  `client`, so they follow the first-outpost client gate and then appear with
  the normal client work; each leg is its own paid flight.
- **Joint projects:** the mission schema supports co-funded `jointProject` jobs
  (`playerCost`, `clientCostShare`, `payoutBonus`, `infrastructureOrbitBonus`),
  with affordability, payout and orbit-reach hooks in place. No live catalog
  mission currently sets `jointProject`, so no live route uses this branch yet.
- **Events and special missions:** sky-event chains such as the Orionids
  shower run appear on the calendar and pay event/WSW rewards. They are
  optional side branches and do not gate any target or outpost; every event
  flight still builds a paid rocket.
- **Free flight, mining settlements and rovers:** open only after the first
  outpost. Mining/delivery planner flights, settlement cycles and rover
  dispatches are repeatable optional income/supply routes; probes/data hub
  follow-ups remain paused.

### D. Hybrid / stop points

- Scan multiple bodies before landing (costs ₣4M per extra scan; risky before
  the first outpost, harmless after client income opens).
- Complete flyby/orbiter for many bodies, then choose a supported body for the
  first outpost (Mercury orbit 1, Eros/Itokawa/Bennu orbit 2, or Moon/Vesta/
  Ryugu orbit 3; all cost the same 7 Explorer rockets at Explorer reach).
- Build one outpost, farm client contracts until comfortable, then expand to
  outer bodies with range parts and more outposts.
- Mining settlement after an outpost is an optional passive income/supply
  accelerator; no mission requires it.

## 5. Money pathway and exhaustion checkpoints

### Before the first outpost (the tight corridor)

Total resources available before any outpost income:
9.0M start + 2 × 13.65M onboarding floors = **₣36.3M**.

Mandatory first-outpost cost, one location (Moon or any orbit ≤5 body):
7 rockets (scan, flyby, orbiter, lander, 3 parts deliveries) × ₣4.0M =
**₣28.0M**, plus lander module **₣5.5M** = **₣33.5M**.
Margin: **₣2.8M**.

Step-by-step balance for a clean run (Explorer, no optional spend):

| Event | Balance |
| --- | --- |
| Fresh account | ₣9.0M |
| Build scan rocket | ₣5.0M |
| Scan debrief (+₣13.65M floor) | ₣18.65M |
| Build flyby rocket | ₣14.65M |
| Flyby debrief (+₣13.65M floor) | ₣28.30M |
| Build orbiter rocket | ₣24.30M |
| Orbiter debrief (0) | ₣24.30M |
| Build lander rocket + fit lander module (₣5.5M) | ₣14.80M |
| Lander debrief (0) | ₣14.80M |
| 3 parts-delivery rockets (3 × ₣4.0M) | ₣2.80M |
| Build habitat in field | ₣2.80M |

**What could strand a player before the first outpost (now guarded):**

- Buying the **Prospector** for any flight before the outpost: a Prospector
  build is ₣13.0M instead of ₣4.0M (+₣9.0M), which exceeds the ₣2.8M margin.
- Building an **extra rocket for another body** (extra scan/flyby/orbiter or
  parts delivery): +₣4.0M each, more than the margin. Extra exploration before
  the first outpost can exhaust the balance because no clients, free flight or
  settlement income exist yet.
- Buying **optional Workshop parts before the outpost** (range parts from
  ₣1.3M up to ₣26M; lasers/boosters/etc.) can leave less than the next
  mandatory ₣4.0M rocket. The lander module is the only required purchase.
- A **rover-payload flight** costs ₣10.4M on a fresh account (₣12.0M before the
  ore-storage discount); it is not needed before the outpost and would strand
  the early corridor if bought early.
- Pad service (₣1.0M after 10 launches at launchpad level 1) cannot hit before
  the first outpost because the clean route uses 7 launches.

The early corridor has **₣2.8M of slack**. Since 18 Dec 2026 a safeguard
blocks any rocket build or Workshop fit/removal that would make the
first-outpost shortfall worse while leaving one. It budgets current Francs
plus onboarding payout floors still due against the cheapest reachable
outpost route (scan, flyby, orbiter, lander rocket, 3 parts deliveries and the
lander module when needed). Paid staged rockets for a target count toward
their matching step, so they are not charged again. Mandatory steps (for
example the Moon/Mars scan rocket or the lander module) stay allowed; optional
spending is allowed only inside the margin. A fresh account that picks Venus
scan is refused before paying: “This choice would leave you ₣1.2M short of
finishing your first outpost. You still need ₣33.5M for the remaining outpost
steps.” After the Moon scan rocket is staged (₣5.0M left), switching to Mars
scan is refused with “This choice would leave you ₣1.2M short of finishing
your first outpost. You still need ₣29.5M for the remaining outpost steps.”
The same guard blocks extra scans, a Prospector upgrade and an optional
expensive fit, and stops lander removal when a refit would strand the account.
Legacy saves already short keep their mandatory steps available. See §6.

### After the first outpost

**First-client launch grant (18 Dec follow-up):** the clean outpost leaves
₣2.8M, below the ₣4.0M Explorer price, so a fresh account could not start its
first client job. Confirming the first outpost now credits a one-time ₣4.0M
grant (ledger grant `first-outpost-client-grant`) in `markFirstOutpostPlaced`
and on load for built-outpost saves. See
`notes/decisions/First outpost funds the first client rocket (2026-12-18).md`.

At 7 missions, client daily pool: 8 clients (tier 1–3), 27 offers (24 base
slots + 3 construction jobs), every offer **₣25.68M–₣28.32M**. One client
contract covers six or more Explorer builds; the pool total is ~₣737.6M. Client tiers
grow with `missionsDone`: tier 2 at 5 missions, tier 3 at 6, tier 4 at 9,
tier 5 at 12; each client gives 3 base daily slots plus 1 per affinity level
past the first (5 completed jobs per level, capped +5). Money exhaustion is no
longer a risk once one client mission is paid, unless the player repeatedly
buys expensive parts/Prospector hulls faster than they fly paying contracts.

## 6. Blockers and cut-off combinations

### Fixed in this pass

- **Optional pre-outpost purchases could silently strand a fresh account
  (fixed):** rocket builds and Workshop fits/removals now check the
  first-outpost budget before charging. `firstOutpostPurchaseRefusal` in
  `web/lib/progression/firstOutpostGuard.ts` computes the cheapest reachable
  outpost route, counts onboarding floors still due, and refuses a choice that
  leaves a worse shortfall. Existing paid staged rockets are credited toward
  their matching step, so a second route's scan rocket cannot slip through by
  looking like a mandatory step. The clean 7-rocket + module route still
  completes at ₣2.8M left; Venus scan at ₣9.0M, an extra Mars scan after flyby,
  a Mars scan after the Moon scan rocket is staged, a Prospector upgrade,
  expensive optional parts and a lander removal that needs a ₣5.5M refit are
  refused with a clear message. Verified live on `/game`: the Venus build click
  stayed on `/game/rocket-buy` with Francs unchanged; the Moon scan built for
  ₣4.0M (₣5.0M left, one staged rocket); switching to Mars scan and tapping
  build stayed on `/game/rocket-buy` with the ₣1.2M short message, Francs still
  at ₣5.0M and only the Moon rocket staged.
- **Glass soft-lock in delivered outpost fields (fixed):** the delivered kit
  has 4 silica. Fusing glass twice consumes all 4 silica and leaves the
  foundation with no way to make the 2-silica solar array; the habitat can
  never be powered and the field cannot be left to drill more (delivered field
  hides drill/cache controls). `glassFusionLocked` now reserves the solar
  array's silica in delivered-only fields; `Fuse glass` is disabled when the
  next fusion would dip below the reserve (after one glass, with 2 silica
  remaining, before solar power exists). The field copy states the recipe and
  reserve explicitly.
  - Existing saves that already over-fused glass before this fix still have no
    reverse-craft action (the engine has no glass→silica recipe); they need a
    new field or future recovery tooling. Normal new runs cannot enter this
    state.
- **Free rocket / inconsistent mission setup (fixed):** scan satellite,
  lander, rover/free-flight, construction parts and every other mission now
  share the same `rocket-buy` step: the launch screen shows no rocket on the
  pad until the player pays the displayed price. The Workshop roll-out button
  also shows `Build & roll out · ₣X` / `Roll out existing rocket`.
- **Surveyor research prompt dead-end (mitigated):** Surveyor requires
  Launchpad level 2, but live progression has no upgrade action (the Base pad
  sheet only shows an “Upgrade outlook” at ₣10M). The Workshop no longer offers
  Surveyor research when the pad cannot host it, and Next step does not prompt
  to spend 40 XP on it. This avoids wasting 40 XP on a hull that cannot fly.
- **Stale rocket reuse across jobs (fixed):** the setup screens and `onLaunch`
  trusted the global `selectedStagedRocketId`. After building a Moon scan
  rocket, switching to Mars still showed `READY TO LAUNCH` with the Moon rocket
  on the pad and let it launch a Mars mission with the wrong payload. Setup,
  launch, rollout and pad transfer now use `activeStagedRocket(player,
  missionId, targetId)` and job switches clear a previous job's selection, so a
  rocket only counts for the exact mission and target it was built for.
- **Stale post-outpost Next step (fixed):** the Base kept saying “Take your
  first client job” forever. It now advances to “Choose the next body” after
  the first client mission is completed, and the post-landing copy names
  `Open site construction`.

### Open product gaps (documented, not blockers to any target)

- **Surveyor hull cannot fly in live progression:** `missionsRequired: 6` is
  reached, but `rocketPadLevel(surveyor) = 2` and launchpad levels 2/3 are not
  purchasable from the live base (outlook only). Research at 40 XP is hidden
  by this pass instead of offered into a dead end. No target needs it:
  Prospector + range parts reaches orbit 9 and cargo demands fit Prospector;
  the hull's cargo 18 / drill tier 3 remain unavailable.
- **Venus and gas giants are orbit-only by design:** no lander/outpost
  missions exist. The UI explains this and offers the next supported landing
  site instead.
- **Data hub / survey probes are paused/retired:** planner survey work and
  probe follow-ups stay hidden; an already-active probe flight keeps its
  follow-up resolvable. No outpost or outpost/client progression depends on
  them. Free-flight mining/delivery requires the first outpost.
- **Over-fused legacy fields:** see §6 glass fix above; no in-game undo.

## 7. UI and gameplay-confusion findings addressed

Shipped with this map (all on `/game`, phone/tablet/desktop):

- **MissionBoard split for clarity and reviewability:** `LocationPanel`,
  `LocationPlanner`, shared bits, and planner subcomponents; duplicate
  `.locationPanel` CSS collapsed; behavior preserved (verified computed styles
  identical before/after at 390×844, 820×1180, 1024×768, 844×390, 768×1024,
  700×600).
- **Location panel leads with the next action:** scan→flyby→orbiter→lander→
  parts card is now first, above construction stock, mining settlement and
  structures. On the built-outpost phone account `View client missions` is at
  y≈563–609 inside an 844px viewport (it previously sat below the fold behind
  long stock/settlement cards). The progress grid now lays out all 5 steps in
  5 columns instead of 4.
- **One free-flight entry:** removed the duplicate `Plan another mission`
  inside “Other missions here”; only `Plan a free flight` remains.
- **Honest locked buttons and copy:** locked flyby/orbiter CTAs are disabled
  and labelled `Flyby locked` / `Orbiter locked` (the summary line carries the
  lock reason); Venus copy says orbit-only with no pressure-rated landing kit;
  unreachable-body copy tells the player to add range parts instead of only
  suggesting research.
- **Consistent outpost wording and stock:** every construction entry says
  `Open site construction`; stock labels distinguish delivered parts
  (aluminium/silicon/nickel) from site stock (iron plate/glass/titanium) and
  spell out `N silica on site (2 silica per glass)`; delivered shipments say
  `complete` instead of `0 more needed`.
- **Paid rocket flow clarity:** `Build your rocket`, `Not built yet`,
  `Build a rocket first`, `Building charges Francs and moves the rocket to the
  pad`, and   `Build & roll out · ₣X` replace implicit free staging. Verified live on a
  fresh account: scan satellite launch → build screen shows Explorer
  `Build · ₣4.0M`; building moves balance ₣9.0M → ₣5.0M and stages the rocket
  with payload `satellite`. Switching from that Moon rocket to a Mars scan now
  shows `BUILD A ROCKET TO LAUNCH`, `Not built yet`, and a disabled
  `Build a rocket first` launch button.
- **Next step copy:** post-landing detail names `Open site construction`;
  post-outpost client step advances; Surveyor prompt waits for pad level 2.
- **Still confusing / left as-is:** the map tool tabs keep raw totals
  (`All contracts 0`, `Storylines 100`, `Special events 7`); `contract` tab
  counts are scoped to current board cards, and tests assert the counts. The
  early-game money corridor has only the ₣2.8M cushion (§5); the safeguard now
  refuses optional spending that would break it, so there is no silent
  stranding, but there is still no refund or loan recovery and legacy saves
  already short keep only their mandatory steps.
