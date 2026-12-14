# Shared sources

`shared/tokens/tokens.json` is the source for the generated web palette block in `web/app/globals.css`.

Generated files are never hand-edited. Run `npm run sync:shared` from `web/`, and use `npm run sync:shared -- --check` to confirm they are current. That check is local only; it is not a CI job.

The SSL-520 dusk scene rules at the bottom of `web/app/globals.css` stay outside the generated block.

Web `public/fonts/*.woff2` is the only font source. A resave that changes only font timestamps is left untouched.

The native client is parked: `native/` is not in this repository. Its token aliases and art triage notes stay in git history.
