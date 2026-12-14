# Scene registry

`shared/authoring/qa/scenes.json` is the source. `npm run sync:shared` writes
`qa/scenes.json`, the DEV panel groups and the preview map; do not edit the
copy. The registry lets one screen be debugged without a playthrough. A row is a debugging fixture, not the
acceptance path; play the real `/game` route to accept a change. Every row must name a preset
whose screen is in `GAME_SCREENS`. A row with a retired screen shows the Base
instead and fails `--check`, so do not register one. `scene-registry-parity`
tests this rule.

```sh
node scripts/scene.mjs list
node scripts/scene.mjs mining
node scripts/scene.mjs mining --check
```

Open `http://localhost:4320/game/hub?follow=1` once in the VS Code/Cursor
Simple Browser. `--check` routes that tab to `/game/stage?preset=<web fixture>`
and verifies that the requested screen rendered, not only that the stage wrapper
mounted. Use `scripts/dev-check.mjs` for a small, declared interaction sequence.

Add a registry row whenever adding a scene or mission fixture. Keep the web
preset aligned with the row.
