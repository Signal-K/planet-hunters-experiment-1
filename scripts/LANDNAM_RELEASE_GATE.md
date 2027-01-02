# Landnám release / pruning boundary (2027-01-02)

The guard patch is intentionally separate from the game. Test it using
`node scripts/test-deploy-guard.mjs` (job routing fixture) and
`python scripts/test-deploy-preflight.py` (actual shell from workflow YAML,
Python + PyYAML + jq). The tests do not contact production or run Actions.
No release is implied by a passing locally simulated gate.

## Deploy prevention and branch ownership

- Production reference is exactly `refs/heads/main` (normal push or manual).
- One staging worker is owned by exactly `refs/heads/cycle/12` by default;
  change repository variable LANDNAM_STAGING_BRANCH deliberately to rotate.
- A push must have a matching event ref and actual commit SHA, explicit
  non-deleted payload and nonzero after SHA. Shell preflight rejects case
  mismatches, including manual dispatch from Main. It runs before checkout,
  all building and secret-bearing steps, from workspace root.
- Keep the existing main and staging build steps and TakeOn pin/integration
  as-is; separate guard patch on each release line avoids importing older
  or future code. Activate both in a planned review/release, not by deleting
  old branches. Branches containing historical workflows are not retroactively
  protected by these guards. Other workflows/previews must also be checked:
  legacy HM deploy has its own manual dispatch, retired PB deploy remains
  manual-only. This patch does not enable, change or invoke either.

## Current sources and non-destructive consolidation

Production main: 521b31ba775586a176caa7553fb7315511f63bce.
Staging cycle/12: 9f325775f76dabd01fcb68b9779c5bcd11fbe4a2.
Canonical guest source: c25b75d23286dac56574409cc32adb33eba6d43c,
which builds the exact approved static guest artifact and contains all six
unchanged missions, but no authenticated client.
Do not merge the guest projection (which deliberately removed runtime
references) into either deployed branch. Begin the authenticated candidate
from the cycle/12 full application, preserve explicit TakeOn revision,
shared backend origin and platform integration, import the reviewed arcade
source/authoring assets behind a separate route and opt-in flag, then migrate
only after proof. No destructive schema migration or rewrite of game content.

Actual old account contracts are in:
- web/lib/game-state-storage.ts: guest `landnam-game-state-v1` vs scoped
  account `landnam-game-state-v1:user:<id>`
- web/lib/contexts/useAuthSync.ts and web/lib/clerk-auth.ts: shared auth,
  downstream token exchange, warmup/identity guard, account switch.
- web/lib/game-state-sync.ts / game-state.ts / save-migrations.ts:
  protect nonempty records from sign-in defaults, normalize/merge, retain
  legacy history and migration receipts.
- web/lib/sync/casSave.ts: POST /api/game-state/compare-and-save with full
  expected remote state; retry conflicts, preserve pending outbox on failure.
- web/lib/legacy-progress.ts: legacy science import from shared account.
- pocketbase/game_state_cas.go and tests document the historical server
  contract, but runtime now belongs to shared tickets-please backend.
  Do not deploy retired spoke PocketBase.

Actual guest artifact uses local `landnam.arcade.mining-campaign.v2` and
placement/rocket/fuel keys. Client-generated UUIDs, balances, timestamps
and receipts are untrusted for accounts, even if locally valid. Importing
them directly would mint currency and overwrite established saves. Keep
guest progress separately as practice, unless a dedicated server-validated
migration is designed and approved. Do not silently convert legacy francs,
science, equipment, completed missions, refund receipts, or native fields.

## Required integration proof before default branch change

1. Disposable shared backend matching deployed migration schema; two
   synthetic accounts, one populated with legacy state/history, one empty.
   Snapshot both before tests. Verify normal sign-in/reload preserves all
   fields (including unknown legacy/native), no placeholder overwrite,
   proper owner isolation and sign-out/switch. Test denied/failed auth.
2. Actual arcade UI in full app behind opt-in route, browser phone and
   landscape: start/continue a mission, fuel payment, deliberately fail,
   free retry, success, no double payout, return to existing account routes.
   Server must validate attempt ownership, exact mission/config, cargo and
   prerequisites; receipt and currency transaction once; duplicate replay,
   forged local receipts, stale/other-account attempts rejected.
3. Real CAS/offline outbox test: disconnect, reconnect, two devices, repeated
   settlement + reload; only one server grant, no loss of old records,
   no cross-account write. Explicit legacy migration fixture and rollback
   retain opaque fields and historical mission/science progression.
4. Build actual release and compare authored level/runtime parity against
   canonical guest manifest; verify existing authenticated player/account
   journeys and guest fallback. Full production migration/real provider
   auth remains a separate gate. Never write test data to live backend.
5. Only then create an authenticated release PR; preserve stable current
   production and staging SHA and old worker rollback path. Once both
   release refs use verified deploy guards, check every relevant workflow,
   external preview, open PR base/head, active consumers and exact tips.
   A branch is deletable only if no unique commits/intent are lost and
   no running preview or deployment depends on it. Archive before removal.

No merge or branch deletion is authorized by this document.
