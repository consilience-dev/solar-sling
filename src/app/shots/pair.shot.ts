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
  flight('pair-limb', at(5, [-98, 595, -1700], [-250, 500, 400], 600, 0.2)),
  flight('pair-bridge', at(7, [-98, 590, -500], [-500, 300, 500], 600, 0.4)),
  flight('pair-whip', at(8.6, [-200, 580, 620], [-800, 600, 560], 420, 0.7, 'ring')),
  flight('pair-back', at(9.6, [-560, 610, 640], [-1234, 707, 215], 340, 0.9)),
  flight('pair-gate', at(10.6, [-1000, 680, 640], [-1234, 707, 215], 360, 1.1, 'ring')),
];
