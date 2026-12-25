import type { AsteroidVisual, HazardSpec, PlanetVisual, StationVisual } from '@/contracts';
import type { ArchetypeId } from '@/contracts/galaxy';
import type { FieldSpec } from '@/contracts/system';
import type { Answers, Checks, Course, Picture, Thing } from './types';

/** The slingshot game in 2D and its flight, which are kept aside. What it draws can still be used. */

const EARLIER = ['earlier'] as const;
const LIGHT = 'never: Light makes no sound.';
const HIT = 'part: Each cause of damage has its own crunch.';
const BODY: Answers = {
  blocks: 'yes: The ship bounces off and is damaged.',
  pulls: 'yes: Where its system says so. The ship can also be tethered to it.',
  shines: 'never: It has no light of its own.',
  carries: 'part: Some give fuel or scrap to a ship that passes close by.',
  sounds: 'part: The hum of a ship on its tether.',
  touched: { rule: 'yes: The ship bounces off.', look: 'no: It shows no mark.', sound: HIT },
  broken: 'no: Nothing breaks it.',
  moved: 'no: It keeps to its orbit.',
  heated: 'no: It never glows or melts.',
  entered: 'no: A ship bounces off.',
  lit: {
    rule: 'never: Light does nothing to a ship in this game.',
    look: 'yes: By every star of its system, in the colour of that star.',
    sound: LIGHT,
  },
};

const FROM_ABOVE = 'never: That map is seen from above, always as far away.';
/** What the 2D map shows. */
const MAPPED: Checks = {
  afar: FROM_ABOVE,
  near: FROM_ABOVE,
  card: 'part: The codex tells of its kind of system, and not of the thing itself.',
  physics: 'no: The rulebook is written for the race.',
  flight: 'never: The flight lead judges the race. This game is kept aside.',
};
const PASSED: Checks = {
  ...MAPPED,
  afar: 'part: Small, and hard to tell from the sky.',
  near: 'yes: It goes by in one piece, with its light and its shade.',
};

type PlanetClass = PlanetVisual['class'];
const PLANETS: Readonly<Record<PlanetClass, [name: string, about: string]>> = {
  rocky: ['Rocky planet', 'Craters and ranges.'],
  lava: ['Lava planet', 'A dark crust over glowing rock.'],
  desert: ['Desert planet', 'Dunes and dust.'],
  ocean: ['Ocean planet', 'Water and cloud.'],
  terran: ['Living planet', 'Sea, land, ice, and lights of cities at night.'],
  ice: ['Ice planet', 'Pale ice with cracks.'],
  gasGiant: ['Gas giant', 'Bands and storms.'],
  iceGiant: ['Ice giant', 'Smooth and blue.'],
};

type StationStyle = StationVisual['style'];
const STATIONS: Readonly<Record<StationStyle, [name: string, about: string, file: string]>> = {
  diner: ['The Diner', 'The restaurant at the centre of the Milky Way.', 'diner'],
  kiosk: ['Snack kiosk', 'A shop on the way.', 'kiosk'],
  beacon: ['Navigation buoy', 'A striped float with a turning lamp.', 'beacon'],
};

type HazardKind = HazardSpec['kind'] | FieldSpec['kind'];
const HAZARDS: Readonly<Record<HazardKind, [name: string, about: string, does: string]>> = {
  beam: ['Beam of a pulsar', 'It sweeps round and stuns a ship.', 'Damage and a stun.'],
  flare: ['Flare', 'A front of fire that a star throws out.', 'Damage.'],
  belt: ['Belt of rocks', 'Rocks on their orbits round a star.', 'Damage.'],
  shell: ['Shell of a nova', 'A front that spreads through the system.', 'Heat and a kick.'],
  jet: ['Jet', 'A stream of gas from a black hole.', 'Speed and heat.'],
  gravity: ['Well of gravity', 'Where a heavy body bends the way.', 'A pull.'],
  wind: ['Wind of a star', 'It blows a ship outward.', 'A push.'],
  drag: ['Slowing gas', 'A disc of gas that holds a ship back.', 'Drag.'],
  gwave: ['Ripples of gravity', 'From two black holes that close in.', 'A push to and fro.'],
};

