# Contextual rover HUD anchors actions to the world (2026-12-23)

This supersedes `notes/decisions/Post-landing surface HUD uses corners only (2026-12-22).md`.

Landing, cargo transfer, mining/cache storage and outpost construction share one contextual rover HUD (`web/components/game/hud/RoverHud.tsx` + `.module.css`) and the dark `FieldMinimap`. The isometric field is full-bleed. Dark translucent panels replace the white header/control cards and there is no header bar or footer bar.

- Top-left: compact mission progress, status, save state and one persistent secondary-menu button.
- Top-right: minimal minimap showing the actual relative positions of the rover, destination/build site, habitat, solar array and cache.
- Bottom-left: exactly four fixed movement slots (up, left, right, down) in the same D-pad arrangement on every interactive rover stage. When movement is unavailable the four slots stay in place, are disabled, and show the reason.
- Bottom-right: compact resource readout with icon, label, amount and used/capacity. It is not interactive.
- World context: a subtle target marker plus up to three actions C1–C3 anchored to the rover or targeted object. C1 is the primary next action; disabled actions explain why in place and offer a recovery. Actions are never hover-only.
- A normal scene has at most eight actionable controls: four movement, up to three context actions, one menu button.

The secondary menu order is fixed: Back, Help, Change view, Cargo, then any genuinely necessary state-specific action. The primary objective never lives in the menu. Panels stay compact so the field remains visible; ordinary play does not use full-screen menus.

The renderer dims the tile grid (`web/lib/takeon/fieldPresentation.ts`, exact grid colour softened to 7% opacity, line width ≤0.55) rather than hiding it, and removes the bright cyan rover heading pip by disabling the engine `heading` rover part. Rover art and terrain stay intact.

Outpost construction is automatic after the kit is unloaded and the player presses Begin construction: fuse glass, place the foundation, place the solar array (moving down/along a safe route when the faced tile is blocked), recover solar range without spending materials, let the engine assemble the habitat, save, then verify once. A failed save or verification leaves Retry verify / Retry save as the primary action. Reload restores the field and completed habitat.

Delivery unload checks the landing-site rover hold before accepting the kit. When existing site cargo fills the hold, the field builds a 2-stone cache if needed, drives beside it, stores the old cargo in the site depot, saves, and only then accepts the kit and writes one receipt. Failed holds or builds explain the numbers and keep Retry unload available without writing a receipt. The mission planner refuses to promise the full 10-unit kit when the site already holds construction stock.

Guest solar fields are scoped per journey and destination; a fresh guest journey clears the old scope, fields and construction resume flags. Reload and cross-destination lookups cannot mix receipts or destinations.

Hosted staging verification with a fresh guest playthrough and screenshots is still required before this rule is considered accepted in production.
