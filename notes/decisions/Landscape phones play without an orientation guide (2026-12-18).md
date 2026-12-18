# Landscape phones play without an orientation guide (18 Dec 2026)

Supersedes the orientation prompt part of "Phone browsers prefer portrait"
(29 Oct 2026). A phone held sideways in a browser tab must play the game, not
be asked to turn upright or install an app.

## Rule

- `web/app/game/layout.tsx` no longer renders a browser orientation guide.
  The guide component and its stylesheet are removed; no `?orient-guide`
  preview or "play sideways anyway" path remains.
- Every `/game` screen must work in phone landscape (about 926×428 and
  844×390 CSS pixels with touch), as well as phone portrait, tablet and
  desktop. Portrait can still be the better default layout; it is not forced.
- The player can still lock a preferred orientation in Settings. The guide is
  gone, not the optional `landnam.orientation` preference.
- Primary actions on scrolling game screens stay in reach at short heights.
  The debrief dock and the launch review action bar are sticky at the bottom
  of their scrolling layout on phone portrait and phone landscape.

## Live check

Fresh account (no seeded save) played from sign-up through the first outpost
and two client jobs on phone 390×844 touch. The run's screens were also
checked at phone landscape (926×428 touch), tablet (820×1180) and desktop
(1440×900): hub and next-step card, scan, map and location panel, rocket
build, transit, mining, cargo home, debrief, construction planner, parts
delivery and the outpost field. No orientation overlay appeared at 926×428 at
any stage, and no checked screen clipped a primary control. On the 390px
phone width the Workshop's three rocket tabs now fit inside the viewport.

Tests: `npm run typecheck` in `web/`; focused planner, mission board, outpost
grant, guard and state-sync tests (`lib/mission-planner.test.ts`,
`components/game/MissionBoard.navigation.test.tsx`,
`lib/progression/playerOutpost.test.ts`, `lib/game-state-sync.test.ts`,
`lib/progression/firstOutpostGuard.test.ts`, `lib/sync/ledger.test.ts`).
