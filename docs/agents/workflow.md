# Fast workflow

`AGENTS.md` wins on conflict. Landnam supports web only.

1. Inspect branch/status and the active Linear issue.
2. Locate the authored scene or mission and its web renderer.
3. Change web. Keep the fixture/deep link working independently.
4. Run only the relevant source check and play the changed screen on the real
   `/game` route in Simple Browser. `node scripts/scene.mjs <scene> --check` is
   a render smoke check; it routes and exercises the follower tab without a
   browser runner.
`make ensure` owns the local preview on port 4320. Do not start duplicate
servers or a separate test stack. With the parent `~/Navigation` checkout and
Docker it runs `make up`; without them (cloud sessions) it runs `make dev`,
which needs only Go and Node: `pocketbase/cmd/shared-dev` stands in for the
shared backend on :8090, Landnam PocketBase runs on :8096.

The acceptance path is the real `/game` route with one reusable local account,
played like a person. `/game/stage?preset=<fixture>` (what `scene.mjs` opens)
starts from the fixture every load and saves nothing, so it is a debugging tool
for one screen, not proof that the game works. "Local: create test account" on
`/game` needs no Clerk keys. CI runs typecheck and build only; no full suite,
browser test, or Chromium installation is part of the workflow.
