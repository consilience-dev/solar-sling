import { describe, expect, it } from 'vitest';
import { makeBowl } from '@/gen/momentum';
import { momentum } from '@/sim';
import { spotIn } from '@/sim/map';
import { Ahead } from './approach';
import { bounceOf, grooveLine, grooveOf } from './groove';
import { loopOf } from './loop';

const DT = 1 / 120;
const leg = makeBowl();
const w = leg.whirlpool;
const TUNING = {
  ...{ ...momentum.FLIGHT_TUNING, keelBite: 0, startFuel: 100, startCharges: 0 },
  ...loopOf(['loop'])!,
};
const HANDS = { invertPitch: false };

function flight(change: Partial<momentum.Flight> = {}): momentum.Flight {
  return Object.assign(momentum.createFlight(leg, 0.8, { ...TUNING }), change);
}
function read(s: momentum.Flight, isBlocked = true, hands = HANDS) {
  const ahead = new Ahead();
  for (let i = 0; i < 20; i++) ahead.update(s, null, 0.02);
  return grooveOf(s, ahead.wayOf(s), isBlocked, hands);
}
const lift = (s: momentum.Flight, by: number) => {
  s.vy += by * w.normal[1];
  s.vz += by * w.normal[2];
};
/** Beside the star in its plane, held, with the roof turned so far about the way, rad. */
function held(roll: number): momentum.Flight {
  const [, up, tilt] = w.normal;
  const s = flight({ x: w.x - w.radius - 60, y: w.y, z: w.z });
  Object.assign(s, { vx: 0, vy: -600 * tilt, vz: 600 * up, nose: [0, -tilt, up] });
  s.up = [...w.normal];
  s.right = [1, 0, 0];
  momentum.stepFlight(s, momentum.idle(), DT);
  momentum.stepFlight(s, { ...momentum.idle(), sling: true }, DT);
  const [c, d] = [Math.cos(roll), Math.sin(roll)];
  s.up = [d, c * up, c * tilt];
  s.right = [c, -d * up, -d * tilt];
  return s;
}

describe('the scale beside the ship in the bowl of a fed star', () => {
  it('tells on the way in that the page starts too steep, and where the way meets the plane', () => {
    const sign = read(flight())!;
    expect(sign.verdict).toBe('steep');
    expect(sign.high).toBeGreaterThan(100);
    const [x, y, z] = sign.crosses!;
    expect(Math.abs(spotIn(w, { x, y, z }).high)).toBeLessThan(0.01);
    expect(grooveLine(flight(), sign)).toContain('Lift the nose');
  });

  it('answers a push at once, and tells too high from too low', () => {
    const s = flight();
    for (let i = 0; i < 2 / DT; i++) momentum.stepFlight(s, momentum.idle(), DT);
    const [up, down] = [{ ...s }, { ...s }];
    lift(up, 60);
    lift(down, -40);
    expect(read(up)!.verdict).toBe('high');
    expect(read(down)!.verdict).toBe('low');
    // The way was worked out before the push.
    const ahead = new Ahead();
    for (let i = 0; i < 20; i++) ahead.update(s, null, 0.02);
    expect(grooveOf(up, ahead.wayOf(s), false, HANDS)!.verdict).toBe('high');
  });

  it('calls a ship in just when the star will hold it', () => {
    let wrong = 0;
    let isIn = 0;
    const all: string[] = [];
    for (let by = 0; by <= 80; by += 5) {
      const s = flight();
      for (let i = 0; i < 2.2 / DT; i++) momentum.stepFlight(s, momentum.idle(), DT);
      lift(s, by);
      const { verdict } = read(s)!;
      let keeps = false;
      for (let i = 0; i < 2.2 / DT; i++) {
        momentum.stepFlight(s, { ...momentum.idle(), sling: true, thrust: true }, DT);
        keeps = s.hold !== null;
      }
      if (verdict === 'in') isIn++;
      if (keeps !== (verdict === 'in')) wrong++;
      all.push(`${by} ${verdict} ${keeps}`);
    }
    expect(isIn, all.join(', ')).toBeGreaterThan(2);
    expect(wrong, all.join(', ')).toBeLessThanOrEqual(2);
  });

  it('points the stick so that it climbs, however the ship is rolled', () => {
    expect(read(held(0))!.stick!.up).toBeCloseTo(-1, 1);
    expect(read(held(0), true, { invertPitch: true })!.stick!.up).toBeCloseTo(1, 1);
    for (const roll of [0, 0.8, Math.PI / 2, 2.5, Math.PI, -1.2]) {
      const s = held(roll);
      expect(s.hold).not.toBeNull();
      const { stick } = read(s)!;
      // As the hands send it: a stick pulled back lifts the nose.
      const pull = { yaw: stick!.right, pitch: -stick!.up, roll: 1e-6 };
      for (let i = 0; i < 0.2 / DT && s.hold; i++) {
        const now = grooveOf(s, null, false, HANDS)!.stick!;
        Object.assign(pull, { yaw: now.right, pitch: -now.up });
        momentum.stepFlight(s, { ...momentum.idle(), sling: true, thrust: true, ...pull }, DT);
      }
      const [, up, tilt] = w.normal;
      expect(s.nose[1] * up + s.nose[2] * tilt).toBeGreaterThan(0.5);
    }
  });

  it('is gone once the star has let the ship go, and the arrow once the rim is clear', () => {
    const s = held(0);
    expect(read(s)!.isClear).toBe(false);
    const [over, under] = [{ ...s }, { ...s }];
    lift(over, 80);
    lift(under, -80);
    expect(read(over, false)).toMatchObject({ isClear: true, stick: null });
    // Out under the plane there is no gate.
    expect(read(under, false)!.isClear).toBe(false);
    momentum.stepFlight(s, momentum.idle(), DT);
    expect(read(s)).toBeNull();
  });
});

it('shows where a held ship would go if it let go now, as the ship really goes', () => {
  const s = held(0);
  const ahead = new Ahead();
  for (let i = 0; i < 0.6 / DT; i++) {
    momentum.stepFlight(s, { ...momentum.idle(), sling: true, thrust: true, pitch: 1 }, DT);
    ahead.update(s, null, DT);
  }
  expect(s.hold).not.toBeNull();
  const aim = ahead.aimAt(s, leg.destination)!;
  for (let i = 0; i < aim.seconds / DT; i++)
    momentum.stepFlight(s, { ...momentum.idle(), thrust: true }, DT);
  expect(Math.hypot(s.x - aim.x, s.y - aim.y, s.z - aim.z)).toBeLessThan(40);
});

it.each([20, 50])('says at the catch how far a ship that falls at %i cu/s will swing', (fall) => {
  const s = held(0);
  // The same place and hold, but falling.
  lift(s, -fall);
  const bounce = bounceOf(s)!;
  let far = 0;
  for (let i = 0; i < 1.5 / DT && s.hold; i++) {
    momentum.stepFlight(s, { ...momentum.idle(), sling: true }, DT);
    far = Math.max(far, Math.abs(spotIn(w, s).high));
  }
  expect(far / bounce.size).toBeGreaterThan(0.85);
  expect(far / bounce.size).toBeLessThan(1.15);
  // It stands there for a moment, and then the rim is the news.
  const say = (t: number) =>
    grooveOf({ ...held(0), t }, null, true, HANDS, { ...bounce, t: 0 })!.bounce;
  expect(say(0.5)).toBe(bounce.size);
  expect(say(3)).toBeNull();
  expect(bounceOf(flight())).toBeNull();
});
