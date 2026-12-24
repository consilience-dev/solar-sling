import '@/ui/fonts';
import { makePair } from '@/gen/momentum';
import { flight } from '@/render/momentum/shots/fly';
import type { momentum } from '@/sim';

const leg = makePair();
type Vec = [x: number, y: number, z: number];

/** At a place as `makePair` counts them, from the middle of the two stars, on the way to another, at a time. */
const at = (
  t: number,
  from: Vec,
  to: Vec,
  speed: number,
  charge: number,
  camera: 'ring' | 'free' = 'free',
) => ({
  ...{ leg, seconds: 1, camera, lock: charge < 1 ? 0 : -1 },
  pose: (s: momentum.FlightState) => {
    const { x, y, z } = leg.system.at;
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
    Object.assign(s, { t, x: x + from[0], y: y + from[1], z: z + from[2], vx, vy, vz });
    Object.assign(s, { nose, up, right, charge });
    if (charge >= 1) s.gateTaken.fill(1);
  },
});

export default [
  flight('pair-start', { leg, seconds: 1.5, lock: 0 }),
  flight('pair-choice', at(3, [780, -40, -900], [300, 40, -100], 450, 0.4)),
  flight('pair-bridge', at(4, [380, 60, -420], [-560, 0, 150], 500, 0.6)),
  flight('pair-dive', at(6, [-330, 20, 60], [-560, 20, 480], 420, 1.4)),
  flight('pair-limb', at(5, [800, 60, -650], [650, 80, 600], 480, 0.7)),
  flight('pair-gate', at(8, [600, 60, 300], [950, 80, 1200], 480, 1.2, 'ring')),
];
