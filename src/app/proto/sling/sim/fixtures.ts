/** Two plain systems to build and test against until systems/ has the real ones. */
import type { BodySpec, PickupSpec, SystemSpec } from '@/contracts';
import { atan2 } from '@/core/dmath';
import { fxSunlike } from '@/sim/transit/fixtures';
import type { BodyExtra, ProtoSystem } from '../types';

const LAYOUT = {
  radius: 270,
  /** Middle of each planet, su, in the order of the chain. */
  chain: [
    [-70, -165],
    [-115, -70],
    [-105, 40],
    [-40, 130],
    [40, 185],
  ],
  planet: { radius: 6, minRadius: 12, ringRadius: 34 },
  star: { radius: 22, hot: 40, ringRadius: 70, minRadius: 44 },
  values: { outer: 0.22, star: 0.33 },
  orbRadius: 24,
  /** So slow that a planet stands still. */
  period: 1e7,
  rocks: { count: 9, r: 120, radius: 5, speed: 0.12 },
} as const;

const still = (x: number, y: number) => ({
  a: Math.sqrt(x * x + y * y),
  e: 0,
  argPeri: 0,
  meanAnomaly0: atan2(y, x),
  period: LAYOUT.period,
  dir: 1 as const,
});

/** 0 = a safe home system, anything else the same with a belt, a big orb and a repair orb. */
export function fixtureSystem(index: number): ProtoSystem {
  const home = index === 0;
  const { chain, planet, star, values } = LAYOUT;
  const looks = fxSunlike.bodies;
  const bodies: BodySpec[] = [
    {
      ...looks[0]!,
      radius: star.radius,
      scoop: null,
      heat: { radius: star.hot, rate: 1 },
      anchor: { ringRadius: star.ringRadius, minRadius: star.minRadius },
    },
    ...chain.map(([x, y], i) => ({
      ...looks[i + 1]!,
      id: i + 1,
      radius: planet.radius,
      scoop: null,
      orbit: still(x, y),
      anchor: { ringRadius: planet.ringRadius, minRadius: planet.minRadius },
    })),
  ];
  const extras: BodyExtra[] = [
    { value: values.star, aim: 0 },
    ...chain.map(([x, y], i) => {
      const [nx, ny] = chain[i + 1] ?? [x, y + 1];
      return { value: values.outer, aim: atan2(nx - x, ny - y) };
    }),
  ];
  const orb = (kind: 'boost' | 'hull', body: number, r: number, angle0: number) => ({
    kind,
    amount: 1,
    body,
    r,
    angle0,
    angVel: 0,
  });
  const loot: Omit<PickupSpec, 'id'>[] = [
    orb('boost', 3, 13, 0), // the big one: only a short line reaches it
    ...[1, 2, 4].flatMap((b) => [0, 1, 2].map((k) => orb('boost', b, LAYOUT.orbRadius, k * 0.5))),
    ...(home ? [] : [orb('hull', 0, star.minRadius + 2, 0)]),
  ];
  const { rocks } = LAYOUT;
  const spec: SystemSpec = {
    ...fxSunlike,
    name: home ? 'Home' : 'Test Belt',
    radius: LAYOUT.radius,
    bodies,
    fields: [],
    hazards: home
      ? []
      : [
          {
            kind: 'belt',
            body: 0,
            rRef: rocks.r,
            angVelRef: rocks.speed,
            dir: 1,
            damage: 1,
            rocks: Array.from({ length: rocks.count }, (_, i) => ({
              r: rocks.r - 40,
              angle0: (i * 2 * Math.PI) / rocks.count,
              radius: rocks.radius,
            })),
          },
        ],
    pickups: loot.map((p, id) => ({ ...p, id })),
    exitBearings: [],
  };
  return {
    spec,
    name: spec.name,
    entry: { offset: -20, bearing: -0.35 },
    gate: { bearing: 0.35, half: 0.35, name: home ? 'Test Belt' : 'The next one' },
    bodies: extras,
    bigOrbs: [0],
    safe: home,
  };
}
