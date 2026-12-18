# First outpost funds the first client rocket (18 Dec 2026)

Found while playing a fresh account from sign-up through the first outpost
with no seeded save. The clean first-outpost route spends ₣33.5M of the
₣36.3M available (₣9.0M start plus the two onboarding payout floors) and
leaves ₣2.8M. Client contracts open after the habitat, but the cheapest
rocket is the Explorer at ₣4.0M, so every client contract was refused: the
account was ₣1.2M short of starting its first client job. Every mission
builds a paid rocket, and no other income is open before client work.

## Rule

- Confirming the first outpost pays a one-time **₣4.0M first-client launch
  grant** into Francs, enough for one Explorer build even if the pre-outpost
  spending guard allowed the player to use the whole ₣2.8M headroom.
- The grant is recorded as the sync-ledger grant
  `first-outpost-client-grant` (`withFirstOutpostClientGrant` in
  `web/lib/progression/playerOutpost.ts`). It pays once, survives reloads and
  merges across devices as one credit, and does not change any price.
- The shared `withFirstOutpostPlaced` helper records the outpost timestamp,
  its site and the grant in one step. `markFirstOutpostPlaced` uses it in both
  the signed-in and local-only paths. Existing saves whose first outpost is
  already built get the same one-time grant on load, so an account already
  stuck at ₣2.8M is not left behind.
- The habitat field status now tells the player the grant is in the account.
  Client contracts still need a paid rocket; the grant only closes the gap
  between the outpost route and the first Explorer build.

## Live check

Fresh account, no seeded save, phone 390×844 touch: sign-up → scan → flyby →
orbiter → lander → three parts deliveries → outpost habitat. The habitat
was confirmed before this fix, so the account had ₣2.8M and no staged rocket.
On the next load it received the ₣4.0M grant once (₣6.8M, ledger grant
recorded, no repeat after a second reload). The Moon location panel offered
the Helios Platinum starter contract. Selecting it from Moon set the target
to Moon, building the Explorer left ₣2.8M, and the launch sequence, flight,
mining run (6 platinum), cargo home and debrief completed cleanly. The cargo
sheet paid ₣26,016,000; the hub then showed ₣28,816,000, 8 missions done and
the next step "Choose the next body". A second Moon contract (Atlas Platinum
bulk, ₣26,676,240) was also played through on the same account to check the
mining and cargo-home layouts at phone landscape (926×428), tablet
(820×1180) and desktop (1440×900) with no clipped controls.

Tests: `web/lib/progression/playerOutpost.test.ts` covers the grant amount,
one-time payment, ledger entry, outpost-only legacy eligibility, no grant
before the outpost, and the shared `withFirstOutpostPlaced` helper (timestamp,
site record, grant and repeat calls). `web/lib/game-state-sync.test.ts` covers
the load backfill, reload idempotence and a stale-remote merge.
