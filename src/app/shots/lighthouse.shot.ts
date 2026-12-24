import '@/ui/fonts';
import { makeLighthouse } from '@/gen/momentum';
import { flight } from '@/render/momentum/shots/fly';
import type { momentum } from '@/sim';

const leg = makeLighthouse();
type Vec = [x: number, y: number, z: number];

/** At a place as `makeLighthouse` counts them, from the middle of its star, on the way to another. */
const at = (
  from: Vec,
  to: Vec,
  speed: number,
  charge: number,
  camera: 'ring' | 'free' = 'free',
) => ({
  ...{ leg, seconds: 1, camera, lock: charge < 1 ? 0 : -1 },
  pose: (s: momentum.FlightState) => {
    const { x, y, z } = leg.landmark;
    const way = to.map((v, i) => v - from[i]!);
    const nose = way.map((v) => v / Math.hypot(...way)) as momentum.Dir;
    // Level as seen from the course, and the right side by the left hand.
    const flat = Math.hypot(nose[0], nose[2]);
    const right: momentum.Dir = [nose[2] / flat, 0, -nose[0] / flat];
    const up: momentum.Dir = [
      nose[1] * right[2] - nose[2] * right[1],
      nose[2] * right[0] - nose[0] * right[2],
      nose[0] * right[1] - nose[1] * right[0],
    ];
    const [vx, vy, vz] = nose.map((v) => v * speed);
    Object.assign(s, { x: x + from[0], y: y + from[1], z: z + from[2], vx, vy, vz });
    Object.assign(s, { nose, up, right, charge });
    if (charge >= 1) s.gateTaken.fill(1);
  },
});

export default [
  flight('lighthouse-start', { leg, seconds: 1.5, lock: 0 }),
  flight('lighthouse-near', at([-420, -60, -900], [-100, 60, -300], 350, 0.2)),
  flight('lighthouse-pass', at([-330, 60, -180], [-150, 160, 330], 380, 0.6)),
  flight('lighthouse-over', at([-330, 330, -420], [230, 580, 380], 480, 0.7)),
  flight('lighthouse-far-side', at([-400, 60, 60], [300, 330, 700], 420, 0.9)),
  flight('lighthouse-gate', at([1500, 600, 1130], [2350, 930, 1720], 420, 1, 'ring')),
];
