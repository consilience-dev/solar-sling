import { Quaternion, Vector3 } from 'three';
import { BROKE, PIECE_GO, STRUCK } from '../../attack/apart';
import { clawPose, type Look, SUN, smooth, WHEN } from '../../attack/script';
import type { Flown, Shown } from '../../attack/stage';
import { flight, type Way } from './flight';
import { drawn, volley } from './volley';

/** The shots of the opening film that are seen from outside the ships. Units are ten metres. */

export interface Part {
  id: string;
  /** What it shows, for lists. */
  says: string;
  dur: number;
  /** The moment of the attack's script that it shows, `s` seconds into it, and its camera. */
  when: (s: number) => number;
  camera: (s: number, look: Look) => Shown;
}
type Three = readonly [number, number, number];
const TUNING = {
  /** What lights draw in the glass. All of them are lights that are really there. */
  flare: { sun: [0.5, 0.75, 1.3], fire: [1.1, 0.5, 0.35], hit: [0.55, 0.8, 1.3] },
  /** A camera that is held: how far it sways, as a share of the picture's height, and how many times a second. */
  sway: { by: 0.0022, each: [0.31, 0.83] },
} as const;
const { flare } = TUNING;
const sun = (strong: number) => ({
  at: SUN.toArray(),
  strong,
  tint: flare.sun,
  isSky: true,
});
const [at, way] = [new Vector3(), new Quaternion()];
/** A place beside the enemy's fire at a time: across, up, and forward from it. */
const byEnemy = (t: number, [x, y, z]: Three, out: Vector3) => {
  clawPose(t, at, way);
  return out.set(x, y, z).applyQuaternion(way).add(at);
};
const enemyAt = (t: number): Three => {
  clawPose(t, at, way);
  return at.toArray();
};
/** Slow, uneven, and never the same twice. */
function sway(s: number, seed: number, look: Look): void {
  const { by, each } = TUNING.sway;
  const far = look.to.distanceTo(look.at) * by * Math.tan((look.fov * Math.PI) / 360) * 2;
  const go = (k: number) =>
    Math.sin(s * each[0] * 6.28 + seed + k) * 0.7 +
    Math.sin(s * each[1] * 6.28 + seed * 2.3 + k * 1.7) * 0.3;
  look.to.x += far * go(0);
  look.to.y += far * go(2);
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** A change of focus is a change of what is soft, so it goes by one over the distance. */
const pull = (a: number, b: number, k: number) => 1 / mix(1 / a, 1 / b, k);

const TOWER: Three = [0.3, 4.3, 6];
/** From here the enemy's ring stands round the tower of the bridge. */
const IN_LINE = new Vector3(...TOWER).addScaledVector(new Vector3(0.694, 0.216, 0.687), -30);
const RIGHT = new Vector3(-SUN.z, 0, SUN.x).normalize();

/** The enemy is there 3.3 seconds into the first picture. */
const COMES = 3.3;
export const ARRIVAL: readonly Part[] = [
  {
    ...{ id: 'O2-1a', says: 'the stars bend over the Titan, and it is there', dur: 5.4 },
    when: (s) => WHEN.warp + s - COMES,
    camera(s, look) {
      look.at.set(-3.2, 2.7, -14);
      look.to.set(24, 12.2, 36);
      look.fov = 31;
      sway(s, 1, look);
      const grows = smooth(0.5, COMES + 0.1, s);
      const here = smooth(COMES + 0.1, COMES + 1.5, s);
      return {
        ...{ isCalm: true, stars: 1.9 },
        focus: {
          at: pull(20, 900, smooth(0.9, 1.5, s)),
          open: 0.16,
          bend: {
            at: enemyAt(WHEN.warp + 2),
            size: mix(0.04, 0.3, grows),
            by: 1.15 * grows * (1 - smooth(COMES + 0.15, COMES + 0.35, s)),
            wet: 0.6 * grows * (1 - here) ** 1.5,
            since: s,
          },
        },
      };
    },
  },
  {
    ...{ id: 'O2-1b', says: 'how large it is, round the bridge', dur: 3.2 },
    when: (s) => WHEN.warp + 4 + s,
    camera(s, look) {
      look.at.copy(IN_LINE);
      look.to.set(TOWER[0], TOWER[1] + 2.6, TOWER[2]);
      look.fov = 27;
      sway(s, 4, look);
      return {
        ...{ isCalm: true, stars: 1.3 },
        focus: { at: pull(30, 860, smooth(1, 1.6, s)), open: 0.3 },
      };
    },
  },
  {
    ...{ id: 'O2-1c', says: 'the sun goes behind its arm and comes out', dur: 3.8 },
    when: (s) => WHEN.warp + 8 + s,
    camera(s, look) {
      // The camera drifts, so the sun slides behind the arm.
      const aside = mix(96, 26, s / 3.8);
      clawPose(WHEN.warp + 8, at, way);
      look.at.copy(at).addScaledVector(SUN, -900).addScaledVector(RIGHT, aside);
      look.to.copy(look.at).addScaledVector(SUN, 900).addScaledVector(RIGHT, -62);
      look.to.y -= 30;
      look.fov = 24;
      return {
        isCalm: true,
        stars: 0.8,
        exposure: 0.9,
        focus: { at: 900, open: 0, flares: [sun(3.2)] },
      };
    },
  },
];

const fireAt = (t: number): Three => enemyAt(t);
/** The orb's fire burns brighter than in the older film, and draws a thin line of light in the glass. */
const HOT = 1.9;
const burns = (t: number, strong: number) => ({ at: fireAt(t), strong, tint: flare.fire });
export const HULL_OPENED: readonly Part[] = [
  {
    ...{ id: 'O3-1a', says: 'the ring wakes again and the fire gathers', dur: 4.2 },
    when: (s) => WHEN.beam - 8.6 + s,
    camera(s, look) {
      const t = WHEN.beam - 8.6 + s;
      byEnemy(t, [-150, -70, 330], look.at);
      byEnemy(t, [-20, 34, 0], look.to);
      look.fov = 40;
      sway(s, 7, look);
      const k = smooth(0.4, 4.2, s);
      return {
        ...{ isCalm: true, hot: 1 + (HOT - 1) * k, stars: 1.2 },
        focus: { at: 330, open: 0, flares: [burns(t, 1.4 * k)] },
      };
    },
  },
  {
    ...{ id: 'O3-1b', says: 'close on the fire, until it has all it can hold', dur: 2.8 },
    when: (s) => WHEN.beam - 4.4 + s,
    camera(s, look) {
      const t = WHEN.beam - 4.4 + s;
      byEnemy(t, [-25, -20, 75], look.at);
      byEnemy(t, [7, 4, 0], look.to);
      look.fov = 36;
      sway(s, 2, look);
      const k = smooth(0, 2.4, s);
      return {
        ...{ isCalm: true, exposure: mix(0.3, 0.24, k) },
        focus: { at: 72, open: 0.8, flares: [burns(t, 0.8 + 1.8 * k)] },
      };
    },
  },
  {
    // Nothing moves for 1.6 seconds. Then it fires, in the same picture.
    ...{
      id: 'O3-1c',
      says: 'the ship under it, still; it fires, and the shield gives way',
      dur: 3.5,
    },
    when: (s) => WHEN.beam - 1.6 + s,
    camera(s, look) {
      const t = WHEN.beam - 1.6 + s;
      look.at.set(-63.1, -38.7, -36.5);
      look.to.set(-12.8, 8.4, 1.4);
      look.fov = 29;
      return {
        ...{ isCalm: true, exposure: 0.85, hot: 1.4 },
        focus: { at: 80, open: 0, flares: [burns(t, 1.2)] },
      };
    },
  },
  {
    ...{ id: 'O3-1d', says: 'it cuts along the ship', dur: 2.3 },
    when: (s) => WHEN.sweep + 0.1 + s,
    camera(s, look) {
      look.at.set(-26, 3, -20);
      look.to.set(0, 2.2, 0.5);
      look.fov = 25;
      sway(s, 5, look);
      return { isCalm: true, exposure: 0.72, focus: { at: 32, open: 0.1 } };
    },
  },
  {
    ...{ id: 'O3-1e', says: 'it comes toward us, and all is white', dur: 2.2 },
    when: (s) => WHEN.sweep + 0.85 + s,
    camera(s, look) {
      look.at.set(3.6, 3.4, -13);
      look.to.set(0.6, 1.3, -3);
      look.fov = 44;
      sway(s, 6, look);
      return {
        ...{ isCalm: true, exposure: 0.5 + 14 * smooth(1.75, 2.2, s) ** 3 },
        focus: { at: 11, open: 0.1 },
      };
    },
  },
  {
    ...{ id: 'O3-1f', says: 'quiet: the hall lies open', dur: 4.4 },
    when: (s) => WHEN.beamEnd + 0.5 + s,
    camera(s, look) {
      look.at.set(16.5, 7.6, -15.5);
      look.to.set(1.4, 0.9, -1.6);
      look.fov = 30;
      sway(s, 12, look);
      return { isCalm: true, exposure: 0.9, focus: { at: 21.5, open: 0.14 } };
    },
  },
];
/** To this side of the line between the ships, the enemy is on the left and the Titan on the right. */
const BESIDE = new Vector3(0.687, 0, -0.694).normalize();
/** From behind this place, so that the enemy's ring at a time stands round it: so many units back, across and up. */
const before = (t: number, place: Three, [back, aside, up]: Three, look: Look, to: Three) => {
  clawPose(t, at, way);
  const ahead = at.clone().normalize();
  const across = new Vector3(-ahead.z, 0, ahead.x).normalize();
  const high = new Vector3().crossVectors(across, ahead).normalize();
  const put = (out: Vector3, [x, y, z]: Three) =>
    out
      .set(...place)
      .addScaledVector(across, x)
      .addScaledVector(high, y)
      .addScaledVector(ahead, z);
  put(look.at, [aside, up, -back]);
  put(look.to, to);
};

export const HEATS: readonly Part[] = [
  {
    ...{ id: 'O2-H', says: 'the great gun wakes, and looks at us', dur: 2 },
    when: (s) => WHEN.warnCharge + 1.6 + s * 1.3,
    camera(s, look) {
      const t = WHEN.warnCharge + 1.6 + s * 1.3;
      byEnemy(t, [-16, -24, 128], look.at);
      byEnemy(t, [-3, 5, 0], look.to);
      look.fov = 19;
      sway(s, 19, look);
      const k = smooth(0, 2, s);
      return {
        ...{ isCalm: true, exposure: 0.42, hot: mix(1, 1.5, k) },
        focus: { at: 125, open: 0.9, flares: [burns(t, 1.6 * k)] },
      };
    },
  },
];
export const SHIELD_HOLDS: readonly Part[] = [
  {
    ...{ id: 'O2-2a', says: 'the first shot meets the shield over the bridge', dur: 1.5 },
    when: (s) => WHEN.warn - 0.45 + s,
    camera(s, look) {
      look.at.set(-7.4, 5.4, -15);
      look.to.set(3.4, 4.9, 4);
      look.fov = 34;
      sway(s, 8, look);
      return { isCalm: true, exposure: 0.8, focus: { at: 20, open: 0.14 } };
    },
  },
  {
    ...{ id: 'O2-2b', says: 'the whole ship in its light, and it holds', dur: 2.5 },
    when: (s) => WHEN.warn + 0.9 + s,
    camera(s, look) {
      look.at.set(-40, -7, -44);
      look.to.set(3, 3.4, -1);
      look.fov = 27;
      sway(s, 9, look);
      return { isCalm: true, exposure: 0.85, focus: { at: 62, open: 0 } };
    },
  },
];
export const FAR: readonly Part[] = [
  {
    ...{ id: 'O2-4', says: 'the Titan, small before the enemy', dur: 4 },
    when: (s) => WHEN.alarm + 4 + s,
    camera(s, look) {
      before(WHEN.warn, [0, 0, 0], [620, 74, 30], look, [34, 8, 0]);
      look.fov = 23;
      sway(s, 10, look);
      return { isCalm: true, stars: 1.2, enemy: WHEN.alarm, focus: { at: 620, open: 0 } };
    },
  },
];
/**
 * The enemy's last shot. The older film has none, so the enemy is drawn as it was round its first one. By then it has
 * come down again, and stands where it stood at first.
 */
const LAST = { gathers: WHEN.warn - 4.1, cools: WHEN.warnEnd } as const;
export const CHARGES: readonly Part[] = [
  {
    ...{ id: 'O6-1', says: 'the fire gathers over the torn ship', dur: 4 },
    when: (s) => WHEN.blast - 4.9 + s,
    camera(s, look) {
      const enemy = LAST.gathers + s;
      look.at.set(-8.6, 8.6, -17);
      look.to.set(2.9, 8, 2);
      look.fov = 40;
      sway(s, 11, look);
      return {
        ...{ isCalm: true, enemy, exposure: 0.85, hot: 1 + (HOT - 1) * smooth(1, 4, s) },
        focus: {
          at: pull(19, 840, smooth(1.4, 2, s)),
          open: 0.16,
          flares: [{ at: fireAt(enemy), strong: 2.4 * smooth(1.2, 4, s), tint: flare.fire }],
        },
      };
    },
  },
];
/** How far something leans that looks one way and has its roof another way: see `follow`. */
const leanOf = (ahead: Vector3, up: Vector3) => {
  const side = new Vector3(0, 1, 0).cross(ahead).normalize();
  const level = ahead.clone().cross(side);
  return Math.atan2(up.dot(side), up.dot(level));
};
/** What the Titan's own time is, so long after it broke. */
const broke = (since: number) => BROKE + since;
/**
 * His ship hangs beside the torn side. A piece of the wreck strikes the end of its wing. In the same picture it turns
 * and moves as fast as it ever will, for nothing in space slows it: once round in about two seconds.
 */
const HIT = { ...STRUCK, go: [0.9, 0.35, 0.3], spin: 3.1, axis: [0.35, 0.3, 1] } as const;
const over = new Vector3(...HIT.axis).normalize();
const thrown = (since: number): Flown => {
  const age = Math.max(0, since - HIT.after);
  const turned = HIT.spin * age;
  const at = HIT.at.clone().add(new Vector3(...HIT.go).multiplyScalar(age));
  at.add(new Vector3(-0.35, 0, 0));
  const ahead = new Vector3(-0.2, 0.05, 1).normalize().applyAxisAngle(over, turned);
  const up = new Vector3(0, 1, 0).applyAxisAngle(over, turned);
  return { at, ahead: ahead.clone().add(at), lean: leanOf(ahead, up) };
};
/** It flies on, turned aside a little and slower for what it gave. */
const flies = (since: number) => {
  const age = since - HIT.after;
  const at = HIT.at.clone().addScaledVector(PIECE_GO, Math.min(0, age));
  if (age > 0)
    at.addScaledVector(PIECE_GO, age * 0.55).add(new Vector3(0, -3, 4).multiplyScalar(age));
  return { at, turned: since * (age > 0 ? 7 : 4) };
};
export const TITANS_END: readonly Part[] = [
  {
    ...{ id: 'O6-2a', says: 'a hard flash, and the Titan breaks', dur: 2.1 },
    when: broke,
    camera(s, look) {
      look.at.set(50, 15, -30);
      look.to.set(1, 1.5, -2);
      look.fov = 40;
      return {
        ...{ isCalm: true, enemy: LAST.cools + s, boats: fleet(thrown(s)), apart: s },
        ...{ piece: flies(s), isStruck: s > HIT.after },
        exposure: 0.85 + 14 * (1 - smooth(0, 0.35, s)) ** 3,
        focus: { at: 58, open: 0 },
      };
    },
  },
  {
    ...{ id: 'O6-2b', says: 'a piece of it strikes his ship, which spins at once', dur: 3.2 },
    when: (s) => broke(1.75 + s),
    camera(s, look) {
      const since = 1.75 + s;
      look.at.copy(HIT.at).add(new Vector3(6.6, 1.5, -3.4));
      look.to.copy(HIT.at).add(new Vector3(-4, -0.1, 1.6));
      look.fov = 27;
      return {
        ...{ isCalm: true, enemy: LAST.cools + since, boats: fleet(thrown(since)) },
        ...{ apart: since, piece: flies(since), isStruck: since > HIT.after },
        ...{ exposure: 1, focus: { at: 7.3, open: 0.03 } },
      };
    },
  },
  {
    ...{ id: 'O6-2c', says: 'the Titan drifts apart in three large parts', dur: 4.9 },
    when: (s) => broke(4.95 + s),
    camera(s, look) {
      before(WHEN.warn, [0, 0, 0], [84, 15, 12], look, [3, 0, -2]);
      look.fov = 27;
      sway(s, 18, look);
      return {
        ...{ isCalm: true, stars: 1.1, enemy: LAST.cools + 3 + s, boats: [], apart: 4.95 + s },
        ...{ exposure: 1.2, focus: { at: 84, open: 0 } },
      };
    },
  },
];

/** The fire as it gathers, seen from its open side: as it is now, and brighter.. */
const gathers = (hot: number): Part => ({
  ...{ id: `X-fire-${hot > 1 ? 'brighter' : 'now'}`, says: 'the fire gathers', dur: 3 },
  when: (s) => WHEN.warnCharge + s * 1.1,
  camera(s, look) {
    const t = WHEN.warnCharge + s * 1.1;
    byEnemy(t, [-150, -70, 330], look.at);
    byEnemy(t, [-20, 34, 0], look.to);
    look.fov = 40;
    sway(s, 7, look);
    const k = smooth(0, 3, s);
    return {
      ...{ isCalm: true, hot: 1 + (hot - 1) * k, stars: 1.2 },
      focus: {
        ...{ at: 330, open: 0 },
        flares: hot > 1 ? [{ at: fireAt(t), strong: 1.6 * k, tint: flare.fire }] : [],
      },
    };
  },
});
export const FIRE_CHOICE = [gathers(1), gathers(HOT)];

/** The small guns fire while people float beside the torn ship. Every shot flies from left to right. */
const SMALL = { from: 200, until: 212, pose: WHEN.warp + 20 } as const;
let small: ReturnType<typeof drawn> | undefined;
const shoots = () => {
  small ??= drawn(volley(SMALL.from, SMALL.until, SMALL.pose));
  return small;
};
export const SMALL_GUNS: readonly Part[] = [
  {
    ...{ id: 'O5-G1', says: 'a row of small guns fires at the far Titan', dur: 1.6 },
    when: (s) => SMALL.from + 0.2 + s,
    camera(s, look) {
      byEnemy(SMALL.pose, [-81, 253, -45], look.at);
      byEnemy(SMALL.pose, [-66, 245.5, -33], look.to);
      look.fov = 44;
      sway(s, 13, look);
      return {
        ...{ isCalm: true, exposure: 1.5, enemy: SMALL.pose, volley: shoots() },
        focus: { at: 17, open: 0.12 },
      };
    },
  },
  {
    ...{ id: 'O5-G2', says: 'the shots cross from the ring to the Titan', dur: 1.2 },
    when: (s) => SMALL.from + 6.4 + s,
    camera(s, look) {
      clawPose(SMALL.pose, at, way);
      const ahead = at.normalize();
      look.at.set(0, 5, 0).addScaledVector(BESIDE, 34).addScaledVector(ahead, -60);
      look.to.copy(look.at).addScaledVector(ahead, 60).addScaledVector(BESIDE, -15);
      look.to.y -= 4;
      look.fov = 29;
      sway(s, 14, look);
      return {
        ...{ isCalm: true, enemy: SMALL.pose, volley: shoots() },
        focus: { at: 70, open: 0 },
      };
    },
  },
];
/** His ship and the two others. The hangar is in the left flank, its mouth about here. */
const LEAVE = { at: 214.2, his: 6 } as const;
const fleet = (his: Flown | undefined, one?: Flown, two?: Flown) => {
  const all: (Flown | undefined)[] = Array.from({ length: LEAVE.his + 1 }, () => undefined);
  [all[0], all[1], all[LEAVE.his]] = [one, two, his];
  return all;
};
const OUT = {
  one: flight([
    [-0.6, -5, -0.85, 2.9],
    [0.3, -8.5, -1, 2],
    [1.4, -16, -2.4, -2.5],
    [2.6, -29, -7, -9],
    [4.2, -52, -18, -18],
  ]),
  two: flight([
    [0.3, -5, -0.85, 3.6],
    [1.2, -8.5, -1, 3],
    [2.3, -15, -1.6, 0],
    [3.5, -27, -5, -5],
    [5.2, -52, -16, -12],
  ]),
  his: flight([
    [1.2, -5, -0.85, 2.9],
    [2.2, -8.6, -1.05, 1.9],
    [3.1, -12.6, -1.9, -1.6],
    [3.9, -13.2, -3.4, -6],
    [4.7, -9, -4.6, -8.8],
    [5.5, -2.4, -5, -8.2],
    [6.4, 5.5, -4.6, -5.6],
  ]),
} as const;
/** Where the two others turn round: a place near the Titan, from which the planet's edge lies ahead. */
const TURN = { at: new Vector3(-34, -12, 24), way: new Vector3(0.5, -0.2, 0.84).normalize() };
const fromTurn = (way: Way): Way => {
  const right = new Vector3(-TURN.way.z, 0, TURN.way.x).normalize();
  const high = new Vector3().crossVectors(right, TURN.way);
  return way.map(([s, x, y, z]) => {
    const p = TURN.at.clone().addScaledVector(right, x).addScaledVector(high, y);
    return [s, ...p.addScaledVector(TURN.way, z).toArray()] as const;
  });
};
const BACK = {
  one: flight(
    fromTurn([
      [-0.6, 1.34, 1.28, -3.6],
      [0.6, 1.02, 0.64, 3.6],
      [2.6, 0.9, -0.48, 13.7],
      [4.6, 1.44, -1.28, 23.0],
      [5.8, -0.18, -1.12, 27.0],
      [6.8, -2.34, -0.64, 23.8],
      [8.4, -2.22, -0.16, 12.2],
      [10.2, -1.58, 0.4, -4.3],
    ]),
  ),
  two: flight(
    fromTurn([
      [0.2, 2.52, 0.96, -2.9],
      [1.4, 2.52, 0.48, 4.3],
      [3.4, 2.84, -0.16, 14.4],
      [5.3, 3.6, -0.48, 23.0],
      [6.6, 5.44, -0.32, 25.9],
      [7.7, 6.74, 0.16, 22.3],
      [9, 5.22, 0.64, 13.0],
      [10.6, 2.2, 1.12, -2.9],
    ]),
  ),
} as const;
const ALONG = flight([
  [-0.5, 6.2, 3.4, -17],
  [1.5, 5.2, 3.2, -10.5],
  [3.5, 4.7, 3.0, -4.5],
  [5.5, 4.7, 3.2, 1.5],
  [7.5, 5.4, 3.7, 8.5],
]);
/** From before him and a little to the right: his cockpit, and the torn ship behind. */
const ALONG_FROM = new Vector3(5.2, 2.5, 4.4);
const ALONG_TO = new Vector3(-0.7, -0.35, -0.5);
export const SMALL_SHIPS: readonly Part[] = [
  {
    ...{ id: 'O5-1a', says: 'two burst out of the hangar, past us', dur: 2.3 },
    when: (s) => LEAVE.at + s,
    camera(s, look) {
      look.at.set(-14.5, -2.3, -0.6);
      look.to.set(-6.4, -1, 2.3);
      look.fov = 24;
      sway(s, 15, look);
      return {
        ...{ isCalm: true, enemy: SMALL.pose, boats: fleet(OUT.his(s), OUT.one(s), OUT.two(s)) },
        focus: { at: 8.4, open: 0.06 },
      };
    },
  },
  {
    // The camera turns because he does.
    ...{ id: 'O5-1b', says: 'the third leans over, and goes back under the Titan', dur: 3.7 },
    when: (s) => LEAVE.at + 2.3 + s,
    camera(s, look) {
      const his = OUT.his(s + 2.4)!;
      look.at.set(-25, -8.4, -19);
      look.to.copy(OUT.his(s * 0.96 + 2.36)!.at);
      look.fov = 15;
      return {
        ...{ isCalm: true, enemy: SMALL.pose, boats: fleet(his) },
        focus: { at: Math.max(4, his.at.distanceTo(look.at)), open: 0.1 },
      };
    },
  },
  {
    ...{ id: 'O5-2', says: 'the two others fly toward the planet, and turn round', dur: 8.7 },
    when: (s) => LEAVE.at + 1 + s,
    camera(s, look) {
      const q = s + 0.75;
      look.at.copy(TURN.at);
      look.to.copy(TURN.at).addScaledVector(TURN.way, 30);
      look.fov = 19;
      sway(s, 16, look);
      const far = pull(pull(6, 26, smooth(0.5, 2.6, q)), 8, smooth(7.2, 9.4, q));
      return {
        ...{ isCalm: true, enemy: SMALL.pose, boats: fleet(undefined, BACK.one(q), BACK.two(q)) },
        focus: { at: far, open: 0.1 },
      };
    },
  },
  {
    // The camera goes along because his ship does.
    ...{ id: 'O5-3', says: 'his ship along the torn hull', dur: 7 },
    when: (s) => LEAVE.at + 1 + s,
    camera(s, look) {
      const his = ALONG(s)!;
      look.at.copy(his.at).add(ALONG_FROM);
      look.to.copy(his.at).add(ALONG_TO);
      look.fov = 24;
      sway(s, 17, look);
      return {
        ...{ isCalm: true, stars: 0.7, enemy: SMALL.pose, boats: fleet(his) },
        focus: { at: 7.4, open: 0.08 },
      };
    },
  },
];
const ACROSS = new Vector3(1, 0, 0);
/** The torn ship long after the cut, from one place. */
const still = (id: string, from: Three, to: Three, fov: number, more: Shown = {}): Part => ({
  ...{ id, says: 'the torn ship, behind people', dur: 1 },
  when: () => WHEN.sweepEnd + 40,
  camera(_, look) {
    look.at.set(...from);
    look.to.set(...to);
    look.fov = fov;
    return { isCalm: true, isEmpty: true, enemy: SMALL.pose, ...more };
  },
});
/** The planet, from the place of the ships: which way its middle is, and how large it is, as in sky.glsl. */
const WORLD = new Vector3(300, -900, 500).normalize();
const WORLD_SIDE = SUN.clone().addScaledVector(WORLD, -SUN.dot(WORLD)).normalize();
const WORLD_ALONG = WORLD.clone().cross(WORLD_SIDE);
/** Looks at its edge, `round` from the side that the sun lights most, and so far inside the edge. All in radians. */
const atEdge = (round: number, inside: number, look: Look): Vector3 => {
  const out = WORLD_SIDE.clone()
    .multiplyScalar(Math.cos(round))
    .addScaledVector(WORLD_ALONG, Math.sin(round));
  look.at.set(0, 0, 0);
  const a = Math.asin(690 / Math.hypot(300, 900, 500)) - inside;
  look.to.copy(WORLD).multiplyScalar(Math.cos(a)).addScaledVector(out, Math.sin(a)).setLength(100);
  return out;
};
/** The night line lies at the right, and the glint of the sun on the sea is out of the picture. */
const EVENING: Part = {
  ...{ id: 'X-evening', says: 'the planet on a calm evening, from her window', dur: 5 },
  when: () => WHEN.warp - 8,
  camera(s, look) {
    // The ship goes round the planet, slowly.
    const up = atEdge(1.56 + 0.0045 * s, 0.12, look);
    look.fov = 34;
    return { isCalm: true, isEmpty: true, isBare: true, boats: [], up };
  },
};
/** What lies behind people who are filmed elsewhere. */
export const BACKDROPS: readonly Part[] = [
  {
    ...{ id: 'X-hit-backdrop', says: 'the whole ring, seen from beside the Titan', dur: 1 },
    when: () => WHEN.warp + 20,
    camera(_, look) {
      clawPose(SMALL.pose, at, way);
      const ahead = at.normalize();
      look.at.set(0, 5, 0).addScaledVector(BESIDE, 34).addScaledVector(ahead, 30);
      look.to.copy(look.at).addScaledVector(ahead, 100).addScaledVector(BESIDE, -51);
      look.to.y -= 10;
      look.fov = 51;
      return { isCalm: true, stars: 1.2, focus: { at: 890, open: 0 } };
    },
  },
  {
    ...{ id: 'X-face-wound', says: 'the open wound, from among the people outside', dur: 1 },
    when: () => WHEN.sweepEnd + 6,
    camera(_, look) {
      look.at.set(6, 9.5, 4);
      look.to.set(0.9, 1.35, -1.5);
      look.fov = 20;
      return { isCalm: true, isEmpty: true };
    },
  },
  ...[
    still('X-crowd-wide', [-6, 6.2, 0], [0, 3.4, -2.2], 34),
    still('X-crowd-wide-far', [-6, 6.2, 0], [0, 3.4, -2.2], 34, { isDepth: true }),
    still('X-waver', [-2.42, 4.01, -1.84], [-2, 3.8, -2], 32),
  ],
  EVENING,
  {
    ...{ id: 'X-burst-down', says: 'straight down into the tear', dur: 3.5 },
    when: (s) => WHEN.sweepEnd + 0.1 + s,
    camera(_, look) {
      look.at.set(0.9, 7.8, -1.8);
      look.to.set(0.9, 1.35, -1.8);
      look.fov = 42;
      return { isCalm: true, isEmpty: true, up: ACROSS };
    },
  },
  {
    ...{ id: 'X-burst-side', says: 'low beside the torn edge', dur: 2.5 },
    when: (s) => WHEN.sweepEnd + s,
    camera(_, look) {
      look.at.set(2.7, 2, 2.2);
      look.to.set(0.6, 3.1, -2.8);
      look.fov = 42;
      return { isCalm: true, isEmpty: true };
    },
  },
];
export const PARTS = [
  ...[...ARRIVAL, ...HEATS, ...SHIELD_HOLDS, ...FAR, ...HULL_OPENED, ...CHARGES, ...TITANS_END],
  ...SMALL_SHIPS,
  ...SMALL_GUNS,
  ...BACKDROPS,
  ...FIRE_CHOICE,
];
