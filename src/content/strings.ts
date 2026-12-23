import type {
  ArchetypeId,
  DamageCause,
  Difficulty,
  GameMode,
  PerkId,
  QualityTier,
  ReasonId,
  RegionId,
  ResourceKind,
  RunLength,
  RunStatus,
  SlingQuality,
  UpgradeId,
} from '@/contracts';
import { REGION_CODEX } from './codex-regions';
import { SYSTEM_CODEX } from './codex-systems';
import type { Speaker } from './types';

/**
 * Every piece of interface text. To translate the game, replace the data files in this folder.
 * `{name}` marks a value filled in by `fill`.
 */

export interface NamedText {
  name: string;
  description: string;
}

/** Replaces `{key}` with `values.key`. An unknown key is left as it is, so mistakes are visible. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in values ? String(values[key]) : whole,
  );
}

const mapTitles = <K extends string>(record: Record<K, { title: string }>): Record<K, string> =>
  Object.fromEntries(
    Object.entries<{ title: string }>(record).map(([id, entry]) => [id, entry.title]),
  ) as Record<K, string>;

/** Short names for the map and HUD. */
export const ARCHETYPE_NAMES: Record<ArchetypeId, string> = mapTitles(SYSTEM_CODEX);
export const REGION_NAMES: Record<RegionId, string> = mapTitles(REGION_CODEX);

export const CREW: Record<Speaker, { name: string; initials: string; role: string; bio: string }> =
  {
    pilot: {
      name: 'Zib',
      initials: 'Z',
      role: 'Pilot',
      bio: 'Never met an orbit too tight. Has met several planets that way.',
    },
    navigator: {
      name: 'Moxa',
      initials: 'M',
      role: 'Navigator',
      bio: 'Knows exactly where you are and exactly whose fault it is.',
    },
    hungry: {
      name: 'Blorp',
      initials: 'B',
      role: 'Head of Snacks',
      bio: 'Guards the food cupboard. The food cupboard would like a different guard.',
    },
  };

