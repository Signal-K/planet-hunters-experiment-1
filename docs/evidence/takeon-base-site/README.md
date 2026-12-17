# TakeOn Earth base site evidence

Played on the real `/game` route with `scripts/scene-drive.mjs` at 1440×900 (desktop) and 390×844 (phone portrait), using the `ui-rocket-workshop` preset.

## Observed

- Site: `earth-base`, seed `12612`. `window.__landnamTakeOnSite.snapshot().siteCreates` stayed `1` across Workshop → Launchpad → Workshop.
- Fit: Strap Booster Pair (`strap-booster-t1`) fitted in the Workshop; the rack emptied and the rocket showed the boosters. Fusion Thruster T2, Storage Silo Bank T2 and Ringed Mining Laser T3 were also fitted (free research parts) so the rocket met the mission requirements.
- Rollout: `site.revision` stayed `20` and the site objects were unchanged when the view switched from `workshop` to `launchpad`. The pad showed `rocket.explorer`, `orientation: 'east'`, with the same four fitted parts, seated on the gantry on the same terrain with the hangar visible.
- Return: the Workshop still showed the same rocket and fitted parts; `siteCreates` was still `1` and `site.revision` was still `20`.
- The balance drops from ₣10.7M to ₣6.7M after rollout because the existing `rocketPrice` rule charges ₣4.0M for Explorer after training; the booster cost ₣1.3M and the three research parts were free.
- Phone portrait: the Workshop `Fit part` button and the Launchpad launch button are visible without scrolling at 390×844. The Launchpad preview is 295×388 (ratio 0.761), so the demo `W < H * 0.78` portrait crop runs and the rocket fills the frame. The community research strip sits below the fold.

## Screenshots

Desktop (1440×900):

- `desktop-01-workshop-before-fit.png`
- `desktop-02-workshop-after-fit.png`
- `desktop-03-launchpad-after-fit.png`
- `desktop-04-workshop-after-return.png`

Phone portrait (390×844):

- `portrait-01-workshop-before-fit.png`
- `portrait-02-workshop-after-fit.png`
- `portrait-03-launchpad-after-fit.png`
- `portrait-04-workshop-after-return.png`