/** Where the still of one is not called after it. */
const DANGER_STILLS: Partial<Record<HazardKind, string>> = {
  ...{ flare: 'flare-front', gravity: 'blackhole-zones', wind: 'wind-drag', drag: 'wind-drag' },
};

const DANGER: Answers = {
  blocks: 'never: It is not solid.',
  pulls: 'never: It is not a body.',
  shines: 'no: It glows, but its glow falls on nothing.',
  carries: 'never: It is a danger.',
  sounds: 'no: It is silent until it strikes.',
  touched: {
    rule: 'yes: It does to the ship what it says.',
    look: 'no: It shows no trace of the ship.',
    sound: 'yes: Each cause of damage has its own.',
  },
  broken: 'no: Nothing stops it.',
  moved: 'no: Nothing turns it aside.',
  heated: 'no: Its heat is fixed.',
  entered: 'yes: A ship can fly through it, at a price.',
  lit: 'never: It gives its own light.',
};

const T = 'render/transit';
const C = 'render/cruise';
const tint: AsteroidVisual['type'] = 'asteroid';

export const EARLIER_THINGS: readonly Thing[] = [
  ...(Object.entries(PLANETS) as [PlanetClass, [string, string]][]).map(
    ([id, [name, about]]): Thing => ({
      ...{ id: `sling-planet/${id}`, kind: 'world', name, about, places: EARLIER },
      files: ['render/bodies/planet/'],
      still: 'planet-classes',
      variety: 'yes: Several sets of colours, a seed, rings, tilt and air.',
      checks: MAPPED,
      answers: BODY,
    }),
  ),
  ...(Object.entries(STATIONS) as [StationStyle, [string, string, string]][]).map(
    ([id, [name, about, file]]): Thing => ({
      ...{ id: `sling-station/${id}`, kind: 'prop', name, about, places: EARLIER },
      files: [`render/bodies/station/${file}.ts`, 'render/bodies/station/'],
      still: `station-${id}${id === 'beacon' ? '' : '-close'}`,
      variety: 'no: There is one.',
      checks: MAPPED,
      answers: {
        ...BODY,
        blocks: 'no: A ship flies through it.',
        pulls: 'part: The ship can be tethered to it.',
        shines: 'part: Its lamps light its own walls.',
        touched: 'no: A ship flies through it.',
        entered: {
          rule: 'yes: A ship can dock.',
          look: 'part: The camera shows the docking, and no door opens.',
          sound: 'yes: A chime while it docks, and one at the end.',
        },
      },
    }),
  ),
  {
    ...{ id: `sling-body/${tint}`, kind: 'prop', name: 'Asteroid', places: EARLIER },
    about: 'A large rock of its own shape that tumbles. It is the most detailed rock there is.',
    files: ['render/bodies/asteroid/'],
    still: 'rock-single',
    variety: 'yes: A seed gives each its own shape.',
    checks: MAPPED,
    answers: {
      ...BODY,
      broken: {
        rule: 'part: Only the rocks of a belt break.',
        look: 'yes: It bursts into pieces with dust that trails behind them.',
        sound: 'part: The crunch of the damage.',
      },
    },
  },
  {
    ...{
      id: 'sling-body/star',
      kind: 'star',
      name: 'Stars of the slingshot game',
      places: EARLIER,
    },
    about: 'Dwarfs to supergiants, painted by their heat, with spots, arches of fire and a corona.',
    files: ['render/bodies/star/'],
    still: 'star-lineup',
    variety: 'yes: Six kinds, any heat, size, activity and seed.',
    checks: MAPPED,
    answers: {
      ...BODY,
      shines: 'yes: It lights the planets and the ship.',
      carries: 'part: Its wind pushes, and a ship can scoop fuel from it.',
      heated: 'no: Its heat is fixed.',
      lit: 'never: Its own light drowns any other.',
      touched: { rule: 'yes: The ship is burnt.', look: 'no: It shows no mark.', sound: HIT },
    },
  },
  {
    ...{
      id: 'sling-body/neutron-star',
      kind: 'star',
      name: 'Pulsars and magnetars of the slingshot game',
      places: EARLIER,
    },
    about: 'A bright point with field lines, beams and bursts.',
    files: ['render/bodies/neutronstar/'],
    still: 'ns-beams-3d',
    variety: 'part: With or without beams, as a magnetar, and a seed.',
    checks: MAPPED,
    answers: {
      ...BODY,
      shines: 'yes: It lights the planets and the ship.',
      carries: 'part: Its spin speeds up a ship on its tether.',
      lit: 'never: Its own light drowns any other.',
    },
  },
  {
    ...{
      id: 'sling-body/black-hole',
      kind: 'star',
      name: 'Black holes of the slingshot game',
      places: EARLIER,
    },
    about: 'A hole that bends the sky, with its disc of gas and jets.',
    files: ['render/bodies/blackhole/'],
    still: 'bh-inclined-80',
    variety: 'yes: Any size, disc, heat, spin and jets.',
    checks: MAPPED,
    answers: {
      ...BODY,
      blocks: 'no: It swallows a ship, and the run ends.',
      shines: 'yes: The gas round it lights the ship.',
      carries: 'part: Its spin speeds up a ship on its tether.',
      touched: {
        rule: 'yes: The run ends.',
        look: 'part: The camera follows the ship down. The hole does not change.',
        sound: 'yes: A fall of its own.',
      },
      broken: 'never: Nothing destroys a black hole. It swallows what is shot at it, and grows.',
      entered: {
        rule: 'yes: Crossing the horizon ends the run.',
        look: 'yes: The camera follows the ship down.',
        sound: 'yes: A fall of its own.',
      },
      lit: 'never: It bends the light behind it instead.',
    },
  },
  ...(Object.entries(HAZARDS) as [HazardKind, [string, string, string]][]).map(
    ([id, [name, about, does]]): Thing => ({
      ...{ id: `sling-danger/${id}`, kind: 'danger', name, about, places: EARLIER },
      files: [`${T}/hazards/`],
      still: `hazard-${DANGER_STILLS[id] ?? id}`,
      variety: 'yes: Any place, size, strength and time.',
      checks: MAPPED,
      answers: {
        ...DANGER,
        carries: `yes: ${does}`,
        ...(id === 'belt' && {
          blocks: 'yes: Its rocks stop a ship.',
          broken: {
            rule: 'yes: A rock breaks when the ship hits it.',
            look: 'yes: It bursts into pieces.',
            sound: 'part: The crunch of the damage.',
          },
          lit: BODY.lit,
        }),
      },
    }),
  ),
  {
    ...{ id: 'sling-flight/rogue', kind: 'world', name: 'Bodies without a star', places: EARLIER },
    about: 'Planets, brown dwarfs and neutron stars adrift between the systems.',
    files: [`${C}/rogues.ts`],
    still: 'scene-cruise-flyby',
    variety: 'part: Three kinds at any size.',
    checks: PASSED,
    answers: {
      ...BODY,
      pulls: 'part: Passing close by gives speed. It bends nobody’s way.',
      sounds: 'part: A whoosh for a close pass.',
      lit: { rule: 'never: No star is near.', look: 'part: From one fixed side.', sound: LIGHT },
    },
  },
  {
    ...{
      id: 'sling-flight/debris',
      kind: 'prop',
      name: 'Wrecks, rocks, pods and scrap',
      places: EARLIER,
    },
    about: 'A drifting hulk, plain rocks, delivery pods and metal scrap.',
    files: [`${C}/solids.ts`, `${C}/landmarks.ts`],
    still: 'scene-cruise-debris',
    variety: 'part: One shape of each.',
    checks: PASSED,
    answers: {
      ...BODY,
      pulls: 'never: They are far too light.',
      carries: 'yes: Pods give snacks and scrap buys upgrades.',
      sounds: 'yes: Each pickup has its own.',
      broken: {
        rule: 'part: Loose rock breaks when the ship dodges into it. The hulk never does.',
        look: 'yes: It bursts into pieces.',
        sound: 'yes: Its own crash.',
      },
      lit: { rule: 'never: No star is near.', look: 'part: From one fixed side.', sound: LIGHT },
    },
  },
  {
    ...{ id: 'sling-flight/clouds', kind: 'gas', name: 'Dust and dark clouds', places: EARLIER },
    about: 'Dust heats a fast ship, and dark clouds slow it.',
    files: [`${C}/clouds.ts`, `${C}/puffTexture.ts`],
    still: 'scene-cruise-dust',
    variety: 'part: Two kinds at any size.',
    checks: {
      ...PASSED,
      afar: 'yes: A dark or golden cloud across the way.',
      near: 'part: Soft smears of colour, with nothing small in them.',
    },
    answers: {
      ...DANGER,
      carries: 'yes: Heat or drag.',
      touched: 'never: It is not solid. See "Entered".',
      broken: 'no: It cannot be blown away.',
      lit: 'no: No light falls on it.',
    },
  },
];

