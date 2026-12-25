import type { ThrowAhead } from '@/render/momentum/throw-ahead';
import { map, momentum } from '@/sim';
import { type Flight, slingOffer } from './adapter';

/**
 * The sling that flings, on its test page: its knot grips gas that moves, and is carried along. In the gas's own sight the
 * line only turns the ship. Whoever swings round against the stream comes out of the turn faster by up to twice its speed.
 */
const TUNING = {
  /** Gas slower than this is no news at a landing place, cu/s. */
  stream: 40,
  /** A gain or a loss smaller than this gets no words, cu/s, and they are rounded to so many. */
  told: { least: 15, round: 5 },
  /** Whether the speed still rises is looked at over about so long, s, and a rise slower than this has ended, cu/s². */
  rise: { over: 0.08, least: 10 },
  /** Over the engine's 600, and far over: only gas brings a ship there. */
  ceiling: 2400,
};

/** What the page changes for it. The top of all speeds is far over what three throws in a row can reach. */
export const FLING = { slingLong: true, slingFling: true, ceiling: TUNING.ceiling } as const;

/** The course of the test page: where it can be built with gas at its true speed, it is. */
export function withTrueGas<Choice extends { kind: string; options: object }>(
  choice: Choice,
): Choice {
  if (choice.kind !== 'pair') return choice;
  return { ...choice, options: { ...choice.options, hasTrueBridge: true } };
}

/** Where a sling thrown now would grip gas that moves, or null: no throw, still gas, or a star in the way. */
export function throwAhead(s: Flight, hands: Readonly<momentum.FlightInput>): ThrowAhead | null {
  if (!s.tuning.slingFling || slingOffer(s) !== 'holds') return null;
  const { long, side, gas, speed } = momentum.throwOf(s, hands, map.gasOf(s));
  const flows = Math.hypot(...gas);
  if (flows < TUNING.stream || speed < s.tuning.slingLeast) return null;
  const along = (gas[0] * s.vx + gas[1] * s.vy + gas[2] * s.vz) / flows;
  const at = { x: s.x + side[0] * long, y: s.y + side[1] * long, z: s.z + side[2] * long };
  return { ...at, gas, gives: -along / Math.max(1, Math.hypot(s.vx, s.vy, s.vz)) };
}

/** What the gas has given the ship through the line since the throw, or taken, cu/s. The engine and all drag are left out. */
export class FlingMeter {
  /** At the last throw. It stands until the next one. */
  given = 0;
  private work = 0;
  private from = 0;
  private isOut = false;
  private speed = 0;
  /** cu/s². */
  private rise = 0;

  /** After every step of the flight. True for the step in which the line is let go or parts. */
  step(s: Readonly<Flight>, dt: number): boolean {
    const { sling } = s;
    const wasOut = this.isOut;
    this.isOut = sling !== null;
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    if (!sling) return wasOut;
    if (!wasOut) {
      this.work = 0;
      this.from = this.speed = speed;
      this.rise = 0;
    }
    this.rise += ((speed - this.speed) / dt - this.rise) * Math.min(1, dt / TUNING.rise.over);
    this.speed = speed;
    const [x, y, z] = [s.x - sling.x, s.y - sling.y, s.z - sling.z];
    const outward = (x * s.vx + y * s.vy + z * s.vz) / Math.max(1e-9, Math.hypot(x, y, z));
    this.work -= sling.pull * outward * dt;
    const by = speed - Math.sqrt(Math.max(0, speed * speed - 2 * this.work));
    // What the gas round the hull has taken again is not told as a gain.
    this.given = by > 0 ? Math.max(0, Math.min(by, speed - this.from)) : by;
    return false;
  }

  /** One line while the pilot holds on: how much the gas has given so far, and when that is over. */
  holding(): string | null {
    if (!this.isOut || this.given < TUNING.told.least) return null;
    return this.rise > TUNING.rise.least
      ? `The racing gas is flinging you: +${rounded(this.given)}`
      : 'The gas gives no more speed. Let go';
  }

  /** One line for the pilot after it, or null where there is nothing to tell. */
  words(): string | null {
    if (Math.abs(this.given) < TUNING.told.least) return null;
    const much = rounded(Math.abs(this.given));
    return this.given > 0
      ? `The racing gas took your knot along and flung you: +${much} speed`
      : `The gas ran away with your knot and took ${much} speed. Throw where it comes at you`;
  }
}

const rounded = (speed: number): number =>
  TUNING.told.round * Math.round(speed / TUNING.told.round);
