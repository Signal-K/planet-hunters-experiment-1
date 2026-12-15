#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# NEXT_PUBLIC values are compiled into the browser bundle during the build.
# Keep this command aligned with the staging Worker environment and the CI job.
export NEXT_TELEMETRY_DISABLED=1
export NEXT_PUBLIC_SHARED_PB_URL=https://signal-k-pocketbase.fly.dev
export NEXT_PUBLIC_LANDNAM_PB_URL=https://signal-k-pocketbase.fly.dev
export NEXT_PUBLIC_LANDNAM_ENV=staging
export NEXT_PUBLIC_LANDNAM_STAGE_GUEST_ENABLED=true
export NEXT_PUBLIC_SOLAR_FIELD_MISSIONS=1
export NEXT_PUBLIC_TAKEON_SOLAR_PREVIEW=1
export NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
export NEXT_PUBLIC_FEATURE_SCAN_STATION=true

npm run build:cf
node scripts/verify-deployed-pb-urls.mjs .open-next
npx wrangler deploy --env staging
