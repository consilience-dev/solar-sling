import { momentum } from '@/sim';
import type { Landing } from '..';
import { placeOn } from '../hulls';
import { flight, type Take } from './fly';

const slab: momentum.FlightSurface = {
  ...{ x: 0, y: -40, z: 900, normal: [0, 1, 0], along: [0, 0, 1] },
  ...{ length: 1500, width: 260 },
};
/** A trough whose hollow turns a ship from ahead to straight up. */
const trough: momentum.FlightSurface = {
  ...{ x: 0, y: -40, z: 700, normal: [0, 1, 0], along: [0, 0, 1] },
  ...{ length: 900, width: 240, bend: -300 },
};
const course = (...surfaces: momentum.FlightSurface[]): momentum.FlightLeg => ({
  ...momentum.makeLeg(3),
  ...{ rocks: [], wisps: [], orbs: [], surfaces },
});

/** Belly to a hull at a place along it, so high over it and pressed so far. */
const over = (hull: momentum.FlightSurface, far: number, high: number, press = 0): Take => ({
  ...{ leg: course(hull), seconds: 1.2, camera: 'free' },
  pose: (s) => {
    const { at, out } = placeOn(hull, far, 0, high);
    const { at: next } = placeOn(hull, far + 1, 0, high);
    const way = [next.x - at.x, next.y - at.y, next.z - at.z];
    const long = Math.hypot(...way);
    const nose = way.map((v) => v / long) as momentum.Dir;
    const [vx, vy, vz] = nose.map((v) => v * 200);
    const right: momentum.Dir = [
      out[1] * nose[2] - out[2] * nose[1],
      out[2] * nose[0] - out[0] * nose[2],
      out[0] * nose[1] - out[1] * nose[0],
    ];
    Object.assign(s, { ...at, vx, vy, vz, nose, up: out, right, fieldPress: press });
  },
});

/** On the way down to a hull at 300 cu/s, so fast onto it and rolled so far, 0.6 s before its field. */
const down = (kind: Landing['kind'], closing: number, rolled = 0): Take => {
  const seconds = 0.6;
  return {
    ...{ leg: course(slab), seconds: 1.2, camera: 'free' },
    landing: { kind, seconds, closing, normal: [0, 1, 0] },
    pose: (s) => {
      const y = slab.y + momentum.FLIGHT_TUNING.fieldReach + closing * seconds;
      const [c, k] = [Math.cos(rolled), Math.sin(rolled)];
      const vz = Math.sqrt(300 ** 2 - closing ** 2);
      Object.assign(s, { ...{ x: 0, y, z: 500, vx: 0, vy: -closing, vz, nose: [0, 0, 1] } });
      Object.assign(s, { up: [k, c, 0], right: [c, -k, 0] });
    },
  };
};

export default [
  flight('landing-glide', down('glide', 28)),
  flight('landing-bounce', down('bounce', 66)),
  flight('landing-hit', down('hit', 124)),
  flight('landing-aside', down('aside', 28, 1.2)),
  flight('landing-aside-left', down('aside', 66, -2)),
  flight('landing-aside-nose', {
    ...down('aside', 180),
    landing: { ...down('aside', 180).landing!, normal: [0, 0, -1] },
  }),
  flight('hull-far', { leg: course(slab), seconds: 0.5, camera: 'free' }),
  flight('hull-approach', over(slab, -300, 90)),
  flight('hull-glide', over(slab, -100, 14, 0.55)),
  flight('hull-under', over(slab, -100, -14, 0)),
  flight('hull-trough', over(trough, -250, 40)),
  flight('hull-carve', over(trough, 60, 8, 0.9)),
];
