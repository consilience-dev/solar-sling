import { Quaternion, Vector3 } from 'three';
import { BROKE, GAS_COMES, lastBeam, PIECE_GO, STRUCK } from '../../attack/apart';
import { clawPose, type Look, SUN, smooth, WHEN } from '../../attack/script';
import type { Flown, Shown } from '../../attack/stage';
import { leanOf, swoop, type Way } from './flight';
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
  /** It turns after a ship that flies, and so may turn faster than a camera that looks at a place. */
  follows?: true;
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
/** What the Titan's own time is, so long after it broke. */
const broke = (since: number) => BROKE + since;
/**
 * His ship hangs beside the torn side. The gas throws it away almost at once: ten thousand tons at ten kilometers a second
 * make about 25 g for a tenth of a second, and that is 25 meters a second. It turns from then on, pushed off its middle.
 * Then a piece of the wreck strikes the end of its wing, which gives it a little more speed and a far harder spin. Nothing
 * in space slows either. Units and radians a second.
 */
const HIT = {
  ...STRUCK,
  ...{ gas: 2.5, during: 0.1, turns: 1.5, tips: [0.3, 0.15, 1] },
  ...{ adds: [0.25, 0.55, -0.35], more: 0.9, spin: 5.2, axis: [0.35, 0.3, 1] },
} as const;
const over = new Vector3(...HIT.axis).normalize();
const tips = new Vector3(...HIT.tips).normalize();
const nose = new Vector3(-0.2, 0.05, 1).normalize();
const AWAY = PIECE_GO.clone().normalize();
/** How far it has come by then, as seconds at full speed. */
const pushed = (since: number) => {
  const s = since - GAS_COMES;
  return s < HIT.during ? Math.max(0, s) ** 2 / (2 * HIT.during) : s - HIT.during / 2;
};
const GO = AWAY.clone()
  .multiplyScalar(HIT.gas)
  .addScaledVector(new Vector3(...HIT.adds).normalize(), HIT.more);
const thrown = (since: number): Flown => {
  // Where it is as the piece strikes is given, and what came before is counted back from there.
  const before = pushed(Math.min(since, HIT.after)) - pushed(HIT.after);
  const age = Math.max(0, since - HIT.after);
  const at = HIT.at.clone().add(new Vector3(-0.35, 0, 0));
  at.addScaledVector(AWAY, HIT.gas * before).addScaledVector(GO, age);
  const [ahead, up] = [nose.clone(), new Vector3(0, 1, 0)];
  for (const way of [ahead, up])
    way.applyAxisAngle(tips, HIT.turns * before).applyAxisAngle(over, HIT.spin * age);
  return { at, ahead: ahead.clone().add(at), lean: leanOf(ahead, up) };
};
/** The camera stands in its way, a little beside it: the ship is thrown at it and goes past. */
const IN_ITS_WAY = HIT.at
  .clone()
  .addScaledVector(GO, 1.45)
  .add(new Vector3(0.45, -0.75, 0.75));
