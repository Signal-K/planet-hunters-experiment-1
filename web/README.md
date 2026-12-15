This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:4320](http://localhost:4320) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font).

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deployment

Deployed to a Cloudflare Worker via OpenNext (`npm run build:cf`, `wrangler deploy`). See `.github/workflows/deploy.yml`.

For a manual staging deploy without GitHub Actions, run `npm run deploy:cf:staging`
from `web/`. It builds with staging PocketBase URLs and staging-only feature
flags, explicitly enables local guest play, verifies the built PocketBase URLs,
then deploys only Wrangler's `staging` environment (`landnam-web-staging`,
`staging.playlandnam.space`). The command needs Wrangler Cloudflare
authentication and account access. It uses any optional Clerk, PostHog, and
VAPID build values already present in the environment.

In Cloudflare Workers Builds, set the repository root directory to `web` and
use `npm run deploy:cf:staging` as the build command for the staging Worker.
That script runs `wrangler deploy --env staging` itself; do not configure a
second default-environment deploy command. The ordinary `npm run deploy:cf`
command compiles guest play as disabled and deploys the default production
Worker.

GitHub Actions selects checks by changed area: web code runs Vitest's related
source tests plus typecheck and build; shared, configuration and ambiguous web
changes run the full web suite. Shared authoring and Go modules have separate
checks. Manual CI dispatch runs all web and Go checks. Dependency selection
follows static imports, so use the full suite for changes with dynamic or
external dependencies.
