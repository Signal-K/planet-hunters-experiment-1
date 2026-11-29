# Saved feature checks belong inside the implementation slice

Liam, 29 Nov 2026, following repeated unfinished persistence checks on SSL-895.

Prepare and reuse the existing local stack and one seeded account at the start of a feature that changes saved player state. Keep the processes in a live execution session and check shared auth, Landnam and web health. Use the existing dev-local and seed commands; no new tools or auth system.

Verify only the changed value through the normal signed-in UI: change, sync, reload without a preset, confirm. Do this in the feature slice, not as a separate recurring ticket or an entire game replay. Reuse the account without reseeding over the value being checked.

On infrastructure failure, inspect the actual endpoint/process once and make one targeted recovery attempt. Report the precise failure once and continue independent authorised work. Stop repeatedly handing back a vague persistence caveat; never claim an unobserved check passed.

The existing seed helper now defaults to local Landnam port 8096, matching dev-local, instead of the obsolete 8095 default.
