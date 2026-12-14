#!/usr/bin/env bash
# Start an unseeded local game and retain this checkout's progress on restart.
set -Eeuo pipefail
umask 077
cd "$(dirname "$0")/.."
root=$PWD
state=$root/.landnam-local
mkdir -p "$state/bin"
exec 9>"$state/lock"
flock -n 9 || { echo "This checkout's launcher is already running." >&2; exit 1; }
fail() { echo "$*" >&2; exit 1; }
trap 'echo "Local startup stopped at line $LINENO. Free space: $(df -h . | tail -1)" >&2' ERR

command -v node >/dev/null && [[ $(node -p 'process.versions.node.split(".")[0]') == 24 ]] || fail "Install Node.js 24 with npm."
for f in web/.env web/.env.local web/.env.development web/.env.development.local; do
  [[ ! -e $f ]] || fail "Move $f aside before isolated startup: Next.js loads credentials from it."
done
web_port=${LANDNAM_WEB_PORT:-4320}
shared_port=${SHARED_PB_PORT:-8090}
game_port=${LANDNAM_PB_DEV_PORT:-8096}
while IFS= read -r key; do
  case "$key" in
    *CLERK*|*POCKETBASE*|*POSTHOG*|PB_*|*_PB_*|RESEND_API_KEY|NEXT_PUBLIC_LANDNAM_ENV)
      case "$key" in LANDNAM_PB_PORT|LANDNAM_PB_DEV_PORT|SHARED_PB_PORT) continue;; esac
      [[ -z ${!key} ]] || fail "Unset $key before isolated startup."
      ;;
  esac
done < <(compgen -e)
export SHARED_PB_PORT="$shared_port" LANDNAM_PB_DEV_PORT="$game_port"
node - "$web_port" "$shared_port" "$game_port" <<'JS'
const net = require('node:net');
const ports = process.argv.slice(2).map(Number);
if (new Set(ports).size !== 3 || ports.some(p => !Number.isInteger(p) || p < 1 || p > 65535)) {
  console.error("Choose three distinct TCP ports in 1..65535"); process.exit(1);
}
for (const port of ports) {
  const server = net.createServer();
  server.once('error', err => {console.error('Cannot bind localhost port', port, err.message); process.exitCode=1;});
  server.listen(port,'127.0.0.1', () => server.close());
}
JS
space=$(df -Pk . | awk 'END {print $4}')
((space >= 512000)) || fail "Less than 500 MiB free for runtime files. Free disk space and retry."
if [[ ! -s $state/id ]]; then node -p 'require("crypto").randomUUID()' > "$state/id"; fi
project=landnam-$(cat "$state/id")
gover=1.25.6
if [[ -x $state/go/bin/go ]]; then export PATH="$state/go/bin:$PATH"; fi
if [[ $(go version 2>/dev/null || true) != "go version go$gover "* ]]; then
  [[ $(uname -sm) == "Linux x86_64" ]] || fail "Install Go $gover for $(uname -sm)."
  archive=$(mktemp "$state/go.XXXXXX")
  curl -fLsS "https://go.dev/dl/go$gover.linux-amd64.tar.gz" -o "$archive"
  echo "f022b6aad78e362bcba9b0b94d09ad58c5a70c6ba3b7582905fababf5fe0181a  $archive" | sha256sum -c -
  tar -xf "$archive" -C "$state"
  unlink "$archive"
  export PATH="$state/go/bin:$PATH"
