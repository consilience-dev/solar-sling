import { makeRng } from '@/core/prng';
import { momentum } from '@/sim';
import { flight, type Take } from './fly';

/** Plain rocks in the light of a star beside the way, in that of no star, and up close. */
const STAR = { x: -900, y: 350, z: 1500, radius: 170 };
const still = { vx: 0, vy: 0, vz: 0 };

function field(): momentum.FlightRock[] {
  const rng = makeRng(5).fork('rock-shots');
  const rocks: momentum.FlightRock[] = [];
  while (rocks.length < 110) {
    const [x, y, z] = [rng.range(-620, 620), rng.range(-380, 380), rng.range(150, 2600)];
    const radius = 14 + 70 * rng.float() ** 2;
    const isFree = (r: momentum.FlightRock) =>
      Math.hypot(r.x - x, r.y - y, r.z - z) > (r.radius + radius) * 1.3;
    if (Math.hypot(x, y) > radius + 45 && rocks.every(isFree))
      rocks.push({ x, y, z, radius, ...still });
  }
  return rocks;
}

const course = (rocks: momentum.FlightRock[], look?: 'dwarf' | 'orange'): momentum.FlightLeg => {
  const base = { ...momentum.makeLeg(3), ...{ wisps: [], orbs: [], gates: [] } };
  if (!look) return { ...base, rocks };
  const landmark = { ...STAR, kind: 'star', rock: 0, ...(look === 'dwarf' && { look }) };
  return { ...base, rocks: [{ ...STAR, ...still }, ...rocks], ...{ landmark } };
};
const through = (leg: momentum.FlightLeg, more: Partial<Take> = {}): Take => ({
  ...{ leg, seconds: 1.2, speed: 160, camera: 'free', ...more },
});

/** Low over a large rock, on its sunny side: the shadow of the ship falls on it. */
const large = { x: 26, y: -114, z: 260, radius: 100, ...still };
/** Between two that stand close, one in the shadow of the other. */
const pair = [
  { x: 70, y: -20, z: 330, radius: 48, ...still },
  { x: -30, y: 85, z: 300, radius: 30, ...still },
];

export default [
  flight('rocks-white-star', through(course(field(), 'dwarf'))),
  flight('rocks-orange-star', through(course(field(), 'orange'))),
  flight('rocks-low', through(course(field()), { tier: 'low' })),
  flight('rocks-close', through(course([large, ...pair]))),
];
