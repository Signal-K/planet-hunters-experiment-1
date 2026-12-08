#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${LANDNAM_CLOUDFLARE_BUILD:-0}" != 1 ]; then
  exec bash scripts/ensure-takeon-go-wasm.sh
fi
# OpenNext invokes npm run build internally. Keep the already-split package
# intact and prove that both the shim and all parts match the original build.
cd public/takeon-go
test "$(cat .revision)" = "$(tr -d '\r\n' < ../../takeon-revision.txt)"
test -s parts.json
node -e 'const fs=require("fs"); const parts=fs.readdirSync(".").filter(f=>/^takeon\.wasm\.part-\d+$/.test(f)).sort(); const manifest=JSON.parse(fs.readFileSync("parts.json", "utf8")); if (!parts.length || JSON.stringify(parts)!==JSON.stringify(manifest.files)) process.exit(1)'
test "$(sha256sum wasm_exec.js | cut -d' ' -f1)" = "$(awk '$2 == "wasm_exec.js" {print $1}' .sha256)"
test -s solar.wasm
test "$(sha256sum solar.wasm | cut -d' ' -f1)" = "$(awk '$2 == "solar.wasm" {print $1}' .sha256)"
test "$(cat takeon.wasm.part-* | sha256sum | cut -d' ' -f1)" = "$(awk '$2 == "takeon.wasm" {print $1}' .sha256)"
