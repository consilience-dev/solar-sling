import { type map, momentum } from '@/sim';
import type { Giant } from '../giants';
import { flight, type Take } from './fly';

/** The marks of hits, new and old, on everything that can carry one. */

const slab: momentum.FlightSurface = {
  ...{ x: 0, y: -40, z: 900, normal: [0, 1, 0], along: [0, 0, 1] },
  ...{ length: 1500, width: 260 },
};
const bare = { ...momentum.makeLeg(3), rocks: [], wisps: [], orbs: [] };
const ROCK = { x: 0, y: 0, z: 1200, radius: 220, vx: 0, vy: 0, vz: 0 };

/** Straight into a hull that stands across the way, and thrown back from it. */
const wall: momentum.FlightSurface = {
  ...{ x: 0, y: 0, z: 700, normal: [0, 0, -1], along: [0, 1, 0] },
  ...{ length: 700, width: 700 },
};
const ram = (seconds: number): Take => ({
  ...{ leg: { ...bare, surfaces: [wall] }, camera: 'free', after: { type: 'hit', seconds } },
  pilot: () => ({
    ...{ engine: 'rocket', pitch: 0, yaw: 0, roll: 0, dirX: 0, dirY: 0 },
    ...{ thrust: false, boost: false, dodge: false },
  }),
  start: (s) => Object.assign(s, { y: 6, z: 420, vy: 0, vz: 330 }),
});

/** Hits of three ages and speeds beside each other, seen from close by. */
const AGES = [0.15, 2.5, 25];
const SPEEDS = [420, 300, 160];

const onSlab: Take = {
  ...{ leg: { ...bare, surfaces: [slab] }, seconds: 1.2, camera: 'free' },
  pose: (s) => {
    Object.assign(s, {
      x: 0,
      y: -18,
      z: 500,
      vx: 0,
      vy: 0,
      vz: 90,
      nose: [0, 0, 1],
      up: [0, 1, 0],
    });
    s.scars = AGES.map(
      (age, i): map.Scar => ({
        ...{ surface: 0, x: 26 * (i - 1), y: slab.y, z: 545, out: [0, 1, 0] },
        ...{ t: s.t - age, speed: SPEEDS[i]! },
      }),
    );
  },
};

const onBall = (extra: object, high = 0): Take => ({
  ...{ leg: { ...bare, rocks: [ROCK], ...extra }, seconds: 1.2, camera: 'free' },
  pose: (s) => {
    const z = ROCK.z - ROCK.radius - 45;
    Object.assign(s, { x: 0, y: high, z, vx: 0, vy: 0, vz: 90, nose: [0, 0, 1], up: [0, 1, 0] });
    s.scars = AGES.map((age, i): map.Scar => {
      const [x, y] = [0.12 * (i - 1), 0.12];
      const out: momentum.Dir = [x, y, -Math.sqrt(1 - x * x - y * y)];
      const [ox, oy, oz] = out.map((v) => v * ROCK.radius) as momentum.Dir;
      return { rock: 0, x: ox, y: oy, z: oz, out, t: s.t - age, speed: SPEEDS[i]! };
    });
  },
});
const landmark = (kind: string) => onBall({ landmark: { ...ROCK, kind, rock: 0 } });
const giants: Giant[] = [{ kind: 'rubble', rocks: [0] }];

export default [
  flight('scar-ram', ram(0.4)),
  flight('scar-hull', onSlab),
  flight('scar-rock', onBall({ giants })),
  flight('scar-station', landmark('station')),
  flight('scar-wreck', landmark('wreck')),
];
