# Storyline map and loop review (14 December 2026)

This is a reading of the story the build actually shows, next to the story the
files describe and the art that exists. It is not a new narrative decision.

## Short answer

Landnam does not have a campaign story. It has a strong **agency sandbox**:
train, chart a body, fly by it, land and mine, sell, build instruments, and
join real-sky events. The art supports that sandbox. The story gap comes from
documents and mission content that still describe a different, larger game.
That gap is also why play and agent work feel like loops.

## The visible spine

```
Training: Extraction (M1) -> Transport (M2) -> Surface Silo -> Exploration
    |
Exploration: scanning satellite charts a body -> flyby -> land / mine -> debrief
    |
Free Ops: client contracts, self-directed mining, mission planner, probes
    |
Agency: telescopes, imagers, survey probes, servicing, community research
    |
Events: Orionids chain, World Space Week, real-sky windows
    |
No ending and no live roadmap view. The Narrative Ledger route was retired (SSL-892).
```

Sources: `web/lib/data/tutorial.ts`, `web/lib/data/mission-generator.ts`,
`web/lib/systems/AgencyOnboardingSystem.ts`, `web/lib/data/missions.ts`,
`web/lib/systems/SurveyScanSystem.ts`, `web/components/game/MissionBoard.tsx`,
`web/lib/agency/`, `web/lib/orionids/`, `web/lib/research/`.

## What is authored, and what is generated

| Layer | Visible form | Source | Asset support | Status |
| --- | --- | --- | --- | --- |
| Training | Two guided contracts: mine and return; mine, relay, return; then place the Silo | `tutorial.ts`, `mission-generator.ts` | Base kit v7/v8, rocket sprites | Shipped |
| Exploration | Satellite scan charts; flyby opens surface; laser mining; debrief | `SurveyScanSystem.ts`, `MissionBoard.tsx`, `useGameLoop.ts` | Ground kit v10, laser kit v9, rover | Shipped (chart order fixed 14 Dec) |
| Free Ops | Generated client contracts, self-directed mining, mission planner | `missions.ts`, `mission-generator.ts`, `mission-planner.ts` | Base, ground, structures | Shipped |
| Agency | Transit telescope, deep-space telescope, Saturn imager, survey probes, servicing | `agency/programme.ts`, `agency/fleet.ts`, `agency/condition.ts` | Building levels, structures | Shipped in parts |
| Community | Weekly stamps, consensus review, votes, shared build | `research/`, `community/`, PocketBase | No dedicated story art | Shipped |
| Events | Orionids chain, World Space Week, real shower windows | `orionids/`, `sky-events.ts` | `web/public/game/assets/events/orionids` (previews: `docs/art/orionids-2026`) | Shipped when live |
| Ledger | Not visible: `/game/narrative-ledger` folds to the Hub; no screen or data file | `game-screens.ts`, `game-route.ts` | None | Retired |

Only two mission files are authored in `shared/authoring/missions`:
`client-contract.toml` and `free-mining.toml`. The rest of the mission content
is generated in code, written directly in `missions.ts`, or built by a system
(satellite, telescope, probe, shower). There is no single story registry and no
chapter or ending data.

## What the art says

`docs/art` contains base kit v7/v8, ground kit v10, laser kit v9, rocket sprites
v2, building levels, the Agency building, the Exchange, Hangar and Launchpad,
and Orionids 2026. That is base-building, vehicle and event art. There is no
character cast, no campaign location set and no cut-scene library.

This is consistent with the sandbox. It is not consistent with a plot-led game.
The visual story is the base growing, the fleet changing and the sky event
arriving. That is the story the player can see.

## Where the story and assets disagree

1. **The five-stop spine is not enforced.** `docs/agents/product.md` says every
   screen declares a role in `web/lib/narrative-surface.ts`, but that file is
   missing (the codebase audit already records this). The rule exists in prose,
   not in a live check.
