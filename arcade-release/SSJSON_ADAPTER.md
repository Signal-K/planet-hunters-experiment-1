# KES-589 Landnám SSJSON authoring adapter

Shared source: TakeOn SSJSON 0.1, exact review revision
361e9d49604f6628f6ababa120c6cbd11c4e807b, parser SHA256
2f8ccdcfefa7c3edc36ec3b1e52f409ff0369740093e47ec00a9a998b7c67e23.
The one exact vendored source is integrity checked before compiling; its MIT
license is retained. No different parser, engine revision or network dependency.

All six `content/levels/*.ssjson` are authoritative editable wrappers now;
their `runtime` payload is exactly the previous TakeOn Level/Action document.
The unchanged `.json` files are **generated compatibility mirrors** for the
older pinned native editor/scanner, which recognizes only .json. Do not edit
the mirrors as an independent source. Older JSON-only checkout remains
supported. The accepted mining-starter published standard is deliberately not
mapped into current lunar-first-haul mechanics; no extra deposits, hazards,
route or reward are introduced.

```sh
# Node 24 tested; actual game domain compiler runs on the parsed wrapper.
node arcade-release/sync-ssjson-levels.mjs --check
# After editing SSJSON, validate all six domain payloads, then update mirrors.
node arcade-release/sync-ssjson-levels.mjs --write
node arcade-release/tests/ssjson-adapter.mjs
node arcade-release/tests/authoring.mjs
python arcade-release/build.py /path/to/frozen-vendor.zip /tmp/review
```

The current campaign-model.js and entire 176-file guest artifact are
byte-for-byte identical to the prior cleaned candidate f43e1abb.
No generated runtime or original JSON mirror was changed; native Go scanner
source verified ignores .ssjson and consumes unchanged mirrors. A native Go
scanner rebuild is a separate check when its exact pinned compiler is
available. This is authoring-only, not a production deployment.
