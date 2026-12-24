import '@/ui/fonts';
import {
  makeCorner,
  makeFirstMap,
  makeFlankMap,
  makeGlideMap,
  makeRingMap,
  makeRow,
} from '@/gen/momentum';
import { flight } from '@/render/momentum/shots/fly';
import { momentum } from '@/sim';

const map = makeRingMap(3);
const corner = makeCorner();
const flank = makeFlankMap();
const misty = makeFirstMap(3);
/** Mist that ends a little way ahead of the ship. */
const patch = {
  ...misty,
  mist: [
    {
      ...misty.mist![0]!,
      ...{ edge: 60, tube: { line: [{ x: 0, y: 0, z: 100 }], radius: 330 }, holes: undefined },
    },
  ],
};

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
/** On the way to a ring, this far from it and a little off its axis. */
const near = (index: number, away: number) => ({
  ...{ leg: map, seconds: 1.2, lock: index },
  pose: (s: momentum.FlightState) => {
    const { x, y, z, normal } = map.gates[index]!;
    const at = [x, y, z].map((v, i) => v - normal[i]! * away + (i === 1 ? 6 + away * 0.06 : 0));
    const [vx, vy, vz] = normal.map((v) => v * 160);
    Object.assign(s, { x: at[0], y: at[1], z: at[2], vx, vy, vz, nose: [...normal] });
    s.gateTaken.fill(1, 0, index);
  },
});
/** The same place at another speed: the dust alone has to tell them apart. */
const at = (speed: number) => {
  const take = near(2, 420);
  return {
    ...take,
    pose: (s: momentum.FlightState) => {
      take.pose(s);
      const k = speed / 160;
      Object.assign(s, { vx: s.vx * k, vy: s.vy * k, vz: s.vz * k });
    },
  };
};
/** At a place of the corner as `makeCorner` counts them, from the middle of its star, on the way to another. */
const round = (from: number[], to: number[], lock: number) => ({
  ...{ leg: corner, seconds: 1.2, lock },
  pose: (s: momentum.FlightState) => {
    const { x, y, z } = corner.landmark;
    const way = to.map((v, i) => v - from[i]!);
    const nose = way.map((v) => v / Math.hypot(...way)) as momentum.Dir;
    const [vx, vy, vz] = nose.map((v) => v * 180);
    Object.assign(s, { x: x + from[0]!, y: y + from[1]!, z: z + from[2]!, vx, vy, vz, nose });
    s.gateTaken.fill(1, 0, lock);
  },
});
/** The landmark of a ring map, whichever kind it is given. */
const landmark = (kind: 'moon' | 'station' | 'wreck', far: number, behind = false) => ({
  ...{
    leg: { ...map, landmark: { ...map.landmark, kind } },
    seconds: 1.2,
    camera: 'free' as const,
  },
  pose: (s: momentum.FlightState) => {
    const { x, y, z, radius } = map.landmark;
    Object.assign(s, { x: x + radius * 0.5, y: y + radius * 0.3, z: z - radius * far });
    Object.assign(s, { vx: 0, vy: 0, vz: 160, nose: [0, 0, 1], up: [0, 1, 0], right: [1, 0, 0] });
    // Beyond it, looking back at the side that no light falls on.
    if (behind)
      Object.assign(s, { z: z + radius * far, vz: -160, nose: [0, 0, -1], right: [-1, 0, 0] });
  },
});
/** On the flank between two rings, counted from the start: this share of the way, so far below the straight way. */
const alongside = (ring: number, share: number, below: number, speed = 250) => ({
  ...{ leg: flank, seconds: 0.8, lock: ring },
  pose: (s: momentum.FlightState) => {
    const [a, b] = [flank.gates[ring - 1]!, flank.gates[ring]!];
    const { x, y } = flank.landmark;
    const out = [-x / Math.hypot(x, y), -y / Math.hypot(x, y), 0];
    const [from, to] = [a, b].map((p) => [p.x, p.y, p.z]) as [number[], number[]];
    const at = from.map((v, i) => v + (to[i]! - v) * share - out[i]! * below);
    const way = to.map((v, i) => v - at[i]!);
    const nose = way.map((v) => v / Math.hypot(...way));
    // The ground is under the belly.
    const lean = out.reduce((sum, v, i) => sum + v * nose[i]!, 0);
    const lift = out.map((v, i) => v - nose[i]! * lean);
    const up = lift.map((v) => v / Math.hypot(...lift));
    const right = [0, 1, 2].map((i) => {
      const [j, k] = [(i + 1) % 3, (i + 2) % 3];
      return up[j]! * nose[k]! - up[k]! * nose[j]!;
    });
    const [vx, vy, vz] = nose.map((v) => v * speed);
    Object.assign(s, { x: at[0], y: at[1], z: at[2], vx, vy, vz, nose, up, right });
    s.gateTaken.fill(1, 0, ring);
  },
});
/** A huge body in the landmark's place: the ship this high over it and this far before the lowest point, in radii. */
const heavy = (extra: object, radius: number, over: number, before: number) => {
  const { x, y, z, rock } = map.landmark;
  const middle = { x: x + 0.4 * radius, y: y - radius, z: z + radius };
  const rocks = map.rocks.map((r, i) => (i === rock ? { ...r, ...middle, radius } : r));
  return {
    leg: { ...map, rocks, landmark: { ...middle, radius, rock, isDown: true, ...extra } },
    ...{ seconds: 1.2, camera: 'free' as const },
    pose: (s: momentum.FlightState) => {
      const at = { x: middle.x, y: middle.y + over * radius, z: middle.z - before * radius };
      Object.assign(s, { ...at, vx: 0, vy: 0, vz: 160, nose: [0, 0, 1] });
      Object.assign(s, { up: [0, 1, 0], right: [1, 0, 0] });
    },
  };
};
const row = makeRow();
/** The row of pickups seen from beside it, 300 cu before the first, with the rims of the first few or of all. */
const besideRow = (lit: number) => ({
  ...{ leg: row, seconds: 1, camera: 'free' as const, look: [0, 0] as [number, number] },
  ahead: { wisps: row.wisps.slice(0, lit).map((_, i) => i), orbs: [], gates: [] },
  pose: (s: momentum.FlightState) => {
    const [first, last] = [row.wisps[0]!, row.wisps[row.wisps.length - 1]!];
    const long = Math.hypot(last.x - first.x, last.z - first.z);
    const [x, z] = [(last.x - first.x) / long, (last.z - first.z) / long];
    Object.assign(s, { x: first.x - 300 * x - 70 * z, y: 25, z: first.z - 300 * z + 70 * x });
    Object.assign(s, { vx: 160 * x, vy: 0, vz: 160 * z, nose: [x, 0, z], right: [z, 0, -x] });
    s.wispTaken.fill(0);
  },
});
/** Along the nose in a straight line on the way to a ring: both marks have to point at the same place. */
const along = (speed: number, camera: 'ring' | 'free' = 'ring') => ({
  ...at(speed),
  camera,
});
const pilot = () => momentum.carefulPilot();

