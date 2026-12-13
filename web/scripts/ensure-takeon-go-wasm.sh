#!/usr/bin/env bash
# The map and surface scenes need this runtime. Never start a local game with
# missing or stale generated assets: use the same source revision as deploys.
set -euo pipefail
cd "$(dirname "$0")/.."
revision=$(tr -d '\r\n' < takeon-revision.txt)
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || { echo 'Invalid Takeon revision' >&2; exit 1; }
mkdir -p node_modules/.cache
exec 9>node_modules/.cache/landnam-takeon.lock
flock 9
assets=public/takeon-go
if [ -s "$assets/wasm_exec.js" ] && [ -s "$assets/takeon.wasm" ] && [ -s "$assets/solar.wasm" ] && [ -f "$assets/.revision" ] && [ "$(cat "$assets/.revision")" = "$revision" ] && [ -f "$assets/.sha256" ] && (cd "$assets" && sha256sum -c .sha256 >/dev/null 2>&1); then
  exit 0
fi
if ! go version 2>/dev/null | grep -q '^go version '; then
  echo 'A Go compiler is required to prepare the Takeon terrain runtime.' >&2
  exit 1
fi
source_dir="${TAKEON_GO_REPO:-$PWD/node_modules/.cache/landnam-takeon-$revision}"
if [ ! -d "$source_dir/.git" ] && [ ! -f "$source_dir/.git" ]; then
  if [ -n "${TAKEON_GO_REPO:-}" ]; then
    echo "Takeon checkout not found: $source_dir" >&2; exit 1
  fi
  git init -q "$source_dir"
  git -C "$source_dir" remote add origin https://github.com/Signal-K/takeon.git
fi
if ! git -C "$source_dir" cat-file -e "$revision^{commit}" 2>/dev/null; then
  if ! git -C "$source_dir" fetch --quiet --depth=1 origin "$revision"; then
    echo "Cannot fetch pinned TakeOn $revision. Check repository read access or set TAKEON_GO_REPO to a checkout at that commit." >&2
    exit 1
  fi
fi
if [ -n "${TAKEON_GO_REPO:-}" ]; then
  [ "$(git -C "$source_dir" rev-parse HEAD)" = "$revision" ] || { echo 'TAKEON_GO_REPO is not at the pinned revision.' >&2; exit 1; }
else
  git -C "$source_dir" checkout -q --detach "$revision"
fi
echo "Preparing Takeon terrain runtime ($revision)..."
rm -f "$assets/.revision"
bash scripts/sync-takeon-go-wasm.sh "$source_dir"
[ -s "$assets/wasm_exec.js" ] && [ -s "$assets/takeon.wasm" ] && [ -s "$assets/solar.wasm" ] || { echo 'Takeon runtime build produced incomplete assets.' >&2; exit 1; }
(cd "$assets" && sha256sum wasm_exec.js takeon.wasm solar.wasm > .sha256)
printf '%s\n' "$revision" > "$assets/.revision"
