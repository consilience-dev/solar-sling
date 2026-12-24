import { momentum } from '@/sim';
import { flight, type Take } from './fly';

const star = { ...{ x: -260, y: 160, z: 2200 }, radius: 240 };
/** A star to gather light from, and a gate that is shut until that is done. */
const leg: momentum.FlightLeg = {
  ...momentum.makeLeg(3),
  ...{ wisps: [], orbs: [] },
  rocks: [
    { ...star, ...{ vx: 0, vy: 0, vz: 0 } },
    { ...{ x: -60, y: 110, z: 1200, radius: 60 }, ...{ vx: 0, vy: 0, vz: 0 } },
  ],
  gates: [{ ...star, ...{ light: { at: 600, rate: 0.03 } } }],
  destination: { ...{ x: 900, y: 0, z: 2300, radius: 90, name: 'Gate' }, ...{ isShut: true } },
  ...{ landmark: { ...star, kind: 'star', look: 'dwarf', rock: 0 } },
};
/** From a place in the leg, along the nose at a point. */
const from = (x: number, y: number, z: number, at: { x: number; y: number; z: number }): Take => ({
  ...{ leg, seconds: 0.5, camera: 'free' },
  pose: (s) => {
    const way = [at.x - x, at.y - y, at.z - z];
    const long = Math.hypot(...way);
    const nose = way.map((v) => v / long) as momentum.Dir;
    const flat = Math.hypot(nose[0], nose[2]);
    const right: momentum.Dir = [nose[2] / flat, 0, -nose[0] / flat];
    const up: momentum.Dir = [
      nose[1] * right[2] - nose[2] * right[1],
      nose[2] * right[0] - nose[0] * right[2],
      nose[0] * right[1] - nose[1] * right[0],
    ].map((v) => v) as momentum.Dir;
    const [vx, vy, vz] = nose.map((v) => 200 * v);
    Object.assign(s, { x, y, z, vx, vy, vz, nose, up, right });
  },
});
const { destination: gate } = leg;
const near = from(gate.x, gate.y, gate.z - 330, gate);

/** The collector, part of the way to a full charge in so much light. */
const gathers = (from: Take, charge: number, light: number, more: Partial<Take> = {}): Take => ({
  ...from,
  ...{ seconds: 1.4, ...more },
  pose: (s) => {
    from.pose!(s);
    Object.assign(s, { charge, light });
  },
});
const pass = from(-560, 190, 1700, { ...star, x: -620, z: 2600 });

export default [
  flight('collector', gathers(pass, 0.55, 0.09)),
  flight('collector-start', gathers(from(0, 0, 100, star), 0.04, 0.003)),
  flight('collector-shade', gathers(pass, 0.3, 0)),
  flight('collector-aside', gathers(pass, 0.8, 0.12, { look: [0.6, 0.4] })),
  flight('dwarf-far', { ...from(0, 0, 100, star) }),
  flight('dwarf-near', { ...from(-260, 480, 1500, star) }),
  flight('dwarf-close', { ...from(-260, 440, 2050, { ...star, y: 440, z: 2600 }) }),
  flight('gate-shut-far', from(gate.x, gate.y, gate.z - 2000, gate)),
  flight('gate-shut', gathers(near, 0.42, 0.02)),
  // The last light is in: half way through the opening.
  flight('gate-opens', {
    ...near,
    pose: (s) => {
      near.pose!(s);
      if (s.seconds > 0.1) s.gateTaken[0] = 1;
    },
  }),
];