export const UI = {
  common: {
    back: 'Back',
    close: 'Close',
    confirm: 'Confirm',
    cancel: 'Cancel',
    continue: 'Continue',
    on: 'On',
    off: 'Off',
    loading: 'Loading',
    boot: 'Warming up the fryers…',
  },
  title: {
    game: 'Solar Sling',
    tagline: 'Three hungry aliens. One galaxy. Last orders at Sagittarius A*.',
    newRun: 'New Run',
    dailyRun: 'Daily Run',
    dailyHint: 'One galaxy a day, the same for everyone.',
    codex: 'Codex',
    settings: 'Settings',
    difficulty: 'Difficulty',
    length: 'Length',
    seed: 'Seed',
    seedHint: 'Leave empty for a surprise',
    start: 'Launch',
  },
  hud: {
    speed: 'Speed',
    gamma: 'Time factor',
    par: 'Par',
    ahead: 'ahead',
    behind: 'behind',
    fuel: 'Fuel',
    snacks: 'Snacks',
    hull: 'Hull',
    boost: 'Boost',
    scrap: 'Scrap',
    exotic: 'Exotic',
    heat: 'Heat',
    tetherHeat: 'Anchor heat',
    gain: 'Release now',
    shipTime: 'Ship time',
    galaxyTime: 'Galaxy time',
    distance: 'To Sgr A*',
    legCost: 'This leg: {rations} rations',
    rings: 'Rings {passed}/{total}',
    score: 'Score',
    years: '{n} years',
    lightYears: '{n} light-years',
  },
  toast: {
    snacksLow: 'Snacks are running low',
    fuelEmpty: 'Out of fuel. You can still anchor.',
    heatWarning: 'Hull is overheating',
    flareWarning: 'Flare coming',
    tetherOverheat: 'Anchor overheated',
    stunned: 'Controls scrambled',
    bumper: 'Bumper took the hit',
    towed: 'Towed back. The tow truck dented the hull.',
    ringMissed: 'Ring missed',
    flyby: 'Close pass',
    docking: 'Docking…',
    docked: 'Docked',
    pickup: '+{amount} {resource}',
  },
  map: {
    title: 'Choose your next stop',
    boost: 'Speed on offer',
    risk: 'Risk',
    loot: 'Good for',
    legLength: '{n} light-years away',
    lifeline: 'Moxa strongly suggests this one',
    choose: 'Set course',
    lane: 'Choose your entry lane',
    port: 'Port',
    centre: 'Centre',
    starboard: 'Starboard',
    unknown: 'Fly more rings to see this system before you enter',
  },
  upgrade: {
    title: 'Pick one',
    /** Heading at a snack kiosk, where several purchases are allowed. */
    kioskTitle: 'Buy what you like',
    kioskLeave: 'Back on the road',
    subtitle: 'All parts previously owned. Some previously orbited.',
    /** Heading when there is only one card. */
    titleSingle: 'For the road',
    level: 'Level {n}',
    maxed: 'Fully upgraded',
    cost: 'Cost',
    free: 'Free',
    tooExpensive: 'Not enough parts',
    skip: 'No, thank you',
    kindUpgrade: 'Upgrade',
    kindPerk: 'Perk',
    kindSupply: 'Supplies',
  },
  codex: {
    title: 'Codex',
    systems: 'Star systems',
    regions: 'Regions',
    concepts: 'How it works',
    realExamples: 'Seen for real',
    howItPlays: 'How it plays',
    licence: 'Where we cheated',
    locked: 'Visit one to fill in this page',
  },
  pause: {
    title: 'Paused',
    resume: 'Resume',
    settings: 'Settings',
    abandon: 'Abandon run',
    abandonConfirm: 'Give up on this run? The crew will pretend to understand.',
    abandonYes: 'Abandon',
    abandonNo: 'Keep flying',
  },
  settings: {
    title: 'Settings',
    graphics: 'Graphics',
    quality: 'Quality',
    painterly: 'Painted look',
    pixelMode: 'Pixel mode',
    bloom: 'Glow',
    exactBeaming: 'Exact physics brightness',
    exactBeamingHint: 'True relativistic brightness. The view behind you gets very dark.',
    comfort: 'Comfort',
    reducedFlashing: 'Reduce flashing',
    shake: 'Screen shake',
    gameSpeed: 'Game speed',
    invertY: 'Invert up and down',
    sound: 'Sound',
    master: 'Master volume',
    music: 'Music',
    sfx: 'Effects',
    controls: 'Controls',
  },
  ending: {
    newRun: 'Fly again',
    sameSeed: 'Same galaxy again',
    title: 'Back to title',
    topSpeed: 'Top speed',
    bestSling: 'Best sling',
    systems: 'Systems visited',
    distanceLeft: 'Distance left',
    snacksLeft: 'Snacks left',
    shipYears: 'Years for the crew',
    galaxyYears: 'Years for everyone else',
    score: 'Score',
    newBest: 'New best',
  },
} as const;

export const QUALITY_NAMES: Record<QualityTier, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  ultra: 'Ultra',
};

/** Screen names, for page headings and screen readers. */
export const MODE_NAMES: Record<GameMode, string> = {
  boot: 'Loading',
  title: 'Title screen',
  map: 'Galaxy map',
  cruise: 'Flight between systems',
  transit: 'Star system',
  upgrade: 'Upgrades',
  finale: 'The galactic centre',
  ending: 'End of the run',
};

type InputDevice = 'keyboard' | 'mouse' | 'gamepad' | 'touch';

/** Control hints for the default bindings (03-transit-spec §15, 04-cruise-spec §7). */
export const CONTROLS: Record<
  'transit' | 'cruise',
  Array<{ action: string; keys: Partial<Record<InputDevice, string>> }>
> = {
  transit: [
    {
      action: 'Anchor (hold)',
      keys: { keyboard: 'Space', mouse: 'Left button', gamepad: 'A', touch: 'Press and hold' },
    },
    { action: 'Steer', keys: { keyboard: 'A / D or ← / →', gamepad: 'Left stick' } },
    { action: 'Boost', keys: { keyboard: 'W, ↑ or Shift', gamepad: 'X or right trigger' } },
  ],
  cruise: [
    {
      action: 'Turn',
      keys: {
        keyboard: 'WASD or arrows',
        mouse: 'Move the pointer',
        gamepad: 'Left stick',
        touch: 'Drag anywhere',
      },
    },
    { action: 'Boost', keys: { keyboard: 'Space', gamepad: 'A' } },
  ],
};

