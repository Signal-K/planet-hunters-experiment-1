# Landnam's Takeon engine package

The historical `takeon-engine-0.2.7.tgz` is archived at
`../../../docs/archive/takeon-vendor/takeon-engine-0.2.7.tgz`. It was the
vendored upstream package with local presentation changes:
`CAMERA_ELEVATION_DEG` in `dist/render/sprites.js` and
`sprites.d.ts` is 52 instead of 60. The engine derives its tile projection,
terrain sprites and pointer picking from that constant. Landnam's rover
painter uses the resulting rounded tile dimensions (32 × 25, height 10).
The terrain renderer also fills antialias seams using the ground colour instead
of drawing a grid, and reduces per-tile grain to make the surface continuous.

When updating the package, carry this change into Takeon source and rebuild,
then update Landnam's rover projection and package-lock integrity together.

## 0.2.8 — shared exploration rover (KES-552)

Preserves the 0.2.7 bundle and its matched Go runtime and camera patches.
Adds `explorationRoverPart` and its declarations, compiled from Takeon
`packages/engine/src/render/exploration-rover.ts` on
`codex/kes-552-exploration-rover` (commit `5f9df4c`). This opt-in shared painter projects all four
headings, six exposed wheels, rocker/bogie arms, a low instrument deck, camera
mast and mining arm. Equipment follows the existing rover capabilities and
cargo; drilling animates the arm without changing simulation state. Landnam
only selects the painter (the instrument-only probe retains its own glyph).
Default ratios match this bundle's 32 × 25 tiles / 10 height; other hosts can
pass their own projection ratios. No full adapter/runtime upgrade is included.

## 0.3.0 upstream perspectives and terrain (KES-212)

Built from `signal-k/takeon` commit
`40b8d87833ee4b4abec5a0a734fb43e9d5e8214c` (Freebuff branch
`freebuff/732cca0d3d686b5055b2e09c`, 2026-12-13). Landnam now consumes the
upstream `@takeon/engine` and `@takeon/pixi` 0.3.0 packages from the matching
vendored tarballs. The Go WebAssembly core and TypeScript renderer were built
from that same commit; no local renderer fallback is used.

The engine's isometric perspective now spans orbit, atmosphere and live surface
in one continuous zoom. It also includes the new rover/lander rig drawing,
world-frame and surface-projection modules. `TakeOnMount` continues to mount
the engine's isometric view; the live Landnam use today is the read-only terrain
layer in `LandingScene` (the normal laser-mining scene is intentionally a
separate renderer). The new zoomable bands and lander rig are not yet directly
interactive through the read-only landing scene.
