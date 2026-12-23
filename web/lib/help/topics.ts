import type { Screen } from '@/lib/game-types'

/** One card in the help sheet. Body text renders at 14px or larger. */
export interface HelpCard {
  title: string
  body: string
  /** Optional illustration, a path under /public. */
  image?: { src: string; alt: string }
}

/** One step of the optional "Show me" run. Targets are `data-coach-target` ids. */
export interface HelpCoachStep {
  id: string
  /** Controls lit up for this step. */
  targets: readonly string[]
  /** The control the hint bubble points at. */
  anchor: string
  hint: string
  /** The step also ends when the screen reports this action id. */
  completeOn?: string
}

export interface HelpTopic {
  id: string
  title: string
  /** 2 to 4 cards. */
  cards: readonly HelpCard[]
  /** Present when the screen offers a "Show me" run. */
  coach?: readonly HelpCoachStep[]
}

export const MIN_HELP_CARDS = 2
export const MAX_HELP_CARDS = 4

/**
 * Help content keyed by game screen. A screen with no entry shows no "?".
 * Other screens add their topic here (sibling stories). Nothing opens
 * unprompted: a topic only shows when the player taps the "?".
 */
const LAUNCH_HELP: HelpTopic = {
  id: 'launch',
  title: 'Launch review',
  cards: [
    { title: 'Map and destination', body: 'The map shows where each body sits. Lit bodies are in reach of this rocket. Tap one to pick it, or use the arrows. Check the minerals and the distance before you commit.' },
    { title: 'Rocket and cargo', body: 'Each rocket class has its own cargo space and range. Pick one that carries the cargo this run needs and reaches the body. A contract shows its payout, so compare it with what the rocket costs.' },
    { title: 'Fit checks', body: 'Clearance reads ALL PARAMETERS PASS when the rocket, fuel and cargo fit the trip. If it says BUILD HOLD, the line under it names what is missing. Change the rocket or the target to clear it.' },
    { title: 'What Launch commits', body: 'Prepare rolls the rocket from the Workshop to the pad and spends its build cost. LAUNCH then starts the flight. A Exploration haul and a client contract both leave from here.' },
  ],
}

export const HELP_TOPICS: Partial<Record<Screen, HelpTopic>> = {
  hub: {
    id: 'base',
    title: 'Between flights',
    cards: [
      { title: 'Home of the program', body: 'You stand here between flights. Buildings and the launch tower are on this ground. After training, you do not need a client contract to keep playing.' },
      { title: 'Exploration or a contract', body: 'Open the launch tower. Launch your own instrument, scan a body, or mine for yourself. Available Contracts is the other branch from the same pad.' },
      { title: 'Ops list', body: 'Buildings on the ground open their own work. The dock switches operation, opens Build, or opens Hub.' },
    ],
  },
  targets: LAUNCH_HELP,
  'rocket-buy': LAUNCH_HELP,
  fab: LAUNCH_HELP,
  missions: {
    id: 'contracts',
    title: 'Contracts',
    cards: [
      { title: 'Client or your own work', body: 'This board is client work. A contract pays a set amount and may be locked until you meet its requirement. Skip it and fly your own mission from the pad.' },
      { title: 'Payout and bonus', body: 'The payout is paid on delivery. A client bonus is extra, and only if the card lists one and you meet its terms. Misses cost the bonus, not the base payout.' },
      { title: 'Prepare, then launch', body: 'Accept and prepare opens the launch review. The rocket stands in the Workshop, then rolls to the pad when you confirm.' },
    ],
  },
  mining: {
    id: 'mining',
    title: 'Mining operations',
    cards: [
      { title: 'Hit the requested ore', body: 'The first rocks in the seam are the mineral this run asked for. Fire when one sits under the ship.' },
      { title: 'Charges and cargo stay', body: 'Shots spend laser charges. Leaving or reloading keeps the cargo and the charges you have left. Recharge spends francs.' },
      { title: 'Bring it home', body: 'Return when you are ready on a Exploration haul. A client order waits until the requested ore is in the hold.' },
    ],
    coach: [
      { id: 'laser', targets: ['mining-fire-laser'], anchor: 'mining-fire-laser', hint: 'Wait for a coloured seam to pass the fixed laser line, then fire.', completeOn: 'fire' },
    ],
  },
  debrief: {
    id: 'debrief',
    title: 'After the haul',
    cards: [
      { title: 'The haul is home', body: 'Debrief pays the run and puts ore in your Surface Silo, or sells it if that was the plan.' },
      { title: 'Next is the ground', body: 'Collect, then you are back on the ground. Spend the francs and ore on a build, or launch again. A new contract is optional.' },
    ],
  },
  'tess-discovery': {
    id: 'planet-hunters',
    title: 'Planet Hunters',
    cards: [
      { title: 'Launch from an outpost', body: 'Build your first outpost, then use the next-step action at Base (or Mission Board Storylines) to launch PH-1 into Earth orbit. Once it is in orbit, point the telescope at a sky sector and classify a real light curve.' },
      { title: 'Mark a dip', body: 'Press and drag across the brightness plot to mark a dip, or focus the plot and use the arrow keys to move the cursor and Enter to start and finish a mark.' },
      { title: 'Your answer is one signal', body: 'Possible planet needs at least one marked dip. No transit and Unsure work without marks. A candidate is not a confirmed exoplanet.' },
      { title: 'Practice and records', body: 'Live observations come from the shared TESS review pool and need a signed-in account. If none are open or you are not signed in, use the clearly labelled practice curve: it is simulated and never earns science credit. My classifications keeps every previous verdict and shows whether the shared pipeline accepted it.' },
    ],
  },
  hangar: {
    id: 'hangar',
    title: 'Hangar',
    cards: [
      { title: 'Parts and builds', body: 'Pick a part to see what it changes. Stat changes show next to the part. Build cost is the francs it takes to fit it.' },
      { title: 'Staged vehicles', body: 'Assemble a staged vehicle here, then transfer it to the pad. Parts you have not unlocked stay greyed.' },
    ],
  },
  flight: {
    id: 'transit',
    title: 'In flight',
    cards: [
      { title: 'The trip takes real time', body: 'The rocket flies on its own. The timer and the line show how far along it is. You can leave the screen and come back, the flight keeps going.' },
      { title: 'Boost and resume', body: 'Boost skips ahead on the trip. If you close the game mid flight, the same run is waiting when you return.' },
    ],
  },
  landing: {
    id: 'landing',
    title: 'Landing and ascent',
    cards: [
      { title: 'Descent and ascent', body: 'The rocket lands, and later lifts off again. Each has its own timer. Continue unlocks when the timer finishes.' },
      { title: 'Nothing to steer', body: 'The landing is automatic. Wait for it, then carry on to the work on the ground.' },
    ],
  },
  delivery: {
    id: 'delivery',
    title: 'Cargo transfer',
    cards: [
      { title: 'Hand over the cargo', body: 'The cargo goes to the client at this body. Start the unload and wait for the timer. Pay arrives when the whole order is delivered.' },
      { title: 'What the client wants', body: 'The order says how much of which ore the client needs. Bring all of it so the full payout lands.' },
    ],
  },
}

export function getHelpTopic(screen: Screen): HelpTopic | null {
  return HELP_TOPICS[screen] ?? null
}
