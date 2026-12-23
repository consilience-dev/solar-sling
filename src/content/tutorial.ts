import type { Speaker } from './types';

/** One thing the crew says while teaching. At most 110 characters, so it can be read in flight. */
export interface TutorialLine {
  speaker: Speaker;
  text: string;
}

/** Prompts of the guided first trip, in the order a new player meets them. */
export const LESSON_LINES = {
  coast: {
    speaker: 'pilot',
    text: 'See the planet ahead, with the ring around it? We are going to borrow its speed.',
  },
  grab: { speaker: 'pilot', text: 'Hold to throw the anchor as we cross the ring. Keep holding.' },
  spin: {
    speaker: 'pilot',
    text: 'Keep holding! The line reels in and we spin faster and faster.',
  },
  release: {
    speaker: 'navigator',
    text: 'Let go when we fly the same way the planet moves. That is where the speed is.',
  },
  steer: {
    speaker: 'navigator',
    text: 'You can steer between swings. I will hold the course until you want the wheel.',
  },
  grabLoot: {
    speaker: 'hungry',
    text: 'Ooh, loot around the next planet! Hold to anchor at the ring.',
  },
  reel: {
    speaker: 'pilot',
    text: 'Fly along the loot and grab five pieces. A longer line keeps the spin slow.',
  },
  releaseCore: {
    speaker: 'navigator',
    text: 'Now let go when we fly up, to the centre of the galaxy. That is where the burgers are.',
  },
  medal: {
    speaker: 'navigator',
    text: 'Speed earns the medals up top. Medals are stars, and stars get us a good table.',
  },
  exit: {
    speaker: 'navigator',
    text: 'Leave near a marker on the rim. Each one is a road to the next star.',
  },
  upgrade: {
    speaker: 'hungry',
    text: 'Pick one, it is free! More stars deal more cards.',
  },
  map: {
    speaker: 'navigator',
    text: 'Pick the next stop. More speed on offer usually means more trouble.',
  },
  flightSteer: {
    speaker: 'pilot',
    text: 'Real flying now. Steering is free, so swing the nose at the star with the rings.',
  },
  wisps: { speaker: 'hungry', text: 'Glowing gas ahead! Fly through it to top up the fuel.' },
  dodge: {
    speaker: 'pilot',
    text: 'Try a dodge. It is a free dash sideways, and it smashes loose rock.',
  },
  rings: {
    speaker: 'navigator',
    text: 'Thread the rings. Three clean ones earn us a star.',
  },
  gap: {
    speaker: 'pilot',
    text: 'Rough patch ahead. There is a marked gap in it. Aim for the gap and fly through.',
  },
  arrived: { speaker: 'pilot', text: 'That is all I know. You fly, we eat.' },
} as const satisfies Record<string, TutorialLine>;
export type LessonLineId = keyof typeof LESSON_LINES;

/**
 * What the guide says while the game stands still, each at the moment it first matters. One sentence or two
 * short ones. The names of the keys are added by the interface.
 */
export const GUIDE_LINES = {
  hold: { speaker: 'pilot', text: 'Hold to grab this world.' },
  missed: {
    speaker: 'pilot',
    text: 'Oops, we missed the first world. Let us try again!',
  },
  holdAgain: { speaker: 'pilot', text: 'The line snapped. Never mind: hold on again!' },
  keepHolding: {
    speaker: 'pilot',
    text: 'Keep holding this time. We will tell you when to let go.',
  },
  letGo: { speaker: 'pilot', text: 'Look at our speed climb! Let go now, before the line snaps.' },
  speed: {
    speaker: 'navigator',
    text: 'This is the goal: light speed. The faster we arrive, the better the table.',
  },
  fuel: { speaker: 'navigator', text: 'Blue drops are fuel. Fly through them.' },
  fuelGauge: { speaker: 'navigator', text: 'This is how much we have. Fuel steers.' },
  boost: { speaker: 'pilot', text: 'That is a boost charge. Let us grab it.' },
  boostGauge: { speaker: 'pilot', text: 'Boosts wait here. Each one is a kick of speed.' },
  boostUse: { speaker: 'pilot', text: 'Boost now, on the line! It winds us up faster.' },
  scrap: { speaker: 'navigator', text: 'That is scrap. It is money for parts.' },
  scrapGauge: {
    speaker: 'navigator',
    text: 'We count it here, and spend it at the shops on the way.',
  },
  snacks: { speaker: 'hungry', text: 'Snacks! They mend the hull after a stage. And me.' },
  exotic: {
    speaker: 'navigator',
    text: 'Exotic matter, the rare prize. It buys the strangest parts.',
  },
  hit: {
    speaker: 'pilot',
    text: 'Ouch. Every hit costs a piece of the hull. With none left, the trip is over.',
  },
  steer: { speaker: 'pilot', text: 'Our next stop is behind these rings. Steer through them.' },
  rock: { speaker: 'pilot', text: 'Rock ahead! It costs hull. Dodge it now.' },
  cards: {
    speaker: 'hungry',
    text: 'Pick one, it is free! More stars deal more cards. After that, scrap buys the rest.',
  },
  route: {
    speaker: 'navigator',
    text: 'Where to next? More speed means more danger. Your call.',
  },
  shop: { speaker: 'hungry', text: 'A shop! Scrap buys parts and repairs here.' },
} as const satisfies Record<string, TutorialLine>;
export type GuideLineId = keyof typeof GUIDE_LINES;

