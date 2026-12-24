import '@/ui/fonts';
import { makeOpenSpace, makeStraight } from '@/gen/momentum';
import { flight } from '@/render/momentum/shots/fly';
import type { momentum } from '@/sim';

const leg = makeStraight();

/** Just past a ring of the straight, at full speed. */
const past = (ring: number) => ({
  ...{ leg, seconds: 1, camera: 'free' as const, lock: ring + 1 },
  pose: (s: momentum.FlightState) => {
    const { x, y, z, normal: nose } = leg.gates[ring]!;
    const flat = Math.hypot(nose[0], nose[2]);
    const right: momentum.Dir = [nose[2] / flat, 0, -nose[0] / flat];
    const up: momentum.Dir = [
      nose[1] * right[2],
      nose[2] * right[0] - nose[0] * right[2],
      -nose[1] * right[0],
    ];
    const [vx, vy, vz] = nose.map((v) => v * 600);
    Object.assign(s, { x, y, z, vx, vy, vz, nose, up, right });
    s.gateTaken.fill(1, 0, ring + 1);
  },
});

export default [
  flight('straight-start', { leg, seconds: 1.5, lock: 0 }),
  flight('straight-fast', past(1)),
  flight('straight-late', past(3)),
  flight('open-space-start', { leg: makeOpenSpace(), seconds: 0.5, camera: 'free' }),
];
