# UI overlap audit — dialogs, helpers, hints and HUD (2026-12-20)

Request: "On pages like the workshop, there’s a huge amount of overlap,
especially with things like dialogues and helpers. Need to do an audit for
this sort of issue and resolve, across the entire codebase."

## Method

1. **Browser sweep.** Every stage fixture that maps to a user-facing screen
   (about 55 presets from `web/lib/devGroups.generated.ts`) was loaded at
   1280×720, 500×659 (the Freebuff preview panel width, mobile breakpoint),
   390×844 and 844×390. An in-page detector compared bounding boxes of text
   and controls whose ancestor chain uses `position: fixed|absolute|sticky`,
   then confirmed real coverage with `document.elementFromPoint`. Hits that
   were only content clipped inside a scroll container (launch review,
   mission planner list) were discarded.
2. **Interactive states.** Help sheet on the Hub, Menu sheet, help "Show me"
   coach marks, hub callout, mission board, solar map, workshop steps,
   roll-out state, notification panel.
3. **Code review.** `app/globals.css` overlay rules (toast stack, survey
   prompt/sheet, action bar, auth gate, Flight Plan slot/chip, floating sync
   chip, hub callout), `components/ui/*` help layer, `SettingsSheet`,
   `FriendsSheet`, `SyncTray`, `PanHint`, hub/outpost panels and the
   component module CSS for every `position: fixed` rule.

The automated sweep is clean at 1280×720 and 390×844 for default screen
states. Real overlaps came from (a) the Workshop's own fixed/absolute
overlays, (b) overlay layers that each picked their own z-index, and (c)
fixed panels that did not reserve space on short or narrow viewports.

## Findings and fixes

| # | Overlap | Where | Fix |
| --- | --- | --- | --- |
| 1 | Single-frame hull helper note painted over the assembly bay art and rocket | `AgencyWorkshopScreen.tsx` / `.module.css` `.hullNote` | Moved into the Parts step status line (reserved height); bay rule removed |
| 2 | Short landscape step bar centred over the fixed part/review card and the "Rolling out…" badge; review card overlapped the bottom bar and clipped fitted-part names at 844×390 | `AgencyWorkshopScreen.module.css` `.stepper`, `.reviewPanel`, `.rocketStats` | Stepper left-anchored at 8px, hull rail/offer moved down; stepper hides while rolling out; review card stacks label over name, scrolls at `100dvh - 150px`, and the bottom stats strip hides on short narrow landscape |
| 3 | "ASSEMBLY BAY · LEVEL n" looked cut off over the light room backdrop; rocket purpose floated over the rocket on narrow screens | `AgencyWorkshopScreen.module.css` `.bayTag`, `.rocketPurpose` | Dark chip for the bay tag; purpose moved into normal flow (Hull panel and Launch check summary) |
| 4 | No shared layer order: 14 hand-picked z-index values across CSS, modules and inline styles | `globals.css`, `HelpSheet.module.css`, `HelpCoachMarks.tsx`, `ToastLayer`, `SurveySheet`, `SyncTray`, `SettingsSheet`, `FriendsSheet`, `UnlockPopup`, `NotificationBell`, hub callout, Flight Plan chip | One token scale `--ln-z-*` in `globals.css :root`, applied to every overlay (see rule note) |
| 5 | Toasts painted over the Flight Plan chip/strip on narrow screens and above the help sheet and coach marks | `globals.css` `.toast-stack` | Token `--ln-z-toast: 60` (below dialogs); under 600px the stack starts at 128px, below the Flight Plan band |
| 6 | Survey prompt/sheet could open over the help sheet or a "Show me" run | `GameLayoutClient.tsx` `SurveySheet blockWhile` | Surveys are blocked while any help surface is open (`useHelpOpen`) |
| 7 | Floating sync chip painted above the desktop help sheet and the auth gate | `globals.css` `.sync-chip--floating` | Token `--ln-z-sync-chip: 65`: above content, under dialogs |
| 8 | Sync outbox tray painted over the Settings sheet | `SyncTray.module.css`, `SettingsSheet.tsx` | Tray 120, Settings 130 |
| 9 | On the Hub, a confirmation bar (launchpad servicing) sat on the Hub's own bottom dock buttons | `globals.css` `.ln-action-confirm` | While the bar is present the Hub dock is hidden (`body:has(.ln-action-confirm) [data-screen="hub"] footer.inst-dock`) |
| 10 | Mining Menu button was hidden and blocked under the laser-depleted/first-haul overlays | `MiningControls.module.css` `.back` | z-index 8 → 81 (still hidden while the mining menu is open) |
| 11 | Solar map node name plates could steal taps from neighbouring nodes; the active node's plate could sit under a neighbour | `SolarMapScene.module.css` `.nodeLabel`, `.node` | Label `pointer-events: none`; hovered/focused/selected node `z-index: 7` |
| 12 | Notification panel ran past the bottom on short landscape; row buttons used 11px text | `NotificationBell.tsx` | Panel `max-height: 100dvh - 112px`; buttons 14px; panel uses `--ln-z-notifications: 100` |

