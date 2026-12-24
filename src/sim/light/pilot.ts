import { atan2 } from '@/core/dmath';
import { LIGHT_TUNING, levelOf, paceOf } from './ship';
import type { LightInput, YardFlight } from './types';

const TUNING = {
  /** Stick for each radian that the nose is off, and against each rad/s of turning. */
  stick: 5,
  damp: 1.1,
  /** Pushes when the nose is this close to where it should be: cosine. */
  close: 0.9,
  /** Leaves a level alone within this much of the one it is told to hold. */
  slack: 0.03,
  /** It turns to the next gate this long before it is through one, s aboard. */
  early: 0.15,
  /** Bends the way with this share of the engine at least, or not at all. */
  least: 0.05,
  /** It mends its level only while the way asks for less than this. */
  straight: 0.15,
};

/**
 * A test pilot that sees all: it flies through the middle of each gate, already on its way to the one after it, and
 * holds a level. It works out the push across the way that this takes, turns the nose there and gives that much.
 */
export function gatePilot(f: YardFlight, level: number, out: LightInput): LightInput {
  const { ship: s, yard } = f;
  const { gates } = yard;
  const last = gates.length - 1;
  const early = TUNING.early * paceOf(s);
  const isNear = gates[Math.min(f.next, last)]!.z - s.z < early;
  const i = Math.min(f.next + (isNear ? 1 : 0), last);
  const gate = gates[i]!;
  const [before, after] = [gates[i - 1] ?? yard.start, gates[i + 1] ?? gate];
  const left = Math.max(early, gate.z - s.z);
  // The curve that ends in the gate and along the line from the gate before it to the one after it.
  const bend = (at: number, speed: number, to: number, from: number, next: number) =>
    (6 * (to - at)) / (left * left) -
    (4 * (speed / s.uz) + (2 * (next - from)) / (after.z - before.z)) / left;
  const { light, thrust } = LIGHT_TUNING;
  // That bend against the tightest that the engine can fly.
  const share = (light * light * (s.ux * s.ux + s.uy * s.uy + s.uz * s.uz)) / thrust;
  const x = share * bend(s.x, s.ux, gate.x, before.x, after.x);
  const y = share * bend(s.y, s.uy, gate.y, before.y, after.y);
  const wanted = Math.sqrt(x * x + y * y);
  // The way comes before the level.
  const isStraight = wanted < TUNING.straight;
  const isSlow = isStraight && levelOf(s) < level - TUNING.slack;
  const isFast = isStraight && levelOf(s) > level + TUNING.slack;
  const ahead = isSlow || isFast || wanted < TUNING.least ? 1 : 0;

  const length = Math.sqrt(x * x + y * y + ahead * ahead);
  const { nose, up, right, pitchRate, yawRate } = s.hands;
  const seen = (axis: readonly number[]) =>
    (x * axis[0]! + y * axis[1]! + ahead * axis[2]!) / length;
  const facing = seen(nose);
  const [above, beside] = [seen(up), seen(right)];
  const aside = Math.sqrt(above * above + beside * beside);
  const angle = atan2(aside, facing);
  // Straight behind there is no nearest way round, so it goes over the roof.
  const [lift, turn] = aside > 0.01 ? [above / aside, beside / aside] : [1, 0];
  const unit = (v: number) => Math.min(1, Math.max(-1, v));
  out.pitch = unit(TUNING.stick * angle * lift - TUNING.damp * pitchRate);
  out.yaw = unit(TUNING.stick * angle * turn - TUNING.damp * yawRate);
  out.roll = 0;
  const isAimed = facing > TUNING.close;
  out.thrust = isAimed && (isSlow || !ahead) ? unit(Math.max(wanted, isSlow ? 1 : 0)) : 0;
  out.reverse = isAimed && isFast ? 1 : 0;
  return out;
}