fi
export GOTOOLCHAIN=auto GOPATH="${GOPATH:-$state/gopath}" GOCACHE="${GOCACHE:-$state/gocache}"
(cd pocketbase && CGO_ENABLED=0 go build -buildvcs=false -p 3 -o "$state/bin/shared" ./cmd/shared-dev && CGO_ENABLED=0 go build -buildvcs=false -p 3 -o "$state/bin/landnam" .)
(
  cd web
  lock=$(sha256sum package-lock.json package.json)
  if [[ ! -x node_modules/.bin/next || $(cat node_modules/.landnam-lock 2>/dev/null || true) != "$lock" ]]; then
    CYPRESS_INSTALL_BINARY=0 npm ci --no-audit --no-fund
    echo "$lock" > node_modules/.landnam-lock
  fi
  bash scripts/ensure-takeon-go-wasm.sh
)
clean=(env -i "PATH=$PATH" "HOME=$state" LANG=C.UTF-8)
docker_local=(env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH docker --host=unix:///var/run/docker.sock)
compose=("${docker_local[@]}" compose --env-file /dev/null -p "$project" -f "$root/compose.isolated.yml")
pids=()
docker_started=false
cleanup() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  if $docker_started; then "${compose[@]}" down; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM
mode=${LANDNAM_LOCAL_RUNTIME:-auto}
case "$mode" in auto|binary|compose) ;; *) fail "LANDNAM_LOCAL_RUNTIME must be auto, binary or compose." ;; esac
if [[ -s $state/mode ]]; then
  saved=$(cat "$state/mode")
  [[ $saved == binary || $saved == compose ]] || fail "Invalid saved runtime in $state/mode."
  [[ $mode == auto || $mode == "$saved" ]] || fail "This checkout uses $saved. Restore that runtime to reuse its saved game."
  mode=$saved
fi
if [[ $mode == auto ]]; then
  # Check after the builds: Go, npm and WASM can consume several GiB.
  free_kib=$(df -Pk . | awk 'END {print $4}')
  if ((free_kib < 1048576)); then
    echo "Less than 1 GiB free after the build. Starting private local binaries."
    mode=binary
  elif "${docker_local[@]}" info >/dev/null 2>&1 && "${docker_local[@]}" compose version >/dev/null 2>&1; then
    mode=compose
  else
    mode=binary
  fi
fi
echo "$mode" > "$state/mode"
if [[ $mode == compose ]]; then
  docker_started=true
  "${compose[@]}" up -d --force-recreate
else
  "${clean[@]}" LANDNAM_PASSWORD_AUTH_ONLY=1 "$state/bin/shared" serve --http="127.0.0.1:$shared_port" --dir="$state/shared" >"$state/shared.log" 2>&1 &
  pids+=($!)
  "${clean[@]}" SHARED_PB_URL="http://localhost:$shared_port" "$state/bin/landnam" serve --http="127.0.0.1:$game_port" --dir="$state/landnam" >"$state/landnam.log" 2>&1 &
  pids+=($!)
fi
wait_url() {
  for ((i=0;i<120;i++)); do
    if curl --noproxy '*' --max-time 2 -fsS "$1" -o /dev/null 2>/dev/null; then return; fi
    sleep 0.5
  done
  if $docker_started; then "${compose[@]}" logs --tail 20; fi
  fail "Timed out waiting for $1. Binary logs live in $state."
}
for port in "$shared_port" "$game_port"; do wait_url "http://localhost:$port/api/health"; done
curl --noproxy '*' -fsS "http://localhost:$shared_port/api/collections/users/auth-methods" | node -e '
let data="";process.stdin.on("data", s=>data+=s);process.stdin.on("end",()=>{
 if(!JSON.parse(data).password?.enabled) { console.error("Local password authentication is disabled"); process.exit(1) }
})'
cd web
"${clean[@]}" NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_LANDNAM_ENV=development \
  SHARED_PB_INTERNAL_URL="http://localhost:$shared_port" LANDNAM_PB_INTERNAL_URL="http://localhost:$game_port" \
  NEXT_PUBLIC_SHARED_PB_URL="http://localhost:$shared_port" NEXT_PUBLIC_LANDNAM_PB_URL="http://localhost:$game_port" \
  node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port "$web_port" &
pids+=($!)
wait_url "http://localhost:$web_port/game"
wait_url "http://localhost:$web_port/game/missions"
echo "Ready: http://localhost:$web_port/game ($mode, checkout $project). Ctrl+C stops the stack."
wait -n "${pids[@]}"