/** It flies on, turned aside a little and slower for what it gave. */
const flies = (since: number) => {
  const age = since - HIT.after;
  const at = HIT.at.clone().addScaledVector(PIECE_GO, Math.min(0, age));
  if (age > 0)
    at.addScaledVector(PIECE_GO, age * 0.55).add(new Vector3(0, -3, 4).multiplyScalar(age));
  return { at, turned: since * (age > 0 ? 7 : 4) };
};
/** The first picture of the flash is white already. */
const FLASH = 0.05;
export const TITANS_END: readonly Part[] = [
  {
    ...{ id: 'O6-2a', says: 'the great beam burns along the open wound', dur: 3.2 },
    when: (s) => broke(s - 3.2),
    camera(s, look) {
      const since = s - 3.2;
      // From the side that is torn open: the laser comes down into the wound it made.
      look.at.set(9, 11, -21);
      look.to.set(0.8, 2.2, -2.5);
      look.fov = 42;
      const beam = lastBeam(since);
      return {
        ...{ isCalm: true, enemy: WHEN.warn + 0.4 * smooth(0, 3.2, s), boats: [], apart: since },
        ...(beam && { beam }),
        ...{ exposure: 0.8, hot: HOT, focus: { at: 24, open: 0.02 } },
      };
    },
  },
  {
    ...{ id: 'O6-2b', says: 'the Titan goes up', dur: 2 },
    when: (s) => broke(FLASH + s),
    camera(s, look) {
      look.at.set(-44, -12, -40);
      look.to.set(0, 3, 0);
      look.fov = 40;
      return {
        ...{ isCalm: true, enemy: LAST.cools + s, boats: [], apart: FLASH + s },
        exposure: 0.5 + 14 * (1 - smooth(0, 0.7, s)) ** 3,
        focus: { at: 60, open: 0 },
      };
    },
  },
  {
    ...{ id: 'O6-2c', says: 'its gas, then a piece of it reach his ship', dur: 2.7 },
    when: (s) => broke(1.25 + s),
    camera(s, look) {
      const since = 1.25 + s;
      const his = thrown(since);
      look.at.copy(IN_ITS_WAY);
      look.to.copy(HIT.at).add(new Vector3(-6, -0.3, 2));
      look.fov = 32;
      return {
        ...{ isCalm: true, enemy: LAST.cools + since, boats: fleet(his) },
        ...{ apart: since, piece: flies(since), isStruck: since > HIT.after },
        ...{
          exposure: mix(0.17, 0.9, smooth(1.7, 3.8, since)),
          focus: { at: Math.max(1.5, his.at.distanceTo(look.at)), open: 0.02 },
        },
      };
    },
  },
  {
    ...{ id: 'O6-2d', says: 'what is left of the Titan drifts, dark', dur: 5 },
    when: (s) => broke(4.7 + s),
    camera(s, look) {
      before(WHEN.warn, [0, 0, 0], [66, 13, 16], look, [4, 0, -4]);
      look.fov = 30;
      sway(s, 18, look);
      return {
        ...{ isCalm: true, stars: 1.1, enemy: LAST.cools + 3 + s, boats: [], apart: 4.7 + s },
        ...{ exposure: 1.7, focus: { at: 64, open: 0.09 } },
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
/** Straight out through the middle of the open mouth, hard over toward the bow, and low along the hull. */
const OUT = {
  one: swoop(
    [
      [-0.5, -4.1, -0.55, 2.9],
      [-0.22, -4.9, -0.55, 2.9],
      [0, -6.15, -0.55, 2.9],
      [0.2, -8.6, -0.55, 2.9],
      [0.4, -10.7, -0.64, 2],
      [0.68, -11.5, -0.95, -1.5],
      [1.05, -9.6, -1.45, -7.4],
      [1.5, -6.6, -1.7, -14.6],
      [2, -4.2, -2.3, -23.2],
      [2.6, -3.2, -4, -34],
      [3.4, -3, -8, -49],
    ],
    { free: 0.12 },
  ),
  two: swoop(
    [
      [-0.3, -4.1, -0.55, 4],
      [-0.02, -4.9, -0.55, 4],
      [0.2, -6.15, -0.55, 4],
      [0.4, -8.6, -0.55, 4],
      [0.6, -10.9, -0.5, 3.2],
      [0.9, -12.3, -0.45, -0.2],
      [1.28, -10.9, -0.75, -6.2],
      [1.73, -8, -0.9, -13.4],
      [2.23, -5.8, -1.3, -22],
      [2.83, -4.9, -2.8, -33],
      [3.6, -4.6, -7, -48],
    ],
    { free: 0.32 },
  ),
  // He goes with them as far as the bow. There he lets the ship slide, swings it round and goes back underneath.
  his: swoop(
    [
      [-0.15, -4.1, -0.55, 3.3],
      [0.15, -4.9, -0.55, 3.3],
      [0.38, -6.15, -0.55, 3.3],
      [0.58, -8.6, -0.56, 3.3],
      [0.78, -10.5, -0.75, 2.2],
      [1.05, -11, -1.5, -1.6],
      [1.5, -8.9, -2.5, -9.2],
      [2, -6.4, -3.2, -16.6],
      [2.45, -4, -4.3, -21.6],
      [2.85, -1.8, -5.6, -22.8],
      [3.25, 0.1, -6, -20],
      [3.7, 1.2, -5.4, -13.4],
      [4.3, 1.9, -4.6, -2.6],
      [5, 2.3, -4.4, 11],
    ],
    { free: 0.5 },
  ),
} as const;
/** When each of them goes through the field in the mouth, and where. */
const PASSES = [
  [0, 2.9, -0.55],
  [0.2, 4, -0.55],
  [0.38, 3.3, -0.55],
] as const;
const field = (s: number) => PASSES.map(([at, z, y]) => ({ since: s - at, z, y }));
/** Where the two others turn round: a place near the Titan, from which the planet's edge lies ahead. */
const TURN = { at: new Vector3(-34, -12, 24), way: new Vector3(0.5, -0.2, 0.84).normalize() };
const fromTurn = (way: Way): Way => {
  const right = new Vector3(-TURN.way.z, 0, TURN.way.x).normalize();
  const high = new Vector3().crossVectors(right, TURN.way);
  return way.map(([s, x, y, z]) => {
    const p = TURN.at.clone().addScaledVector(right, x).addScaledVector(high, y);
    return [s, ...p.addScaledVector(TURN.way, z > 1 ? 1 + (z - 1) * 0.5 : z).toArray()] as const;
  });
};
const HOME = TURN.way.clone().negate();
/** They don't fly a curve. They swing round while they still fly on, and then their engines throw them back. */
const BACK = {
  one: swoop(
    fromTurn([
      [-0.3, 1.5, 1.1, -7],
      [0.15, 1.1, 0.7, 1],
      [0.7, 0.7, 0.1, 10],
      [1.3, 0.4, -0.4, 17.4],
      [1.9, 0.2, -0.7, 21.6],
      [2.4, -0.1, -0.75, 22.4],
      [2.9, -0.5, -0.6, 20],
      [3.4, -0.9, -0.3, 13.6],
      [3.9, -1.1, 0.1, 3.4],
      [4.3, -1.2, 0.5, -7],
    ]),
    { swings: [{ from: 0.95, takes: 0.55, way: HOME.clone().add(new Vector3(0, 0.06, 0)) }] },
  ),
  two: swoop(
    fromTurn([
      [0, 2.7, 0.7, -7],
      [0.45, 2.7, 0.4, 1],
      [1, 2.9, -0.1, 10],
      [1.6, 3.2, -0.4, 17],
      [2.2, 3.3, -0.5, 20.8],
      [2.65, 3.1, -0.5, 21.4],
      [3.1, 2.7, -0.3, 19],
      [3.6, 2.1, 0, 12.6],
      [4.1, 1.5, 0.5, 2.6],
      [4.5, 1.2, 0.9, -7],
    ]),
    { swings: [{ from: 1.2, takes: 0.5, way: HOME }] },
  ),
} as const;
/** Low over the open wound, round what stands in the way, and up round the tower. */
const ALONG = swoop([
  [-0.3, 4.4, 4.6, -25],
  [0.4, 2.9, 3.5, -18],
  [1, 0.2, 2.9, -12],
  [1.6, 0.3, 2.7, -6.6],
  [2.2, 2.2, 2.9, -1.6],
  [2.9, 3, 3.7, 3.6],
  [3.6, 2.4, 5.2, 9],
  [4.4, 0, 6.6, 14.6],
  [5, -2.4, 7.4, 18.6],
]);
const ALONG_FROM = new Vector3(1.15, 0.75, 2.5);
/** Every way that is flown, and the seconds in which it is seen. */
export const FLOWN = {
  one: [OUT.one, -0.45, 3.3],
  two: [OUT.two, -0.25, 3.5],
  his: [OUT.his, -0.1, 4.9],
  along: [ALONG, 0, 4.9],
} as const;
export const SMALL_SHIPS: readonly Part[] = [
  {
    ...{ id: 'O5-1a', says: 'three burst through the field in the open mouth, past us', dur: 1.5 },
    when: (s) => LEAVE.at + s,
    camera(s, look) {
      const q = s - 0.5;
      look.at.set(-10.7, -1.1, -2.1);
      look.to.set(-7.95, -0.5, 2.6);
      look.fov = 37;
      const his = OUT.his(q);
      return {
        ...{ isCalm: true, enemy: SMALL.pose, boats: fleet(his, OUT.one(q), OUT.two(q)) },
        ...{ burn: his?.push, field: field(q), focus: { at: 5.5, open: 0.01 } },
      };
    },
  },
  {
    // The camera is one of them: it flies behind, and is late in every turn.
    ...{ id: 'O5-1b', says: 'behind them, low along the hull', dur: 1.3 },
    follows: true,
    when: (s) => LEAVE.at + 1.15 + s,
    camera(s, look) {
      const q = s + 1.1;
      const [his, one, two] = [OUT.his(q)!, OUT.one(q)!, OUT.two(q)!];
      look.at.copy(OUT.his(q - 0.13)!.at).add(new Vector3(-1.1, 0.4, 0.5));
      look.to
        .copy(OUT.one(q + 0.05)!.at)
        .lerp(his.at, 0.5)
        .add(new Vector3(1.2, 0.4, 0));
      look.fov = 52;
      return {
        ...{ isCalm: true, enemy: SMALL.pose, boats: fleet(his, one, two), burn: his.push },
        ...{ field: field(q), focus: { at: his.at.distanceTo(look.at), open: 0.02 } },
      };
    },
  },
  {
    // The camera turns because he does.
    ...{
      id: 'O5-1c',
      says: 'he lets it slide, swings round, and goes back under the Titan',
      dur: 1.45,
    },
    follows: true,
    when: (s) => LEAVE.at + 2.5 + s,
    camera(s, look) {
      const q = s + 2.05;
      const his = OUT.his(q)!;
      look.at.set(-4, -7.2, -26.2);
      look.to.copy(OUT.his(q + 0.06)!.at);
      look.fov = 34;
      return {
        ...{ isCalm: true, enemy: SMALL.pose, boats: fleet(his, OUT.one(q), OUT.two(q)) },
        ...{ burn: his.push, field: field(q) },
        focus: { at: Math.max(3, his.at.distanceTo(look.at)), open: 0.05 },
      };
    },
  },
  {
    ...{ id: 'O5-2', says: 'the two others swing round in full flight, and burn back', dur: 4 },
    when: (s) => LEAVE.at + 1 + s,
    camera(s, look) {
      look.at.copy(TURN.at);
      look.to.copy(TURN.at).addScaledVector(TURN.way, 30);
      look.fov = 24;
      sway(s, 16, look);
      const far = pull(pull(5, 11, smooth(0.3, 1, s)), 6, smooth(3, 3.6, s));
      return {
        ...{ isCalm: true, enemy: SMALL.pose, boats: fleet(undefined, BACK.one(s), BACK.two(s)) },
        focus: { at: far, open: 0.1 },
      };
    },
  },
  {
    // The camera goes along before him because his ship does.
    ...{ id: 'O5-3', says: 'his ship low over the torn hull, and round the tower', dur: 3.9 },
    follows: true,
    when: (s) => LEAVE.at + 1.5 + s,
    camera(q, look) {
      const s = q + 0.5;
      const his = ALONG(s)!;
      look.at.copy(ALONG(s + 0.12)!.at).add(ALONG_FROM);
      look.to.copy(ALONG(s - 0.05)!.at);
      look.fov = 40;
      return {
        ...{ isCalm: true, stars: 0.7, enemy: SMALL.pose, boats: fleet(his), burn: his.push },
        focus: { at: his.at.distanceTo(look.at), open: 0.05 },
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
  {
    ...{ id: 'X-hole-down', says: 'the cold opening, from further out', dur: 1 },
    when: () => WHEN.sweepEnd + 5,
    camera(_, look) {
      look.at.set(8.55, 13.575, 6.75);
      look.to.set(0.9, 1.35, -1.5);
      look.fov = 20;
      return { isCalm: true, isEmpty: true, cold: 5 };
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
  {
    ...{ id: 'X-cold-side', says: 'beside the opening, dark and cold inside', dur: 2.5 },
    when: (s) => WHEN.sweepEnd + s,
    camera(s, look) {
      look.at.set(2.2, 2.9, -0.6);
      look.to.set(0.7, 1.5, -3.6);
      look.fov = 42;
      return { isCalm: true, isEmpty: true, cold: s };
    },
  },
  {
    ...{ id: 'X-leave', says: 'the opening and the Titan stay behind', dur: 6.7 },
    when: (s) => WHEN.sweepEnd + 3.5 + s,
    camera(s, look) {
      look.at.set(-4.5 - 0.4 * s, 5 + 1.4 * s, 1 + 0.3 * s);
      look.to.set(-0.1 * s, 3 + 1.1 * s, -2.5);
      look.fov = 36;
      return { isCalm: true, isEmpty: true, cold: 3.5 + s };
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