const picture = (
  kind: Picture['kind'],
  id: string,
  name: string,
  about: string,
  files: readonly string[],
  still?: string,
): Picture => ({
  ...{ id: `${kind}/sling-${id}`, kind, name, about, files, places: EARLIER },
  ...(still && { still }),
  variety: 'no: There is one.',
});

export const EARLIER_PICTURES: readonly Picture[] = [
  {
    ...picture(
      'sky',
      'backdrop',
      'Painted skies of the 2D map',
      'Marbled gas in brush strokes, with a subject of its own.',
      [`${T}/backdrop/`],
      'backdrop-features',
    ),
    variety: 'yes: Eight kinds of place in eight palettes, and a seed.',
  },
  picture(
    'sky',
    'flight',
    'First sky of the 3D flight',
    'The simple sky and stars from before the Milky Way was built.',
    [`${C}/sky.ts`, `${C}/stars.ts`, `${C}/gas.ts`],
    'sky-stars-only',
  ),
  picture(
    'sign',
    'marks',
    'Marks of the 2D map',
    'Orbits, rings, the tether, arrows and numbers.',
    [`${T}/marks.ts`, `${T}/overlay/`, `${T}/power.ts`, `${T}/swing.ts`],
    'scene-transit-prehold',
  ),
  picture(
    'sign',
    'flight-marks',
    'Marks of the older 3D flight',
    'Rings, reticles, the inset and icons.',
    [`${C}/nav.ts`, `${C}/marks.ts`],
    'scene-cruise-rings',
  ),
  picture('effect', 'map', 'Effects of the 2D map', 'Bursts, flashes and the ship’s shade.', [
    `${T}/effects.ts`,
    `${T}/shipShade.ts`,
  ]),
  picture('effect', 'flight', 'Effects of the older 3D flight', 'Pickups, boosts and hits.', [
    `${C}/effects.ts`,
    `${C}/rig.ts`,
  ]),
  picture(
    'effect',
    'transitions',
    'From the map into the flight',
    'The camera swoops from the 2D map into 3D and back.',
    ['render/transitions/'],
    'tr-depart-50',
  ),
  picture(
    'effect',
    'wreck',
    'The saucer in pieces',
    'Pieces of hull, a fireball, and the dome with the crew still in it.',
    ['render/transitions/wreck.ts'],
    'cine-destroyed',
  ),
];