export const RESOURCES: Record<ResourceKind, NamedText> = {
  fuel: { name: 'Fuel', description: 'Burned whenever you steer. Slinging is free.' },
  snacks: {
    name: 'Snacks',
    description: 'Food fixes everything. After each stage, a snack repairs one point of hull.',
  },
  scrap: { name: 'Scrap', description: 'Buys upgrades at kiosks, and a fresh deal of cards.' },
  exotic: {
    name: 'Exotic matter',
    description: 'Rare. Found near very dense objects. Buys the best parts.',
  },
  boost: { name: 'Boost', description: 'One burst of speed. Best fired close to a body.' },
  hull: { name: 'Hull', description: 'How many more mistakes you can make.' },
};

export const UPGRADES: Record<UpgradeId, NamedText> = {
  anchor: { name: 'Longer Anchor', description: 'Grab planets from farther away.' },
  coolant: { name: 'Anchor Coolant', description: 'Swing for longer before the anchor overheats.' },
  thrusters: { name: 'Nimble Thrusters', description: 'Turn faster when steering.' },
  efficiency: { name: 'Fuel Sipper', description: 'Steering burns less fuel.' },
  tank: { name: 'Bigger Tank', description: 'Carry more fuel.' },
  plating: { name: 'Hull Plating', description: 'Survive one more hit.' },
  heatShield: { name: 'Oven Glove', description: 'Heat builds up more slowly.' },
  scoop: { name: 'Wide Scoop', description: 'Collect from farther away and scoop gas faster.' },
  pantry: { name: 'Walk-in Pantry', description: 'Every snack in it is a hull repair for later.' },
  hydroponics: { name: 'Lettuce Garden', description: 'The crew gets through snacks more slowly.' },
  predictor: { name: 'Crystal Bowl', description: 'See farther along your flight path.' },
  injector: {
    name: 'Hot Sauce Injector',
    description: 'Boosts hit harder, above all near a body.',
  },
  deflector: { name: 'Crumb Deflector', description: 'Dust between systems heats you less.' },
};

export interface PerkText extends NamedText {
  id: PerkId;
}

/** One-off perks. Ids and effects follow 07-economy-and-difficulty §4. */
export const PERKS: readonly PerkText[] = [
  {
    id: 'secondBreakfast',
    name: 'Breakfast Again',
    description: 'Two snacks, and each one mends the hull after a system.',
  },
  {
    id: 'bumperCar',
    name: 'Bumper Car',
    description: 'The first crash in each system costs no hull.',
  },
  {
    id: 'magnetBoots',
    name: 'Magnet Boots',
    description: 'Collect things from much farther away.',
  },
  { id: 'coldFusion', name: 'Cold Fusion', description: 'Steering burns less fuel.' },
  { id: 'heatSink', name: 'Kitchen Sink', description: 'Heat builds up more slowly.' },
  {
    id: 'oneMoreLine',
    name: 'Spare Canister',
    description: 'Carry one more boost charge. The first one is included.',
  },
  {
    id: 'scanner',
    name: 'Nosy Scanner',
    description: 'Always see the whole system first and choose where to enter.',
  },
  {
    id: 'leftovers',
    name: 'Leftovers',
    description: 'Once per run, an empty cupboard turns out to hold one more ration.',
  },
  { id: 'tipJar', name: 'Tip Jar', description: 'Leave a system undamaged to earn extra scrap.' },
  { id: 'gourmet', name: 'Gourmet', description: 'Snacks you pick up go further.' },
  {
    id: 'tailwind',
    name: 'Tailwind',
    description: 'Gain a touch of speed every time you enter a system.',
  },
  { id: 'haggler', name: 'Haggler', description: 'Upgrades cost less.' },
  // Perks that change how the ship plays.
  {
    id: 'whipcrack',
    name: 'Whipcrack',
    description: 'Let go at the perfect moment and the line cracks like a whip.',
  },
  {
    id: 'winchMotor',
    name: 'Winch Motor',
    description: 'The line comes in fast. Good reflexes recommended.',
  },
  {
    id: 'flywheel',
    name: 'Flywheel',
    description: 'Winding up gives you more speed, but the line overheats twice as fast.',
  },
  {
    id: 'afterburner',
    name: 'Afterburner',
    description: 'Boost in the middle of a swing to yank yourself in close.',
  },
  {
    id: 'chainLightning',
    name: 'Chain Lightning',
    description: 'Jump from ring to ring without a pause and your combo stays alive.',
  },
  {
    id: 'ricochetPlating',
    name: 'Ricochet Plating',
    description: 'Bounce off a planet on purpose. The first one in each system is free.',
  },
  {
    id: 'solarSail',
    name: 'Solar Sail',
    description: 'Flares and stellar wind carry you forward. Stars still run hot.',
  },
  {
    id: 'gravitySurfer',
    name: 'Gravity Surfer',
    description: 'Skim past a planet without grabbing it. The closer, the better.',
  },
  {
    id: 'longLine',
    name: 'Long Line',
    description: 'Grab from farther out for wide, sweeping swings. The winch takes its time.',
  },
  {
    id: 'coldLine',
    name: 'Cold Line',
    description: 'Hold on for one more lap. Even a short line keeps winding you up.',
  },
  {
    id: 'cometTail',
    name: 'Comet Tail',
    description: 'Fly clean to stay in flow, and pickups from far around come along.',
  },
  {
    id: 'doubleDodge',
    name: 'Double Dodge',
    description: 'Dodge, then dodge again. Change your mind halfway through.',
  },
  {
    id: 'wreckingBall',
    name: 'Wrecking Ball',
    description: 'Dodge into debris on purpose. Every rock you smash makes you faster.',
  },
  {
    id: 'secondHelping',
    name: 'Second Helping',
    description: 'Every snack repairs twice as much hull.',
  },
];

