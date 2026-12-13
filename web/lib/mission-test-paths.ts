type Checkpoint = [label: string, preset: string]
type Path = { region: string; mission: string; steps: Checkpoint[] }
const telescope: Path = { region: 'Earth region', mission: 'Earth-orbit telescope', steps: [['Launch review', 'telescope-fab'], ['Deploy', 'telescope-debrief']] }
const leonids: Path = { region: 'Earth region', mission: 'Leonids near Earth', steps: [['Event board', 'ui-leonids-events'], ['Collect fragments', 'ui-leonids-shower-mining-fresh'], ['Debrief', 'ui-leonids-shower-debrief']] }
export const missionTestPaths: Record<string, Path[]> = {
  'Regular play': [
    { region: 'Earth region', mission: 'Eros mining contract', steps: [['Prepare', 'm1-fab'], ['Extract', 'm1-mining'], ['Debrief', 'm1-debrief']] },
    telescope,
    { region: 'Asteroid belt', mission: 'Bennu to Vesta delivery', steps: [['Prepare', 'transport-fab'], ['Load at Bennu', 'transport-mining'], ['Rover drop-off', 'transport-delivery'], ['Timed drop-off', 'transport-delivery-timed'], ['Debrief', 'transport-debrief']] },
  ],
  'Special event': [leonids, { region: 'Earth region', mission: 'Orionids near Earth', steps: [['Event board', 'ui-orionids-ready'], ['Collect fragments', 'ui-orionids-shower-mining-fresh'], ['Debrief', 'ui-orionids-shower-debrief']] }],
}
