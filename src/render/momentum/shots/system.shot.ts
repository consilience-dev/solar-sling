import { bodies, momentum } from '@/sim';
import type { LegSystem } from '../landmark-system';
import { flight } from './fly';

type Vec = readonly [x: number, y: number, z: number];

const AT = { x: 0, y: 0, z: 3000 };

/** A course with nothing but a system on it, seen from one place to another, both from its middle and in cu. */
const past = (system: bodies.BodySystem, from: Vec, to: Vec, speed = 300, t = 0) => {
  const { rocks, pulls } = bodies.effectsOf(system, { at: AT });
  const leg = {
    ...momentum.makeLeg(3),
    ...{ wisps: [], orbs: [], gates: [], rocks, pulls, isSafe: true },
    destination: { x: 0, y: 0, z: 9000, radius: 90, name: 'Gate' },
    system: { system, at: AT, firstRock: 0 } satisfies LegSystem,
  };
  return {
    ...{ leg, seconds: 0.5, camera: 'free' as const },
    pose: (s: momentum.FlightState) => {
      const way = to.map((v, i) => v - from[i]!);
      const nose = way.map((v) => v / Math.hypot(...way)) as momentum.Dir;
      const flat = Math.hypot(nose[0], nose[2]);
      const right: momentum.Dir = [nose[2] / flat, 0, -nose[0] / flat];
      const up: momentum.Dir = [
        nose[1] * right[2] - nose[2] * right[1],
        nose[2] * right[0] - nose[0] * right[2],
        nose[0] * right[1] - nose[1] * right[0],
      ];
      const [vx, vy, vz] = nose.map((v) => v * speed);
      Object.assign(s, { x: AT.x + from[0], y: AT.y + from[1], z: AT.z + from[2] });
      Object.assign(s, { vx, vy, vz, nose, up, right, t: s.t + t });
    },
  };
};

/** What the pilot sees of the systems from `sim/bodies`. */
export default [
  flight('system-dwarfs', past(bodies.whiteDwarfPair(), [0, 1100, -3600], [0, 0, 0])),
  flight('system-dwarfs-between', past(bodies.whiteDwarfPair(), [300, 250, -900], [200, 0, 600])),
  flight('system-holes', past(bodies.blackHolePair(), [0, 1100, -2600], [0, 0, 0])),
];
