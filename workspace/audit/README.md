# Scene and component audit workspace

The playable shell now has three parent scene layouts:

| Parent scene | Child content that belongs here |
| --- | --- |
| `planet-surface` | Earth/Base, structures, construction placement, inventory and location services |
| `solar-system-map` | Inner/outer system map, mission selection, destination choice, scan/orbit/land actions |
| `rocket-travel` | Rocket flight between origin and destination, arrival, mining, delivery and debrief phases |

The screen route list remains as a compatibility layer while panels are audited
and moved into these parent scenes. A route is not intended to imply a separate
layout or persistent first-class navigation item.

## Audit queue

| Existing surface | Disposition |
| --- | --- |
| Mission history / narrative ledger | Fold into a surface-scene journal panel; review duplicate summaries before replacing |
| Mission planner / rocket purchase / fabrication | Fold into the map mission-preparation panel; retain launch and loadout actions |
| Hangar / launchpad / rocket workshop | Fold into the surface construction and fleet panels |
| Surface silo / inventory | Keep inventory attached to a location structure; remove standalone navigation |
| Planet Hunters / scans / probe watch | Audit as mission children inside the map and travel scenes |
| Community research | Retired from cycle/12; keep out of the playable build pending a replacement design |
| Legacy instrument and event routes | Move controls into the relevant location or travel scene when each flow is redesigned |

Before a legacy panel is deleted, move its needed state transitions and save
behavior into the parent scene and preserve the existing route as a redirect or
child-mode deep link.

## Mission authoring

New mission templates live as TSX modules under
`web/components/game/missions/`. Their frontmatter declares the parent scene
types and typed runtime parameters; mission-specific child content is mounted
inside a parent scene. The older shared TOML catalogue remains the current
compiled runtime source during migration and should only be retired after the
authoring compiler and shared mission data have been migrated together.