export default [
  // The white rims of what the drift will take: a whole row, the first of it, nothing, and a ring.
  flight('ahead-row', besideRow(row.wisps.length)),
  flight('ahead-first', besideRow(1)),
  flight('ahead-none', besideRow(0)),
  flight('ahead-ring', {
    ...near(2, 420),
    ahead: { wisps: [], orbs: map.orbs.map((_, i) => i), gates: [2] },
  }),
  flight('sight-160', along(160)),
  flight('sight-300-free', along(300, 'free')),
  flight('sight-600', along(600)),
  // What the flight says of the way to the next ring, far from it and close to it.
  ...(['line', 'steer', 'fast'] as const).flatMap((approach) => [
    flight(`approach-${approach}`, { ...near(2, 330), approach }),
    flight(`approach-${approach}-far`, { ...near(2, 750), approach }),
  ]),
  flight('landmark-moon', landmark('moon', 3)),
  flight('landmark-moon-night', landmark('moon', 3, true)),
  flight('landmark-station', landmark('station', 3)),
  flight('landmark-wreck', landmark('wreck', 3)),
  flight('landmark-planet', heavy({ kind: 'planet', look: 'giant' }, 1500, 1.06, 0.3)),
  flight('landmark-planet-far', heavy({ kind: 'planet', look: 'ocean' }, 1500, 1.3, 3.2)),
  flight('landmark-hole', heavy({ kind: 'hole' }, 700, 1.8, 6)),
  flight('landmark-far', landmark('station', 9)),
  flight('glide-map', { seconds: 2.5, leg: makeGlideMap(), pilot: momentum.carefulPilot() }),
  flight('glide-map-hull', { leg: makeGlideMap(), seconds: 8, hands: () => ({}) }),
  flight('flank-start', { seconds: 1, leg: flank, pilot: momentum.carefulPilot() }),
  flight('flank-dive', alongside(1, 0.2, 10)),
  flight('flank-low', alongside(1, 0.7, 25)),
  // In the ring's dust, fast and at a crawl: only the streaks may differ.
  flight('flank-in', alongside(1, 0.3, -120)),
  flight('flank-in-slow', alongside(1, 0.3, -120, 40)),
  flight('flank-climb', alongside(2, 0.25, 25)),
  flight('again', { ...round([-440, -30, -700], [-370, 0, -100], 1), again: true }),
  flight('corner-start', { seconds: 1, leg: corner, pilot: momentum.carefulPilot() }),
  flight('corner-river', round([-440, -30, -700], [-370, 0, -100], 1)),
  flight('corner-whirlpool', round([-370, 10, -120], [-100, 0, 300], 2)),
  flight('corner-lane', round([-190, 0, 60], [0, 0, 265], 2)),
  flight('corner-far', round([330, 0, 60], [230, 40, -250], 3)),
  flight('corner-above', { ...round([-500, 420, -500], [0, -60, 0], 2), camera: 'free' }),
  // The same place in a thin mist and in a thick one, where the engine no longer makes the ship faster.
  ...([0.33, 0.8] as const).map((drag) =>
    flight(`mist-${Math.round(100 * drag)}`, {
      ...{ seconds: 3, hands: () => ({ thrust: true }) },
      leg: {
        ...{ ...misty, gates: misty.gates.slice(3), mist: [{ ...momentum.MIST, drag }] },
        // The landmark and the giants are some of the rocks.
        ...{ rocks: [], landmark: undefined, giants: [] },
      },
    }),
  ),
  flight('mist', { seconds: 2, leg: misty, pilot: momentum.carefulPilot() }),
  flight('mist-edge', { seconds: 0.8, leg: patch }),
  flight('mist-from-outside', { seconds: 3.6, leg: patch, look: [0, -1] }),
  flight('speed-50', at(50)),
  flight('speed-160', at(160)),
  flight('speed-300', at(300)),
  flight('speed-550', at(550)),
  flight('ring-600', near(2, 600)),
  flight('ring-300', near(2, 300)),
  flight('ring-100', near(2, 100)),
  flight('ring-70', near(2, 70)),
  // Seen from the side, a ring still has a body, and its buoys show which way it faces.
  flight('ring-edge', {
    ...near(2, 0),
    pose: (s) => {
      const { x, y, z, normal } = map.gates[2]!;
      const long = Math.hypot(normal[0], normal[2]);
      const [ax, az] = [normal[2] / long, -normal[0] / long];
      Object.assign(s, { x: x - ax * 190, y, z: z - az * 190 });
      Object.assign(s, { vx: ax * 160, vy: 0, vz: az * 160, nose: [ax, 0, az] });
    },
  }),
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
