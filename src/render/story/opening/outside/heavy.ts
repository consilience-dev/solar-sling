import { Quaternion, Vector3 } from 'three';
import type { Jet } from '../../attack/bursts';
import type { Flown } from '../../attack/stage';

/**
 * How a small ship flies when it has weight. Nothing but a push changes how it moves, and nothing slows it: it goes on
 * as it went, whatever way its nose points. Small thrusters move it gently and turn it slowly. Its main engines push
 * along its nose alone, so to change its way it has to turn first, and then burn against how it still goes.
 */
const TUNING = {
  /** Seconds between two steps of the sum. */
  step: 1 / 120,
  /** A turn: this share of its time it speeds up, as long it brakes, and between them it only turns on. */
  hard: 0.22,
  /** When it has turned, it sways a little until the thrusters have it: how far, how often, and how soon that is gone. */
  settles: { by: 0.011, each: 3.4, goes: 1.5 },
  /** Seconds until the main engines push fully, and how brightly they glow at rest. */
  lights: 0.9,
  rest: 0.05,
  /** Gas from the thrusters: seconds, length, half width at the hole, and where they sit: to the side and along. */
  puff: { life: 0.75, long: 0.75, mouth: 0.022, spread: 0.2, dense: 40, side: 0.02, along: 0.52 },
} as const;
type Three = readonly [x: number, y: number, z: number];
/** From `from` until `to`. `by`: units a second squared, along the axes of the scene. */
export interface Push {
  from: number;
  to: number;
  by: Three;
}
export interface Turn {
  from: number;
  takes: number;
  /** Where its nose points when it has turned, and how far it leans then. */
  nose: Three;
  leans?: number;
}
export interface Burn {
  from: number;
  to: number;
  /** Units a second squared, along its nose. */
  hard: number;
}
export interface Flight {
  from: number;
  to: number;
  at: Three;
  /** Units a second. */
  go: Three;
  nose: Three;
  leans?: number;
  pushes?: readonly Push[];
  turns?: readonly Turn[];
  burns?: readonly Burn[];
}
export interface Heavy extends Flown {
  /** Units a second. */
  go: Vector3;
  /** Its thrusters' gas. */
  puffs: Jet[];
}
const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, -1);
/** How far something leans that looks one way and has its roof another way: see `follow` in stage.ts. */
export function leanOf(ahead: Vector3, up: Vector3): number {
  const side = new Vector3(0, 1, 0).cross(ahead).normalize();
  const level = ahead.clone().cross(side);
  return Math.atan2(up.dot(side), up.dot(level));
}
/** How something lies whose nose points there and that leans so far. */
function lies([x, y, z]: Three, leans = 0): Quaternion {
  const nose = new Vector3(x, y, z).normalize();
  const level = new Quaternion().setFromUnitVectors(AHEAD, nose);
  const up = UP.clone().applyQuaternion(level);
  const roll = leanOf(nose, up) - leans;
  return level.premultiply(new Quaternion().setFromAxisAngle(nose, roll));
}
/** How much of a turn is done: it speeds up, goes on evenly, and brakes as long as it sped up. */
export function turned(k: number): number {
  const a = TUNING.hard;
  const x = Math.min(1, Math.max(0, k));
  const most = 1 / (1 - a);
  if (x < a) return (most * x * x) / (2 * a);
  if (x > 1 - a) return 1 - (most * (1 - x) ** 2) / (2 * a);
  return most * (x - a / 2);
}

