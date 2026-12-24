import type { GameEventType } from '@/contracts';
import type { Picture, Place } from './types';

/** Everything that is heard. All of it is worked out in the page, and there is not one recording. */

const OLD: readonly Place[] = ['earlier'];
const BOTH: readonly Place[] = ['race', 'crossing', 'earlier'];
const sound = (
  id: string,
  name: string,
  about: string,
  places: readonly Place[] = BOTH,
  files: readonly string[] = ['audio/sfx.ts'],
): Picture => ({
  ...{ id: `sound/${id}`, kind: 'sound', name, about, places, files },
  variety: 'part: Its pitch or strength follows what happens.',
});

/** One for each event of the game, or null for one that is not heard. */
const EVENTS: Readonly<
  Record<GameEventType, [name: string, about: string, places?: readonly Place[]] | null>
> = {
  tetherEngage: ['Tether catches', 'The line takes hold of a body.', OLD],
  tetherRelease: [
    'Release of a swing',
    'Better swings sound larger. The race opens its gate with it.',
  ],
  tetherOverheat: ['Tether overheats', 'The line burns through.', OLD],
  collision: ['Thud', 'The ship touches a body.', OLD],
  flareWarn: ['Warning of a flare', 'A star is about to throw one.', OLD],
  shellHit: ['Front of a nova', 'It rolls over the ship.', OLD],
  exit: ['Out of a system', 'The ship leaves the map.', OLD],
  dockProgress: ['Docking', 'It climbs while the ship docks.', OLD],
  docked: ['Docked', 'The ship is in.', OLD],
  ringPass: ['Through a ring', 'A chime.'],
  dodge: ['Dodge', 'The field snaps round the hull. The stall sounds the same.'],
  dodgeReset: ['Dodge is ready', 'The charge is back.'],
  demolish: [
    'Rock smashed',
    'A crash for a rock that the ship breaks. The race does not use it yet.',
    OLD,
  ],
  flowStart: ['Flow begins', 'The ship has found its rhythm.', OLD],
  flowEnd: ['Flow ends', 'The rhythm is lost.', OLD],
  ringMiss: ['Ring missed', 'A falling tone.', OLD],
  flyby: ['Close pass', 'A whoosh past a body.', OLD],
  arrive: ['Arrival', 'The ship is there.'],
  pickup: [
    'Pickup',
    'Six kinds, which climb a scale in a row. In the race a broken rock has it too.',
  ],
  scoop: ['Scooping', 'Fuel drawn from a star or a planet.', OLD],
  boost: ['Boost', 'Larger for more speed.'],
  damage: [
    'Damage',
    'Ten causes with a crunch each. The race uses four: metal, small rock, large body and star.',
  ],
  bumper: ['Bumper', 'A hit that does no harm.', OLD],
  heatWarning: ['Too hot', 'An alarm.', OLD],
  stun: ['Stunned', 'The controls are gone for a moment.', OLD],
  fuelEmpty: ['Tank empty', 'The engine coughs.'],
  snacksLow: ['Snacks low', 'The crew is hungry.', OLD],
  death: ['End of the ship', 'Broken, swallowed or starved.'],
};

export const SOUNDS: readonly Picture[] = [
  ...Object.entries(EVENTS).flatMap(([id, words]) => (words ? [sound(id, ...words)] : [])),
  sound('interface', 'Buttons', 'Moving over a button, choosing, going back, buying.', OLD),
  sound('lamp', 'Buoys that go by', 'A tick from the side where each one passes.', ['race']),
  sound('medal', 'Medals', 'A fanfare for each.', OLD),
  sound(
    'hum',
    'Hum, rush and heat',
    'The tether, the engine, speed, a glide, and the sizzle of heat.',
    BOTH,
    ['audio/layers.ts'],
  ),
  sound('heart', 'Heartbeat', 'It quickens when the ship is close to its end.', OLD, [
    'audio/layers.ts',
    'audio/sfx.ts',
  ]),
  sound(
    'crossing',
    'Sound of a crossing',
    'The drive, the cut to silence, breath and clock, and the brake.',
    ['crossing'],
    ['audio/crossing.ts'],
  ),
  {
    ...sound('music', 'Music', 'Composed bar by bar while the game runs.', BOTH, [
      'audio/compose.ts',
      'audio/music.ts',
    ]),
    variety: 'yes: Eight moods, seven arrangements, and a seed.',
  },
  {
    ...sound(
      'voices',
      'Instruments and room',
      'The voices that every sound and the music are made of.',
      BOTH,
      ['audio/synth.ts', 'audio/engine.ts'],
    ),
    kind: 'shared',
  },
];
