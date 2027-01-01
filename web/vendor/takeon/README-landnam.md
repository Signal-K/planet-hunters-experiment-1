> Current installed archives: engine 0.2.9; flight-engine alias 0.2.5; Pixi 0.2.5. The older versions discussed below are historical. Their exact archive bytes remain on `archive/pre-jan1-arcade-source-521b31ba` (commit `521b31ba775586a176caa7553fb7315511f63bce`). Only paths referenced by package.json and package-lock.json are kept in this checkout.

# Landnam's Takeon engine package

`takeon-engine-0.2.7.tgz` is the vendored upstream package with local
presentation changes: `CAMERA_ELEVATION_DEG` in `dist/render/sprites.js` and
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
