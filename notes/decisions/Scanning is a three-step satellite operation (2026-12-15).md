# Scanning is a three-step satellite operation

Liam, 15 Dec 2026. The orbital survey was a timed click: a flat planet icon on a plain background, and a marker that moved by itself. It did not feel like a game and it did not explain why a scan charts a body.

The scan is now one scene. First the player separates the survey satellite from the spent upper stage. Then, for each of three readings, the player aims the dish and transmits to Earth:

1. **Separate** the payload from the spent upper stage once at the start of the scan. The player holds to release it; the stage drifts away.
2. **Aim** the dish for each reading. The player drags the reticle (or uses the arrow keys and the two aim buttons) into the lit sector. The sector moves 120 degrees after each reading.
3. **Transmit** each reading to Earth. The player holds to send it. After the third reading the body is charted and the existing survey reward applies.

The clock no longer decides alignment. `activeScan.aim` stores the dish bearing, and `scanSignal` reads it; a capture needs the bearing within 18 degrees of the sector. A scan starts with the dish at 250 degrees (`SCAN_START_AIM`), away from the first sector, and a save without a bearing uses that same starting bearing. A save with saved readings resumes after separation, so a reload does not repeat that step. The aim track and beam appear only after the payload is free. `applyCaptureScan` still prevents duplicate or early captures.

The scene is full-bleed: a star field, Earth as the uplink target, the target body with its terrain colours and shading, the satellite and its spent stage. `MapPlanet3D` draws the body as a WebGL globe. It uses Takeon's orbital samples when they load. If the terrain generator is unavailable (the minimal local engine has no planetary imagery), it builds a seeded procedural globe with craters from the same body palette. `TakeonBodyPlaceholder` covers it only while the canvas starts.

The aim sector, the dish beam, the track band and the 18 degree capture window share one scale. The drawn band width is calculated from `SCAN_AIM_TOLERANCE_DEGREES`, so ALIGNED shows only when the reticle is inside the visible band. In the transmit step a dashed uplink and a light packet travel from the satellite to Earth, and Earth brightens.

The scan scene lives in `web/components/game/screens/LocationScan.tsx` with its own CSS module. The mission board's copy and the Base next step say separate, aim, transmit. The Base next step follows the body that needs work (the charted body, the open flyby or the open landing), so charting Mars first points to the Mars flyby, and its button opens that scan or body directly. The stage size is not bound to the terrain preview, so Begin scan works even when the generator is unavailable.
