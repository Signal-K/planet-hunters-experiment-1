# Web payload archive

These files were moved out of `web/public` and `web/vendor` after the SSL-933
payload audit. They remain unchanged here for artwork recovery and historical
dependency inspection; they are not inputs to the current web build.

The art files had no references from tracked source in either `cycle/12` or
`main`, and no code referenced their former `/game/assets/sheets/` or selected
`/game/assets/backgrounds/` paths. The five Takeon archives are not declared
by the current `web/package.json` or `web/package-lock.json`; the versions
still declared there remain in `web/vendor/takeon/`.

| Archive | Files | Bytes |
| --- | ---: | ---: |
| `web-artwork-sheets/` | 12 | 4,018,646 |
| `takeon-vendor/` | 5 | 16,393,392 |
| **Total moved out of the web payload** | **17** | **20,412,038** |

The archive preserves the files without changing their contents. The build
comparison and route/recovery gaps are recorded on Linear SSL-933.
