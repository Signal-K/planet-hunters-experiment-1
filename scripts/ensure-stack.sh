#!/usr/bin/env bash
# Idempotent "make sure the dev stack is up". Safe to call from every session: it never restarts a healthy stack,
# and a lock stops two sessions starting it at once (that overlap caused the port-8091 clash and dead preview tabs).
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${LANDNAM_WEB_PORT:-4320}"
healthy() { curl -fsS -m 3 "http://127.0.0.1:${PORT}/api/backend-health" >/dev/null 2>&1; }
# The map runtime is optional for local play. Build it when Go is present;
# otherwise the app uses its fallback renderer.
[ -x .tools/go/bin/go ] && export PATH="$PWD/.tools/go/bin:$PATH"
if command -v go >/dev/null 2>&1; then
  bash web/scripts/ensure-takeon-go-wasm.sh
else
  echo "No Go compiler: skipping the Takeon WASM build; the app uses its fallback renderer." >&2
fi
if healthy; then echo "Landnam stack already up on :${PORT}"; exit 0; fi
# Kernel-managed locks are released even if a previous starter crashes. Keep
# ports independent so a different preview cannot block this one.
exec 9>"/tmp/landnam-ensure-${PORT}.lock"
if ! flock -w 60 9; then
  echo "Timed out waiting for stack startup on :${PORT}." >&2; exit 1
fi
if healthy; then echo "Landnam stack already up on :${PORT}"; exit 0; fi
if [ -f ../docker-compose.yml ] && docker info >/dev/null 2>&1; then
  make up >/tmp/landnam-make-up.log 2>&1
else
  # No parent ~/Navigation checkout or no Docker (cloud sessions): run the self-contained local stack.
  nohup scripts/dev-local.sh >/tmp/landnam-make-up.log 2>&1 &
fi
# A cold cloud container first downloads the Go toolchain and modules (several minutes), so wait up to 6 minutes.
for _ in $(seq 1 180); do healthy && { echo "Landnam stack up on :${PORT}"; exit 0; }; sleep 2; done
echo "Stack did not become healthy. Last lines of /tmp/landnam-make-up.log:" >&2
tail -5 /tmp/landnam-make-up.log >&2
grep -q "go: downloading go" /tmp/landnam-make-up.log 2>/dev/null && echo "The Go toolchain is still downloading; run this again in a minute." >&2
exit 1
