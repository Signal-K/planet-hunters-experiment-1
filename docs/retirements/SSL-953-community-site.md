# SSL-953 · Community Site retirement

## Decision

Remove the Community Site construction loop from the cycle build. It is not part of the first mission, scan, launch review, or debrief. Preserve historic contribution rows and saved unlock metadata for recovery; do not award new contributions or unlocks.

## Retired paths

- Debrief construction credit and scan/classification contribution writes.
- The `/api/community/site` read route and contribution validation hook.
- Community Site unlocks from the agency programme response and the launch mission gated on a completed site.
- The web site ledger view, fetch helper, and outbox label.

## Preserved history

The `community_contributions` collection and its migration remain in place as a read-only historical record. Existing `siteUnlocks` save data remains mergeable for older saves, but no longer opens gameplay. No player profile or mission log is rewritten.

## Verification plan

- Check that no web call creates `community_contributions` and no active runtime mission checks for a Community Site unlock.
- Check the first Moon satellite launch, orbit arrival, scan completion, and mission debrief in the live web scene.
- Check PocketBase health and `/api/community/agency` after removing the construction dependency.
- Keep Orionids and other special-event chains intact.