/** The kinds of star system that its generator makes. */
const SYSTEMS: Readonly<Record<ArchetypeId, string>> = {
  sunlike: 'Star like the Sun',
  redDwarf: 'Red dwarf and its close planets',
  hotJupiter: 'Giant planet that skims its star',
  brownDwarf: 'Brown dwarf',
  binary: 'Two stars',
  triple: 'Three stars',
  redGiant: 'Red giant',
  blueGiant: 'Blue giant',
  whiteDwarf: 'White dwarf and its debris',
  protoDisk: 'Young star in its disc',
  supernovaRemnant: 'What a supernova left',
  pulsar: 'Pulsar',
  blackHole: 'Black hole',
  xrayBinary: 'Black hole that feeds on a star',
  binaryBlackHole: 'Two black holes that close in',
  cluster: 'Crowd of stars',
  outpost: 'Rest stop with a kiosk',
  sgrA: 'The centre of the Milky Way',
};
export const EARLIER_MAPS: readonly Course[] = (
  Object.entries(SYSTEMS) as [ArchetypeId, string][]
).map(([id, name]) => ({
  ...{ id: `map/sling-${id}`, kind: 'map', name, places: EARLIER },
  about: 'A kind of system of the 2D slingshot map.',
  files: [`gen/systems/${id}.ts`],
  still: `map-sling-${id}`,
  variety: 'yes: A seed makes another.',
  flight: MAPPED.flight,
}));