2. **The roadmap is retired, but the rules still say it is live.**
   `product.md` has a bullet that deletes the Narrative Ledger and another that
   calls its missing data file "the roadmap". The route folds to the Hub, and
   neither `NarrativeLedgerScreen.tsx` nor `web/lib/data/narrative-ledger.ts`
   exists. A player cannot see the roadmap; an agent cannot tell which rule
   wins. `docs/narrative-audit.md` still says the Ledger was restored, which is
   older than SSL-892.
3. **The docs describe removed systems as if they were part of the game.**
   Academy, crew, Skills, Sites, Surface Ops, treasury, loans, colonies and
   settlements are deleted or not started. They remain in decision notes. With
   the ledger gone, there is no in-game place that separates them from the
   shipped loop.
4. **Mission content has four homes.** Authored TOML, generated clients,
   hardcoded `missions.ts` entries and system-generated missions all produce
   story-facing text. A change to one does not update the others.
5. **The chart rule had two sources.** The code said a flyby charts; the
   product decision said the satellite scan is the precursor. Both were live,
   and the map could gate the flyby on the chart while also using the flyby to
   create it. That is now fixed and recorded.

## Why the play loop snags

- **The chart/flyby duplicate is fixed.** The chain is now one-way: satellite
  scan -> chart -> flyby -> surface work. Before, the player could chart by
  flyby while the surface asked for a flyby, and the satellite looked optional.
- **The first mission is longer than the five-stop rule.** The narrative audit
  already found that the first run crosses many screens (intro, build, hub,
  missions, fab, targets, mining, debrief) plus transit and landing. The stops
  are a design rule, not the actual first-run length.
- **The next action is spread out.** Debrief exits, the map scan gate, program
  steps and the mission board each offer a next step. A player who does not read
  the one that matches their state can bounce between board, map and base.
- **Planned systems are either invisible or contradictory.** The rules say the
  ledger is both deleted and the roadmap. The route goes to the Hub. A player
  cannot see what is planned, and an agent cannot tell which list is current.

## Why agent work loops

- **One slice has many documents.** The codebase audit, `product.md`,
  `narrative-audit.md`, decision notes, Linear and the code each hold part of
  the truth. A rule can be correct in one and stale in another.
- **"Started" is not a state with a proof.** Item 3 stayed "started" while its
  writer already worked. Without a shipped/partial/planned table, the next
  session re-reads and re-opens it.
- **Play and administration share one loop.** The same session proves a run,
  audits the proof, edits the audit and then re-reads the audit. Each switch
  loses the acceptance test.
- **Missing files make agents distrust the docs.** When `product.md` points to a
  file that is not there, an agent stops to reconcile the docs instead of
  finishing the slice.

## Recommendation

**Pick one story shape.**

- **A. Sandbox (recommended now).** Keep the agency loop. Remove or clearly
  label planned systems. Fix the two missing narrative files or delete the
  references. Make the chart -> flyby -> land chain the only surface gate, and
  make each debrief exit name the single next action.
- **B. Small campaign (only if Liam wants a plot).** Add one authored arc of
  three chapters (first contract, first discovery, first community build) with
  named clients, two or three scenes and an ending. Use the existing base,
  rocket and event art. Do not revive the deleted systems to carry it.

**For agents, use one status page.** Put every Stage 4 slice in a table with
`shipped`, `partial` or `planned`, one proof and one commit. Do not re-audit a
shipped row. Keep the live scene proof and the code proof separate. Close a
row only when its proof is in the table.

## Current row status after this pass

| Row | Status | Proof |
| --- | --- | --- |
| One scene registry | Shipped | `scene-registry-parity` covers the generated rows; commit `f091f8360` |
| Dev presets out of boot | Shipped | normal routes load without fixture data; commit `f0ed6bc95` |
| One writer / persistence split | Shipped in this slice | chart, flyby, reload, remote row, reset and sign-in checked; typecheck and 55 focused tests pass |
| Chart order | Shipped | Moon uncharted -> satellite scan charts -> flyby enabled -> flyby leaves `chartedAt` unchanged; uncharted Mercury's Program step is Locked with the scan line |
| Location order | Shipped in this slice | `mission-order.ts` is read by the board, planner and launch check; 61 focused tests pass |
| Mining layers merge | Planned | not started |
| Split `product.md` | Planned | not started |
