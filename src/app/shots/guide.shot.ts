import '@/ui/fonts';
import { makeLighthouse } from '@/gen/momentum';
import { flight } from '@/render/momentum/shots/fly';
import type { momentum } from '@/sim';

const leg = makeLighthouse();

/** On the line of the ship's computer, on the way from one of its places to the next, `above` cu over it. */
const on = (from: number, speed: number, above = 0, charge = 0.1) => ({
  ...{ leg, seconds: 1, camera: 'free' as const, lock: charge < 1 ? 0 : -1 },
  pose: (s: momentum.FlightState) => {
    const [p, q] = [leg.guide[from]!, leg.guide[from + 1]!];
    const way = [q.x - p.x, q.y - p.y, q.z - p.z];
    const nose = way.map((v) => v / Math.hypot(...way)) as momentum.Dir;
    const flat = Math.hypot(nose[0], nose[2]);
    const right: momentum.Dir = [nose[2] / flat, 0, -nose[0] / flat];
    const up: momentum.Dir = [
      nose[1] * right[2] - nose[2] * right[1],
      nose[2] * right[0] - nose[0] * right[2],
      nose[0] * right[1] - nose[1] * right[0],
    ];
    const [vx, vy, vz] = nose.map((v) => v * speed);
    const [x, y, z] = [p.x + up[0] * above, p.y + up[1] * above, p.z + up[2] * above];
    Object.assign(s, { x, y, z, vx, vy, vz, nose, up, right, charge });
    if (charge >= 1) s.gateTaken.fill(1);
  },
});

/** What a pilot sees of the line: at the start, over the bend by the star, and on the last stretch to the gate. */
export default [
  flight('guide-start', on(0, 160)),
  flight('guide-bend', on(3, 200, 60)),
  flight('guide-round', on(6, 200, 40, 0.6)),
  flight('guide-gate', on(10, 260, 30, 1)),
];