export function heavy(f: Flight): (s: number) => Heavy | undefined {
  const { step, hard, settles, lights, rest, puff } = TUNING;
  const turns = f.turns ?? [];
  const keys = [lies(f.nose, f.leans), ...turns.map((t) => lies(t.nose, t.leans))];
  const lie = (s: number) => {
    const q = keys[0]!.clone();
    for (const [i, t] of turns.entries()) {
      if (s <= t.from) break;
      q.slerp(keys[i + 1]!, turned((s - t.from) / t.takes));
      const after = s - t.from - t.takes;
      if (after <= 0) continue;
      const sways = settles.by * Math.sin(after * settles.each) * Math.exp(-after * settles.goes);
      q.multiply(new Quaternion().setFromAxisAngle(UP, sways));
    }
    return q;
  };
  const burning = (s: number) => {
    let sum = 0;
    for (const b of f.burns ?? [])
      if (s > b.from && s < b.to)
        sum += b.hard * Math.min(1, (s - b.from) / lights, (b.to - s) / (lights * 0.5));
    return sum;
  };
  const most = Math.max(1e-6, ...(f.burns ?? []).map((b) => b.hard));
  const places = [new Vector3(...f.at)];
  const speeds = [new Vector3(...f.go)];
  const by = new Vector3();
  for (let i = 0; i * step < f.to - f.from; i++) {
    const s = f.from + (i + 0.5) * step;
    by.copy(AHEAD).applyQuaternion(lie(s)).multiplyScalar(burning(s));
    for (const p of f.pushes ?? []) if (s > p.from && s < p.to) by.add(new Vector3(...p.by));
    const go = speeds[i]!.clone().addScaledVector(by, step);
    places.push(
      places[i]!.clone()
        .addScaledVector(speeds[i]!, step / 2)
        .addScaledVector(go, step / 2),
    );
    speeds.push(go);
  }
  /** One breath of gas from a place on the ship. */
  const gas = (age: number, at: Vector3, way: Vector3, seed: number): Jet => ({
    ...{ at, way, from: -age, life: puff.life, long: puff.long, mouth: puff.mouth },
    ...{ spread: puff.spread, dense: puff.dense, hot: 0, piece: -1, seed },
  });
  const puffs = (s: number, at: Vector3, q: Quaternion): Jet[] => {
    const all: Jet[] = [];
    const isNow = (from: number) => s > from && s < from + puff.life;
    const on = (x: number, y: number, z: number) => new Vector3(x, y, z).applyQuaternion(q).add(at);
    for (const [i, t] of turns.entries()) {
      // To the left is above zero.
      const way = AHEAD.clone().applyQuaternion(keys[i]!);
      const to = AHEAD.clone().applyQuaternion(keys[i + 1]!);
      const axis = way.cross(to).applyQuaternion(q.clone().invert());
      const turn = Math.sign(axis.y) || 1;
      for (const [from, sign] of [
        [t.from, turn],
        [t.from + t.takes * (1 - hard), -turn],
      ] as const) {
        if (!isNow(from)) continue;
        // At the nose it blows away from the turn, at the tail the other way.
        for (const end of [-1, 1]) {
          const side = -end * sign;
          const out = new Vector3(side, 0.12, 0).applyQuaternion(q).normalize();
          all.push(
            gas(s - from, on(side * puff.side, 0, end * puff.along), out, i * 7 + end + from),
          );
        }
      }
    }
    for (const p of f.pushes ?? []) {
      if (!isNow(p.from)) continue;
      const out = new Vector3(...p.by).normalize().negate();
      const local = out.clone().applyQuaternion(q.clone().invert());
      for (const end of [-1, 1])
        all.push(
          gas(
            s - p.from,
            on(local.x * puff.side, local.y * 0.1, end * puff.along * 0.8),
            out,
            end + p.from,
          ),
        );
    }
    return all;
  };
  return (s) => {
    if (s < f.from || s > f.to) return undefined;
    const x = (s - f.from) / step;
    const i = Math.min(places.length - 2, Math.floor(x));
    const at = places[i]!.clone().lerp(places[i + 1]!, x - i);
    const q = lie(s);
    const ahead = AHEAD.clone().applyQuaternion(q);
    return {
      ...{ at, ahead: at.clone().add(ahead), lean: leanOf(ahead, UP.clone().applyQuaternion(q)) },
      ...{ go: speeds[i]!.clone().lerp(speeds[i + 1]!, x - i), puffs: puffs(s, at, q) },
      drive: rest + (1 - rest) * (burning(s) / most),
    };
  };
}
