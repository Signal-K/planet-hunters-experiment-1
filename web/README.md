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

The active `cycle/<number>` branch is the single source for development, staging, and playtests. For this cycle, the `landnam-web-staging` Worker builds from `cycle/12`; when the cycle changes, update that Worker's Git branch rather than creating a separate staging branch. Use the Cloudflare deployment record to confirm the serving commit against the cycle tip before starting a playthrough. A rollback restores access but does not validate the cycle tip. Staging and its guest mode do not change the shared PocketBase deployment.

For a manual staging deploy from the current cycle tip without GitHub Actions, run `npm run deploy:cf:staging`
from `web/`. It builds with staging PocketBase URLs and staging-only feature
flags, explicitly enables local guest play, verifies the built PocketBase URLs,
then deploys only Wrangler's `staging` environment (`landnam-web-staging`,
`staging.playlandnam.space`). The command needs Wrangler Cloudflare
authentication and account access. It uses any optional Clerk, PostHog, and
VAPID build values already present in the environment.

Cloudflare Workers Builds uses `web` as the root, compiles with
`NEXT_PUBLIC_LANDNAM_ENV=staging` and `NEXT_PUBLIC_LANDNAM_STAGE_GUEST_ENABLED=true`,
validates the built PocketBase URLs, then deploys with `npx wrangler deploy --env staging`.
Do not use the ordinary `npm run deploy:cf` command for staging; it disables guest
play and targets the default production Worker.

GitHub Actions selects checks by changed area: web code runs Vitest's related
source tests plus typecheck and build; shared, configuration and ambiguous web
changes run the full web suite. Shared authoring and Go modules have separate
checks. Manual CI dispatch runs all web and Go checks. Dependency selection
follows static imports, so use the full suite for changes with dynamic or
external dependencies.
