#!/usr/bin/env bash
# Build the pinned runtime and split it below Cloudflare's per-asset limit.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "$#" -gt 0 ]; then
  TAKEON_GO_REPO="$1" bash scripts/ensure-takeon-go-wasm.sh
else
  bash scripts/ensure-takeon-go-wasm.sh
fi
cd public/takeon-go
rm -f takeon.wasm.part-* parts.json
split -b 18m -d -a 2 takeon.wasm takeon.wasm.part-
node -e 'const fs = require("fs"); const files = fs.readdirSync(".").filter(f => /^takeon\.wasm\.part-\d+$/.test(f)).sort(); if (!files.length) process.exit(1); fs.writeFileSync("parts.json", JSON.stringify({ files }));'
cat takeon.wasm.part-* | cmp -s takeon.wasm - || { echo 'Takeon runtime parts did not match the build.' >&2; exit 1; }
rm takeon.wasm