/** Supply cards (`UpgradeCard.kind === 'supply'`). */
export const SUPPLIES: Record<'repair' | 'refuel' | 'rations' | 'tip', NamedText> = {
  repair: { name: 'Patch Kit', description: 'Restores hull. Mostly tape.' },
  refuel: { name: 'Fill Her Up', description: 'Tops up the fuel tank.' },
  rations: {
    name: 'Takeaway Box',
    description: 'Eaten after a system, when there is damage. Do not ask how.',
  },
  tip: { name: 'Pity Tip', description: 'A little free scrap, because you looked sad.' },
};

export const DIFFICULTIES: Record<Difficulty, NamedText> = {
  appetizer: {
    name: 'Appetizer',
    description: 'A tougher ship. Good for a first trip.',
  },
  main: { name: 'Main Course', description: 'The trip as the chef intended.' },
  spicy: {
    name: 'Extra Spicy',
    description: 'A thinner hull. For pilots who lick the plate.',
  },
};

export const RUN_LENGTHS: Record<RunLength | 'short', NamedText> = {
  short: { name: 'Quick Bite', description: 'Three systems, then the Diner.' },
  snack: { name: 'Snack Run', description: 'A short hop with fewer systems.' },
  full: { name: 'Full Course', description: 'The whole way in, arm by arm.' },
};

export const REASONS: Record<ReasonId, NamedText> = {
  hungry: {
    name: 'We Are Hungry',
    description: 'The best burger in the galaxy is in the middle of it.',
  },
  delivery: {
    name: 'Special Delivery',
    description: 'Somebody at the centre ordered from the wrong branch.',
  },
  reservation: {
    name: 'Table for Three',
    description: 'The booking is in the diner’s time zone. Hurry.',
  },
  dateNight: { name: 'Date Night', description: 'Zib has a date. Zib has told everyone.' },
};

export const SLING_QUALITY: Record<SlingQuality, string> = {
  perfect: 'Perfect',
  good: 'Good',
  ok: 'Not bad',
  bad: 'Wrong way',
};

export const DAMAGE_CAUSES: Record<DamageCause, string> = {
  planet: 'Bumped a planet',
  star: 'Touched a star',
  asteroid: 'Hit an asteroid',
  beam: 'Caught by a pulsar beam',
  flare: 'Caught by a flare',
  heat: 'Overheated',
  shell: 'Hit a shock wave',
  dust: 'Burned by dust',
  rogue: 'Hit a rogue planet',
  debris: 'Hit debris',
};

export interface EndingText {
  heading: string;
  /** One is chosen at random. */
  summaries: readonly string[];
  /** What to try next time, or a closing note for a win. */
  hint: string;
}

