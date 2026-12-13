# Scene registry

`scenes.json` is the launch registry for authored web fixtures, so a scene can
be reached without a playthrough or a test matrix.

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
preset and `scripts/preview-target.mjs` route map aligned.
