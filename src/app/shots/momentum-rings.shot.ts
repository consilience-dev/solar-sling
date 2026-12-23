import { makeRingMap } from '@/gen/momentum';
import { flight } from '@/render/momentum/shots/fly';
import { momentum } from '@/sim';

const map = makeRingMap(3);

/** For every ring but the last: how far the line turns there, degrees, and how steeply it goes on. */
const bends = map.gates.slice(0, -1).map((ring, i) => {
  const from = map.gates[i - 1] ?? { x: 0, y: 0, z: 0 };
  const to = map.gates[i + 1]!;
  const a = [ring.x - from.x, ring.y - from.y, ring.z - from.z] as const;
  const b = [to.x - ring.x, to.y - ring.y, to.z - ring.z] as const;
  const long = Math.hypot(...a) * Math.hypot(...b);
  const turn = Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / long);
  return { ring: i + 1, turn: (turn * 180) / Math.PI, climb: Math.abs(b[1]) / Math.hypot(...b) };
});
const hairpin = bends.reduce((a, b) => (b.turn > a.turn ? b : a));
const climb = bends.reduce((a, b) => (b.climb > a.climb ? b : a));
const pilot = () => momentum.carefulPilot();

export default [
  flight('rings-start', { seconds: 1, leg: map, pilot: pilot() }),
  // Flying backwards out of the hairpin, with the next ring behind the ship's way.
  flight('rings-hairpin', {
    leg: map,
    pilot: pilot(),
    after: { type: 'gate', nth: hairpin.ring, seconds: 1 },
  }),
  flight('rings-hairpin-free', {
    ...{ leg: map, pilot: pilot(), camera: 'free' },
    after: { type: 'gate', nth: hairpin.ring, seconds: 1 },
  }),
  flight('rings-climb', {
    leg: map,
    pilot: pilot(),
    after: { type: 'gate', nth: climb.ring, seconds: 2.5 },
  }),
  flight('rings-late', { leg: map, pilot: pilot(), after: { type: 'gate', nth: 5, seconds: 2 } }),
];