export const ENDINGS: Record<Exclude<RunStatus, 'active'>, EndingText> = {
  won: {
    heading: 'Order up!',
    summaries: [
      'The Doggy Bag is parked, the table is ready, and Blorp has not spoken in nine minutes.',
      'You crossed half a galaxy for lunch. The fries were worth every light-year.',
      'Zib took the credit, Moxa took the receipt, and Blorp took the last onion ring.',
    ],
    hint: 'Faster next time? The breakfast menu ends early.',
  },
  starved: {
    heading: 'Out of snacks',
    summaries: [
      'The last crumb is gone. The crew climbs into hibernation and dreams of gravy.',
      'The cupboard is bare. A passing freighter offers a lift home and half a biscuit.',
      'So near, so peckish. The diner will keep the grill warm.',
    ],
    hint: 'Speed saves snacks. Sling harder early, and head for systems that offer food.',
  },
  destroyed: {
    heading: 'Ship in pieces',
    summaries: [
      'The crew is safe in the escape pod. The saucer is now a modest asteroid belt.',
      'Everyone got out. The hull got out in several directions.',
      'The Doggy Bag has left its doggy bag. Rescue is on the way, with tape.',
    ],
    hint: 'A wide swing is safer than a tight one. Snacks repair the hull after each stage.',
  },
  swallowed: {
    heading: 'Over the horizon',
    summaries: [
      'You went in. To anyone watching, you are still going in, very slowly and very red.',
      'The black hole was hungrier than Blorp. Nobody thought that was possible.',
      'The good news is that no one can ever tow you. The bad news is the same.',
    ],
    hint: 'Close to a black hole the anchor spirals inward. Let go early.',
  },
  abandoned: {
    heading: 'Turned back',
    summaries: [
      'The crew heads home for toast. It is fine toast. Nobody mentions the burgers.',
      'The diner will still be there tomorrow. It has been there for ages.',
    ],
    hint: 'A new galaxy is one button away.',
  },
};

/** True facts for the loading screen. */
export const LOADING_FACTS: readonly string[] = [
  'Light from the centre of the galaxy takes about 27,000 years to reach Earth.',
  'The Sun takes more than 200 million years to go once around the Milky Way.',
  'About three in every four stars in the Milky Way are red dwarfs.',
  'No red dwarf has ever died of old age. The universe is not old enough yet.',
  'Sagittarius A* has about 4.3 million times the mass of the Sun.',
  'Voyager 2 is the only spacecraft that has visited Uranus and Neptune.',
  'A neutron star packs more mass than the Sun into a ball about 20 km wide.',
  'The fastest known pulsar turns about 716 times every second.',
  'The first planets confirmed beyond the Solar System orbit a dead star.',
  'At half the speed of light, a star beside you appears well in front of you.',
  'At 99.5% of light speed, a ship’s clock runs about ten times slower than a stay-at-home clock.',
  'A black hole pulls no harder from far away than a star of the same mass.',
  'The first gravitational waves ever detected came from black holes over a billion light-years away.',
  'The star Mira trails a tail of gas about 13 light-years long.',
  'A teaspoon of white dwarf would weigh several tonnes.',
  'A cloud near the galactic centre contains a molecule that helps give raspberries their flavour.',
  'The star S2 reaches about 2.6% of light speed as it swings past Sagittarius A*.',
  'Seven planets orbit the star TRAPPIST-1, all closer in than Mercury is to the Sun.',
  'Wreckage from a supernova seen in the year 1054 is still spreading. We call it the Crab Nebula.',
  'Mariner 10 used the gravity of Venus to reach Mercury in 1974.',
];

/** Tutorial prompts, in the order a new player meets them. */
export const TUTORIAL = {
  'tutorial.anchor': 'Hold to anchor to a planet and swing around it.',
  'tutorial.release': 'Let go when you are flying the same way as the planet moves.',
  'tutorial.arrow': 'Green arrow: letting go now makes you faster. Red arrow: slower.',
  'tutorial.steer': 'You can steer between swings, but steering burns fuel.',
  'tutorial.boost': 'Boost while anchored close to a body to get more from each charge.',
  'tutorial.destination': 'Pick your next stop. Check its speed, its risk and what it is good for.',
  'tutorial.rings': 'Fly through the rings for fuel and a better look at the next system.',
  'tutorial.snacks': 'Pick up snacks. After each stage they repair a damaged hull.',
} as const;
export type TutorialKey = keyof typeof TUTORIAL;
