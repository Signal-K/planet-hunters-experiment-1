#!/usr/bin/env bash
# Builds the two local PocketBase binaries. Uses Go from PATH, or downloads a
# pinned toolchain into .tools/ so a fresh VM needs no system Go. The binaries
# are cached in pocketbase/.bin and reused on later starts.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/pocketbase/.bin"
GO_VERSION="1.25.6"
GO_ROOT="$ROOT/.tools/go"

if [ -x "$BIN/shared-dev" ] && [ -x "$BIN/landnam-pb" ]; then
  exit 0
fi

GO="$(command -v go || true)"
if [ -z "$GO" ]; then
  GO="$GO_ROOT/bin/go"
fi
if [ ! -x "$GO" ]; then
  echo "Downloading Go $GO_VERSION into .tools/ (one-time build step)..."
  mkdir -p "$ROOT/.tools"
  archive="$ROOT/.tools/go$GO_VERSION.linux-amd64.tar.gz"
  curl -fL --retry 3 -o "$archive" "https://go.dev/dl/go$GO_VERSION.linux-amd64.tar.gz"
  rm -rf "$GO_ROOT"
  tar -C "$ROOT/.tools" -xzf "$archive"
  rm -f "$archive"
  GO="$GO_ROOT/bin/go"
fi

mkdir -p "$BIN"
cd "$ROOT/pocketbase"
CGO_ENABLED=0 "$GO" build -o "$BIN/shared-dev" ./cmd/shared-dev
CGO_ENABLED=0 "$GO" build -o "$BIN/landnam-pb" .
echo "PocketBase binaries ready in pocketbase/.bin"
