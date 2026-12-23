import { momentum } from '@/sim';
import { flight } from './fly';

const empty = { ...momentum.makeLeg(3), rocks: [], wisps: [], orbs: [] };

/** The free camera looks along the nose, so this is a look round the whole sky. */
const toward = (id: string, x: number, y: number, z: number) =>
  flight(`horizon-${id}`, {
    ...{ leg: empty, seconds: 1.2, camera: 'free' },
    pose: (s) => {
      const long = Math.hypot(x, y, z);
      const flat = Math.hypot(x, z);
      const nose: momentum.Dir = [x / long, y / long, z / long];
      const right: momentum.Dir = [z / flat, 0, -x / flat];
      const up: momentum.Dir = [
        nose[1] * right[2] - nose[2] * right[1],
        nose[2] * right[0] - nose[0] * right[2],
        nose[0] * right[1] - nose[1] * right[0],
      ];
      Object.assign(s, {
        nose,
        right,
        up,
        vx: nose[0] * 160,
        vy: nose[1] * 160,
        vz: nose[2] * 160,
      });
    },
  });

export default [
  toward('ahead', 0, 0, 1),
  toward('oblique', 1, 0, 0.8),
  toward('side', 1, 0, 0),
  toward('behind', 0.3, 0, -1),
  toward('behind-up', -0.3, 0.55, -1),
  toward('side-down', -1, -0.6, -0.2),
];
