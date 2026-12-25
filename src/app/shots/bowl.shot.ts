import '@/ui/fonts';
import { makeBowl } from '@/gen/momentum';
import { flight } from '@/render/momentum/shots/fly';
import { map, type momentum } from '@/sim';

const bowl = makeBowl();
const furnace = makeBowl('furnace');
type Vec = [x: number, y: number, z: number];

/** At a place as the bowl counts them, from the middle of its star: across the way in, along it, and over the plane. */
const at = (from: Vec, to: Vec, speed: number, charge: number, leg = bowl) => ({
  ...{ leg, seconds: 1, camera: 'free' as const, lock: charge < map.asksOf(leg) ? 0 : -1 },
  pose: (s: momentum.FlightState) => {
    const { normal: n, x, y, z } = leg.whirlpool;
    const turned = ([across, along, high]: Vec): Vec => [
      across,
      -n[2] * along + n[1] * high,
      n[1] * along + n[2] * high,
    ];
    const [a, b] = [turned(from), turned(to)];
    const way = b.map((v, i) => v - a[i]!);
    const nose = way.map((v) => v / Math.hypot(...way)) as momentum.Dir;
    // The roof is as near to the normal as it can be, and the right side by the left hand.
    const lean = nose[0] * n[0] + nose[1] * n[1] + nose[2] * n[2];
    const roof = n.map((v, i) => v - lean * nose[i]!);
    const up = roof.map((v) => v / Math.hypot(...roof)) as momentum.Dir;
    const right: momentum.Dir = [
      up[1] * nose[2] - up[2] * nose[1],
      up[2] * nose[0] - up[0] * nose[2],
      up[0] * nose[1] - up[1] * nose[0],
    ];
    const [vx, vy, vz] = nose.map((v) => v * speed);
    Object.assign(s, { x: x + a[0], y: y + a[1], z: z + a[2], vx, vy, vz });
    Object.assign(s, { nose, up, right, charge });
    if (charge >= map.asksOf(leg)) s.gateTaken.fill(1);
  },
});

export default [
  flight('bowl-start', { leg: bowl, seconds: 0.6, lock: 0 }),
  flight('bowl-over', at([-310, -900, 98], [-300, 0, 0], 600, 0.1)),
  flight('bowl-drop', at([-305, -480, 48], [-300, 0, 0], 600, 0.2)),
  flight('bowl-plane', at([-300, -60, 0], [-300, 200, 0], 600, 0.4)),
  // Where the caps hide behind the limb, and where they show.
  flight('furnace-low', at([-275, 0, 0], [-275, 200, 0], 600, 0.4, furnace)),
  flight('furnace-high', at([-370, 0, 0], [-340, 200, 0], 600, 0.4, furnace)),
  flight('furnace-under', at([-200, -200, 0], [-60, 0, 180], 600, 0.4, furnace)),
  flight('furnace-rise', at([-215, -215, 0], [-60, 0, 180], 600, 0.4, furnace)),
  flight('furnace-start', { leg: furnace, seconds: 0.6, lock: 0 }),
  flight('bowl-out', at([200, 330, 25], [1250, 400, 200], 600, 3)),
];
