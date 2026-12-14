# Flyby follows the satellite chart

Liam, 14 December 2026: the scanning satellite charts a body. The flyby is a later close pass and must not chart it.

- Only the three-reading satellite scan (or existing probe readings / a legacy chart) charts a body.
- A flyby is offered only after the body is charted. The map, planner, mission pick, destination pick and launch use `missionLocationGate`; the board card state uses `locationStage`.
- A completed flyby opens surface work. It does not move `chartedAt` or add research XP.
- Live proof: the Moon was uncharted and the flyby Select was disabled. The scanning satellite ran three readings and charted the Moon with 12 XP. The flyby then enabled. After the flyby completed, `chartedAt` was unchanged.
- Live proof, launch order: Eros was charted by probe readings with no flyby. The planner showed "Fly by 433 Eros first." and disabled Save plan and Review & launch. `/game/fab` showed the same hold and "Can't launch".
- The location order is one code gate: `web/lib/mission-order.ts` (chart -> flyby -> surface). The mission board, planner and launch check read it. A body with no flyby mission goes straight from chart to surface.
- This resolves the drift from `Satellite scans unlock location missions (2026-11-29)`.
