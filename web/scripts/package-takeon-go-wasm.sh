#!/usr/bin/env bash
# Build the pinned runtime and split it below Cloudflare's per-asset limit.
set -euo pipefail
cd "$(dirname "$0")/.."
# Reduce the published runtime without altering the pinned Takeon checkout.
# Keep a complete Go tree so the normal build and source hash still work.
SOURCE="$(cd "$1" && pwd)"
TEMP_REPO="$(mktemp -d)"
trap 'rm -rf "$TEMP_REPO"' EXIT
mkdir -p "$TEMP_REPO/go"
cp -a "$SOURCE/go/." "$TEMP_REPO/go/"
rm -rf "$TEMP_REPO/go/dist"
go run ../scripts/takeon-compact/main.go "$TEMP_REPO"
bash scripts/sync-takeon-go-wasm.sh "$TEMP_REPO"
cd public/takeon-go
rm -f takeon.wasm.part-* parts.json
split -b 18m -d -a 2 takeon.wasm takeon.wasm.part-
node -e 'const fs = require("fs"); const files = fs.readdirSync(".").filter(f => /^takeon\.wasm\.part-\d+$/.test(f)).sort(); if (!files.length) process.exit(1); fs.writeFileSync("parts.json", JSON.stringify({ files }));'
rm takeon.wasm
