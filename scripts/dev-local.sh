#!/usr/bin/env bash
# Runs Landnam fully on this machine with no Docker, no sibling repo and no
# system Go (the first run downloads a pinned toolchain into .tools/):
#   shared PocketBase stand-in (pocketbase/cmd/shared-dev)  :8090
#   Landnam PocketBase (pocketbase/)                         :8096
#   web (next dev)                                           :4320
# Data lives in pocketbase/pb_data_shared and pocketbase/pb_data (gitignored).
# Both PocketBase instances get the local superuser that
# web/scripts/seed-dev-presets.ts expects. Ctrl+C stops everything.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SHARED_PORT="${SHARED_PB_PORT:-8090}"
LANDNAM_PORT="${LANDNAM_PB_DEV_PORT:-8096}"
WEB_PORT="${LANDNAM_WEB_PORT:-4320}"
# 127.0.0.1 is right on a laptop. A cloud preview reaches the VM through a
# proxy, so `LANDNAM_WEB_HOST=0.0.0.0` (make dev-cloud) opens it to that proxy.
WEB_HOST="${LANDNAM_WEB_HOST:-127.0.0.1}"
MINING_DEV="${LANDNAM_MINING_DEV:-0}"
DATA="$ROOT/pocketbase/pb_data"
SHARED_DATA="$ROOT/pocketbase/pb_data_shared"
if [ "$MINING_DEV" = 1 ]; then
 DATA="$DATA/mining-dev"
 SHARED_DATA="$SHARED_DATA/mining-dev"
 export LANDNAM_DEV_ANOMALIES=1
fi
BIN="$ROOT/pocketbase/.bin"
SUPERUSER_EMAIL="liam@skinetics.tech"
SUPERUSER_PASSWORD="ThisIsATestPassword"

pids=()
cleanup() { for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT INT TERM

wait_healthy() {
  for _ in $(seq 1 60); do
    curl -sf "http://127.0.0.1:$1/api/health" >/dev/null && return 0
    sleep 0.5
  done
  echo "PocketBase on :$1 did not become healthy" >&2
  exit 1
}

for port in "$SHARED_PORT" "$LANDNAM_PORT" "$WEB_PORT"; do
  if curl -s -o /dev/null "http://127.0.0.1:$port/"; then
    echo "Port $port is already in use; stop that process first (make down stops the Docker stack)." >&2
    exit 1
  fi
done

bash "$ROOT/scripts/ensure-pocketbase.sh"
# Prepare the Takeon terrain runtime before Next starts. `npm run dev` would do
# this in predev; we start Next directly below, so do it here instead.
[ -x "$ROOT/.tools/go/bin/go" ] && export PATH="$ROOT/.tools/go/bin:$PATH"
if command -v go >/dev/null 2>&1; then
  bash "$ROOT/web/scripts/ensure-takeon-go-wasm.sh"
else
  echo "No Go compiler: skipping the Takeon WASM build; the app uses its fallback renderer." >&2
fi

"$BIN/shared-dev" serve --http="127.0.0.1:$SHARED_PORT" --dir="$SHARED_DATA" &
pids+=($!)
wait_healthy "$SHARED_PORT"

"$BIN/landnam-pb" superuser upsert "$SUPERUSER_EMAIL" "$SUPERUSER_PASSWORD" --dir="$DATA" >/dev/null
SHARED_PB_URL="http://127.0.0.1:$SHARED_PORT" \
  "$BIN/landnam-pb" serve --http="127.0.0.1:$LANDNAM_PORT" --dir="$DATA" &
pids+=($!)
wait_healthy "$LANDNAM_PORT"

if [ "$MINING_DEV" = 1 ]; then
 (
  cd "$ROOT/web"
  for preset in ui-mission-board telescope-hub; do
   SHARED_PB_SEED_URL="http://127.0.0.1:$SHARED_PORT" LANDNAM_PB_URL_OVERRIDE="http://127.0.0.1:$LANDNAM_PORT" \
    npx --yes tsx scripts/seed-dev-presets.ts "$preset"
  done
 )
 LANDNAM_PB_DEV_PORT="$LANDNAM_PORT" node "$ROOT/scripts/seed-mining-dev.mjs"
 echo "Mining: http://localhost:$WEB_PORT/game?dev=1"
 echo "Pilot A: dev-preset-ui-mission-board@example.com / DevPreset123!"
 echo "Pilot B: dev-preset-telescope-hub@example.com / DevPreset123!"
fi

echo "Shared PB:   http://localhost:$SHARED_PORT/_/"
echo "Web host:    $WEB_HOST:$WEB_PORT"
if [ "$WEB_HOST" = 0.0.0.0 ]; then
  echo "Cloud:       open the preview URL for port $WEB_PORT; /_dev/pb/* proxies both PocketBase stores"
fi
echo "Landnam PB:  http://localhost:$LANDNAM_PORT/_/"
echo "Scenes:      http://localhost:$WEB_PORT/game/stage   (no account, nothing saved; node scripts/scene.mjs list)"
echo "Signed in:   http://localhost:$WEB_PORT/game         (Local: create test account)"
echo "Superuser:   $SUPERUSER_EMAIL / $SUPERUSER_PASSWORD (both)"

cd "$ROOT/web"
# Start Next directly after the Takeon runtime step above. `npm run dev` would
# run predev, which checks the same generated runtime again.
PORT="$WEB_PORT" \
NEXT_TELEMETRY_DISABLED=1 \
NEXT_PUBLIC_LANDNAM_ENV=development \
NEXT_PUBLIC_PB_ALLOW_LOOPBACK=1 \
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="" \
SHARED_PB_INTERNAL_URL="http://127.0.0.1:$SHARED_PORT" \
LANDNAM_PB_INTERNAL_URL="http://127.0.0.1:$LANDNAM_PORT" \
NEXT_PUBLIC_SHARED_PB_URL="http://localhost:$SHARED_PORT" \
NEXT_PUBLIC_LANDNAM_PB_URL="http://localhost:$LANDNAM_PORT" \
  ./node_modules/.bin/next dev --hostname "$WEB_HOST" -p "$WEB_PORT"
