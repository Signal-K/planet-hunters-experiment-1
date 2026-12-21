# Overlays share one layer order

20 December 2026. Audit request: "On pages like the workshop, there’s a huge
amount of overlap, especially with things like dialogues and helpers. Need to
do an audit for this sort of issue and resolve, across the entire codebase."

## Rule

Every fixed overlay takes its stacking order from one token scale in
`web/app/globals.css :root`. Do not hand-pick a new z-index in a component.

| Token | Value | Owner |
| --- | --- | --- |
| `--ln-z-flight-plan` | 30 | Flight Plan strip in the stage |
| `--ln-z-flight-chip` | 40 | folded Flight Plan pill |
| `--ln-z-hub-callout` | 50 | first-contract card on the Hub |
| `--ln-z-toast` | 60 | transient toasts |
| `--ln-z-sync-chip` | 65 | floating sync chip |
| `--ln-z-help` | 70 | help sheet scrim and panel |
| `--ln-z-coach` | 80 | "Show me" coach marks (brackets and hint dock 81) |
| `--ln-z-action` | 88 | non-blocking confirmation bars |
| `--ln-z-popup` | 90 | unlock popup |
| `--ln-z-gate` | 92 | auth gate |
| `--ln-z-survey` | 94 | survey prompt and sheet (thanks 96) |
| `--ln-z-notifications` | 100 | notification panel |
| `--ln-z-sync-tray` | 120 | sync outbox tray |
| `--ln-z-settings` | 130 | Settings sheet |
| `--ln-z-friends` | 210 | Friends sheet |

Toasts and the floating sync chip belong to the screen: they sit above screen
content and below every dialog. A survey never opens while help is open.
While a confirmation bar is on the Hub, the Hub dock steps aside.

## Screen rules that came out of the audit

- The Workshop never paints helper text over the assembly bay. Hull notes and
  rocket purpose live in the workbench panel; the bay shows only the room,
  rocket and (during Parts) one highlighted socket.
- In short landscape the Workshop step bar is left-anchored so it cannot
  overlap the right-hand part/review card; it hides during roll-out.
- On narrow screens (under 600px) toasts queue below the Flight Plan band.
- Canvas failure overlays must never cover the screen's Menu button.

## Where

- Layer tokens and overlay rules: `web/app/globals.css`
- Help layer: `web/components/ui/HelpSheet.module.css`,
  `web/components/ui/HelpCoachMarks.tsx`
- Survey blocking: `web/app/game/(main)/GameLayoutClient.tsx`
- Workshop: `web/components/game/screens/AgencyWorkshopScreen.module.css`
- Audit record: `docs/audits/ui-overlap-audit-2026-12-20.md`
