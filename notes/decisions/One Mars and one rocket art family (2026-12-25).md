# One Mars and one rocket art family (2026-12-25)

Liam's staged ordinary-player recording showed the inner-system map and orbital scan using incompatible Mars art before a third globe appeared in the mission debrief; the Earth pad used the pixel-kit rocket while flight used the authored stack. He explicitly asked us to delete retired art, not add more patches.

- Canonical Mars is the existing debrief globe, extracted unchanged into one SVG shared across the map, scan, transit, location tray and debrief. No WebGL globe or recoloured generic rock is a fallback for this body. Surface terrain is unaffected.
- Keep canonical vehicle IDs and saved blueprints. The actual authored Explorer stack and existing painted Prospector launch sheet provide matching exterior silhouettes; the real upper-stage artworks are shown after separation. Base pad reads the selected staged rocket. Remove the old SR1/SR2 exterior and pad/space pixel-kit PNGs and manifest entries. Interior cutaways remain separate functional views.
- Real hosted staging playthrough is required before declaring the visual problem solved. Unit tests prove the map draws the canonical image and the scan/transit/debrief use it; unit tests alone are not visual acceptance.
