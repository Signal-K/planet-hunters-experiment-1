# Delivered outpost fields reserve silica for solar power (18 Dec 2026)

A delivered outpost field receives 4 iron plate, 4 silica and 2 titanium. The
foundation needs 1 glass (2 silica), and the solar array needs the remaining 2
silica. Fusing glass twice used all 4 silica; because the delivered field hides
drill and cache controls, the habitat could never be powered. That was a hard
soft-lock.

- `glassFusionLocked` in `web/lib/takeon/moonConstruction.ts` checks delivered
  fields with no solar array yet: fusing glass is blocked when the fusion would
  leave less silica than the solar array requires (2). A legacy/mining field
  that can still drill is not blocked.
- `PlayerOutpostField.tsx` disables `Fuse glass` when blocked, guards the craft
  handler with an explanatory status, and updates the field copy to “Fuse 1
  glass from 2 silica … keep 2 silica for the solar array”.
- Tests: `web/lib/takeon/moonConstruction.test.ts`.
- Existing saves that already over-fused glass have no reverse-craft recipe in
  the engine; note this in the progression audit. Normal new runs cannot enter
  the soft-lock.