## Overlay layer order (authoritative)

Defined once in `web/app/globals.css` `:root`:

`flight plan 30` · `flight chip 40` · `hub callout 50` · `toast 60` ·
`sync chip 65` · `help 70` · `coach 80` (brackets/hint dock 81) ·
`action bar 88` · `popup 90` · `auth gate 92` · `survey 94` (thanks 96) ·
`notifications 100` · `sync tray 120` · `settings 130` · `friends 210`.

Toasts and the sync chip belong to the screen, not to a dialog. Dialogs
always paint above them.

## Still open / not verified

- ~~The Workshop short-landscape page is 4px taller than the viewport.~~
  Fixed in the follow-up below: the bay stats strip is gone, so the page
  measures 390 at 844×390.
- Many `body:has(...)` coordinate patches for the Flight Plan still live in
  `globals.css` and `MissionBoard.module.css`. They are not overlaps, but a
  future pass should replace them with per-screen reserved slots.
- Toasts, survey sheets and the sync tray were verified by computed style and
  DOM stacking/occlusion checks on injected/available states, not by playing
  the real `/game` route with a signed-in account (no local backends here).
- Scrap-sequence, mining canvas failures and transit/landing helpers could
  not be screenshotted in the preview browser (canvas pages time out); the
  mining button overlap was fixed from measured source stacking.

## Follow-up — streamlined workshop and one button style (20 Dec 2026)

After the overlap pass the Workshop still stacked six horizontal bands (top
bar, step bar, hull rail, bay tag, stats strip, workbench with three sub-rows)
and every component had its own button shape and colours.

- **Workshop layout.** One top bar (Base, title, francs, XP), the bay, and one
  workbench panel. The separate step bar, the Mission Board shortcut and the
  floating bay stats strip are gone. Hull step: hull choices plus one meta line
  (specs, purpose, community part) and Next. Parts step: station chips with fit
  status, then the part card (glyph, copy, price chip, carousel, Fit part) and
  the step buttons. Launch check: rocket summary, fitted-part chips,
  requirement line and the roll-out action. Steps still read Step 1/3 and 3/3
  in the panel; navigation is the workbench buttons.
- **Shared buttons.** `web/app/globals.css` defines `.ln-btn` plus `--primary`,
  `--secondary`, `--ghost`, `--danger`, `--icon` and `--block` modifiers (44px
  floor, 8px radius, blueprint tokens, one focus ring, one disabled state).
  The Workshop uses them for every action. Help sheet and sync tray buttons use
  the same 8px radius instead of pills; the notification panel and friends
  sheet use the shared classes. Friends sheet text and taps were raised to
  14px / 44px (previously 9–13px and 32px).
- **Verified in the preview browser.** 1280×720, 768×1024, 500×659, 390×844,
  844×390: all three steps fit without page scroll
  (`scrollHeight === clientHeight`). The six-station post-outpost state fits
  one row at 1280 and 844. Short-landscape cards stay above the 62px bottom
  bar; a long fit message scrolls inside the card. Help sheet Close button
  measured 44px tall with 8px radius.
- **Not verified in a browser here:** the friends sheet (needs a backend
  sign-in) and the sync tray. Both were moved to the shared classes and
  typechecked only.
