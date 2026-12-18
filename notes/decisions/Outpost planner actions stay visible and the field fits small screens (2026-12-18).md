# Outpost planner actions stay visible and the field fits small screens

Liam, 18 December 2026. The fresh-account outpost flow runs on phones and
tablets, so the planner and the construction field must fit those screens.

- The embedded mission planner no longer repeats the full construction stock
  panel above the form while planning parts. The stock panel stays on the site
  view, and the planner opens directly on its own header.
- Save plan, Review & launch and their status message sit in a sticky action
  bar at the bottom of the embedded planner scrollport. They are visible
  immediately on phones and tablets while the form scrolls behind them.
- The outpost construction field fills the remaining height instead of
  leaving a gap under the canvas. On short landscape screens the field and a
  scrollable control column sit side by side so the canvas is not clipped.
- Charted location panels span the full width on portrait tablets and the full
  screen in compact landscape. Interactive text in the location panel and
  field is at least 14px and tap targets are at least 44px.
