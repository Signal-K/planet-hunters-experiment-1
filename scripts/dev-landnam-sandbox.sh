#!/usr/bin/env bash
# Account-free, browser-local Landnám scene sandbox.
# Intentionally starts only Next.js: stage fixtures use static data and a
# per-preset localStorage slot, not either PocketBase instance.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WEB="$ROOT/web"
PORT="${LANDNAM_SANDBOX_PORT:-4320}"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22 or newer is required. Install it, then run: make sandbox-local" >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "Node.js 22 or newer is required (found $(node --version))." >&2
  exit 1
fi

if [ ! -x "$WEB/node_modules/.bin/next" ]; then
  echo "Installing web dependencies from web/package-lock.json..."
  npm --prefix "$WEB" ci
fi

# Prepare the pinned off-Earth renderer when a real Go compiler is available.
# Some hosted desktop images expose an app named `go` in PATH that is not the
# Go toolchain; validate `go version` before invoking the repo's builder.
if command -v go >/dev/null 2>&1 && go version 2>/dev/null | grep -q '^go version '; then
  echo "Preparing pinned Takeon terrain assets with $(go version)..."
  (cd "$WEB" && bash scripts/ensure-takeon-go-wasm.sh)
else
  echo "Go compiler unavailable; using existing mission screens without rebuilding Takeon terrain assets."
fi

# Bind only to loopback and
# replace service settings so sandbox screens cannot reach a real backend or
# analytics endpoint, even when the parent shell has developer credentials.
export NEXT_TELEMETRY_DISABLED=1
export LANDNAM_SANDBOX_DIST_DIR=.next-landnam-sandbox
export NEXT_PUBLIC_LANDNAM_ENV=development
export NEXT_PUBLIC_PB_ALLOW_LOOPBACK=1
export NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
export NEXT_PUBLIC_POSTHOG_KEY=
export NEXT_PUBLIC_POSTHOG_HOST=http://127.0.0.1:0
export NEXT_PUBLIC_SHARED_PB_URL=http://127.0.0.1:0
export NEXT_PUBLIC_LANDNAM_PB_URL=http://127.0.0.1:0
export NEXT_PUBLIC_SPECTRA_URL=
export CLERK_SECRET_KEY=
export POSTHOG_API_KEY=

echo "Landnám local sandbox: http://127.0.0.1:$PORT/game/stage"
echo "Use the printed fixture URLs in README.md; Ctrl+C stops the local server."
cd "$WEB"
exec node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 -p "$PORT"
