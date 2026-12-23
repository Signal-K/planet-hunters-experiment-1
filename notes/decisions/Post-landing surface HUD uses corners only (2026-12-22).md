# Post-landing surface HUD uses corners only (2026-12-22)

> Superseded 23 Dec 2026 by `notes/decisions/Contextual rover HUD anchors actions to the world (2026-12-23).md`. The shared HUD is now `RoverHud.tsx`; white cards and the empty bottom-right corner were replaced by the contextual rover HUD.

Landing, Cargo transfer and Outpost construction use one shared post-landing HUD. The scene fills the screen. Show only three HUD pieces: one header card top-left, the shared minimap top-right, and one control card bottom-left. Keep steps, status, cargo and actions inside those cards. Do not split them into extra boxes. Use a bright white card background with electric blue and cyan accents and dark navy text. The bottom-right corner stays empty. There is no top header bar and no bottom footer bar.

The shared pieces are `web/components/game/hud/PostLandingHud.tsx` and `web/components/game/hud/FieldMinimap.tsx`. Do not copy them per screen.

The exoplanet transit classification minigame and citizen science are not part of this flow. Do not add or link them on these screens.

Safe build placement and automatic factory construction after the player picks a build site are separate follow-up work.
