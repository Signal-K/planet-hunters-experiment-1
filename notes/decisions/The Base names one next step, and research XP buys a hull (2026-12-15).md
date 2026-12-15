# The Base names one next step, and research XP buys a hull

15 December 2026. A playable loop needs three things the build had lost: a
visible next action, a way to spend research XP, and the art that shows what
the player built.

- The Base shows one **Next step** card (`web/lib/next-step.ts`,
  `hub-next-step`): resume a flight, finish a scan, chart the Moon, fly by it,
  land on it, spend research XP, then client work. It follows the same
  chart -> flyby -> surface order as `web/lib/mission-order.ts`.
- The Mission Board's location panel shows the same order as a Chart / Flyby /
  Land strip. A completed rover haul at a body now reads "Surface explored"
  instead of staying on "Flyby complete".
- Research XP is spent in the Workshop on a bigger hull before its mission
  gate (`web/lib/research/rocket-research.ts`): Prospector 8 XP, Surveyor
  40 XP. The hull keeps its franc price and launchpad level. The hull id is
  stored as `rocket:<id>` in `player.unlockedBlueprints`, which
  `rocketUnlocked` already reads.
- The art sweep in `58795f778` deleted `exchange.png` and every level 2/3
  building sprite while `shared/layout/base-site.json` still named them. They
  are restored, and `web/lib/scene/base-site.test.ts` now fails if a named
  sprite is missing.
- `make doctor` checks Node, ports, disk and the PocketBase binaries.
  `make dev-cloud` binds the web server to `0.0.0.0` so a cloud preview proxy
  can reach it; `next.config.ts` allows the Freebuff preview hosts.