/** Short verdicts shown above the prompt. */
export const LESSON_NOTES = {
  now: 'Let go now!',
  good: 'Beautiful! That speed was the planet’s. Now it is ours.',
  goodAgain: 'Straight up the middle. You are a natural.',
  sweptLoot: 'What a haul! And all in one swing.',
  tankFilled: 'Free fuel!',
  missedLoot: 'The loot got away. Time rewound, try again.',
  missedRing: 'We sailed past. Time rewound, try again.',
  tooEarly: 'A little early. Time rewound, try again.',
  tooLate: 'A little late. Time rewound, try again.',
  bump: 'Ouch. Time rewound, that never happened.',
  strayed: 'We drifted off. Time rewound, try again.',
  watch: 'Zib has the controls. Watch this one.',
} as const;
export type LessonNoteId = keyof typeof LESSON_NOTES;

/** Said once each, the first time the thing is in sight. */
export const HINT_LINES = {
  beam: {
    speaker: 'navigator',
    text: 'That lighthouse stuns us and breaks the anchor. Cross just after a beam has passed.',
  },
  flare: {
    speaker: 'navigator',
    text: 'This star spits flares. A bright arc warns you first, so be somewhere else.',
  },
  belt: {
    speaker: 'pilot',
    text: 'Asteroid belt. Each rock costs hull. Aim for a gap and go straight through.',
  },
  shell: {
    speaker: 'navigator',
    text: 'A shock wave is spreading. Riding it outward speeds us up. Meeting it head-on slows us.',
  },
  jet: {
    speaker: 'pilot',
    text: 'See the jet? It throws us along its line and cooks us a little. Worth it, briefly.',
  },
  heat: {
    speaker: 'hungry',
    text: 'It is warm this close to the star. If the heat dial fills up, it costs hull.',
  },
  horizon: {
    speaker: 'navigator',
    text: 'Swing around the black hole as much as you like. Never touch the dark part.',
  },
  spiral: {
    speaker: 'navigator',
    text: 'Inside the inner circle the anchor winds us inward. Let go before the edge.',
  },
  spin: {
    speaker: 'pilot',
    text: 'This one spins. Swing the same way and it speeds us up. The other way, we slow down.',
  },
  kiosk: {
    speaker: 'hungry',
    text: 'A snack kiosk! Anchor to it, hold on, and they will let us shop.',
  },
  dust: {
    speaker: 'navigator',
    text: 'Dust cloud ahead. At our speed dust is hot, so go around it.',
  },
  darkCloud: {
    speaker: 'navigator',
    text: 'That dark cloud is thick enough to slow us down. Steer clear.',
  },
  flyby: {
    speaker: 'pilot',
    text: 'A stray world! Fly through the ring around it for a free push. Mind the middle.',
  },
  demolition: {
    speaker: 'pilot',
    text: 'Loose rock ahead. Dodge into it and we smash it for scrap. Without a dodge it hurts.',
  },
  flow: {
    speaker: 'hungry',
    text: 'We are in the flow. Fly smoothly and loot comes to us from further away.',
  },
  snacks: {
    speaker: 'hungry',
    text: 'Snacks! A fed crew is a handy crew. At the next stop we eat and patch the hull.',
  },
  overheat: {
    speaker: 'pilot',
    text: 'We spun too long and the line burned out. Let go a little sooner next time.',
  },
  finale: {
    speaker: 'navigator',
    text: 'There is the diner. Now we have to slow down: swing against the spin, then dock.',
  },
} as const satisfies Record<string, TutorialLine>;
export type HintId = keyof typeof HINT_LINES;
export const HINT_IDS = Object.keys(HINT_LINES) as HintId[];

/** The line of keys at the first system and the first flight of a run. The key names go in the middle. */
export const KEY_STRIP = {
  transit: [
    { control: 'anchor', before: 'Hold', after: 'to tether' },
    { control: 'boost', before: '', after: 'to boost' },
    { control: 'steer', before: '', after: 'to steer' },
  ],
  cruise: [
    { control: 'flightSteer', before: '', after: 'to steer' },
    { control: 'dodge', before: '', after: 'to dodge' },
    { control: 'boost', before: '', after: 'to boost' },
  ],
} as const;

/** The Flight school screen and the assist options. */
export const SCHOOL = {
  title: 'Flight School',
  intro: 'Practise a lesson again, or look up anything the crew has explained.',
  swing: { title: 'Slingshots', text: 'Hold, spin up, let go, and sweep up the loot.' },
  flight: { title: 'Flying between stars', text: 'Steering, dodging, gaps and rings.' },
  tips: 'Crew notes',
  tipLocked: 'Not met yet',
  assists: 'Flying help',
  toggleTether: { title: 'Tap to anchor', text: 'Press once to hold on, once more to let go.' },
  longPreview: { title: 'Longer path preview', text: 'See further along the way ahead.' },
  slowFirstSling: {
    title: 'Slow first swing',
    text: 'Time slows near the first planet of each system.',
  },
} as const;
