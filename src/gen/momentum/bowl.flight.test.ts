import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { map, momentum } from '@/sim';
import { makeBowl } from './bowl';

const leg = makeBowl();
const { whirlpool: w } = leg;
/** The ship as everybody flies it, with the strong line. */
const TUNING = {
  ...momentum.FLIGHT_TUNING,
  ...{ keelBite: 0, startFuel: 100, startCharges: 0, slingPull: 2100, slingGrip: 20 },
};
/** The end of a bow, cu. */
const DEEPEST = 120 / Math.PI;

type Flight = momentum.Flight;
type Hands = Partial<momentum.FlightInput>;
type Vec = readonly [number, number, number];

const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const placeOf = (s: Flight) => {
  const { high, wide } = map.spotIn(w, s);
  const [vx, vy, vz] = [s.vx, s.vy, s.vz];
  return { high, over: wide - w.radius, lifts: dot([vx, vy, vz], w.normal) };
};
const speedOf = (s: Flight): number => Math.hypot(s.vx, s.vy, s.vz);
const clamp = (x: number): number => Math.max(-1, Math.min(1, x));

/** Turns the nose from the way that the ship goes toward the normal, by so many times the way. */
function lean(s: Flight, by: number): Hands {
  const v = speedOf(s);
  const to = [s.vx, s.vy, s.vz].map((x, i) => x / v + by * w.normal[i]!) as unknown as Vec;
  const long = Math.hypot(...to);
  return {
    pitch: clamp((5 * dot(to, s.up)) / long - 0.5 * s.pitchRate),
    yaw: clamp((5 * dot(to, s.right)) / long - 0.5 * s.yawRate),
    thrust: true,
  };
}

interface Plan {
  /** When the pilot begins to level out, takes hold, and lets go, s. */
  level?: number;
  press?: number;
  out: number;
  /** The stick lifts the nose for so long before that, s. */
  lift?: number;
}
/** Levels out in the plane, holds, lifts the nose, and lets go to climb out over the rim. */
const pilot =
  ({ level = 2.4, press = 2.4, out, lift = 0 }: Plan) =>
  (s: Flight): Hands => {
    const { high, over, lifts } = placeOf(s);
    if (s.seconds >= out) return lean(s, over < w.rim - w.radius ? 3 : 0);
    const sling = s.seconds >= press;
    const wanted = clamp((-4 * lifts - 8 * high) / 110);
    if (s.hold) return { sling, thrust: true, pitch: s.seconds > out - lift ? 1 : wanted };
    if (s.seconds < level) return { sling };
    return { ...lean(s, wanted > 0 ? 3 * wanted : wanted), sling };
  };

function fly(hands: (s: Flight) => Hands, end: number, tuning = {}, start?: (s: Flight) => void) {
  const s = momentum.createFlight(leg, 0.8, { ...TUNING, ...tuning });
  start?.(s);
  const log: { over: number; high: number; speed: number; hold: map.Hold | null }[] = [];
  const events: momentum.FlightEvent[] = [];
  while (s.seconds < end && s.outcome === null) {
    momentum.stepFlight(s, { ...momentum.idle(), ...hands(s) }, DT);
    events.push(...s.events);
    log.push({ ...placeOf(s), speed: speedOf(s), hold: s.hold && { ...s.hold } });
  }
  return { s, log, events, of: (type: string) => events.filter((e) => e.type === type) };
}

/** Beside the star in the plane, so far over its face, going round it. */
const beside =
  (over: number, speed: number, high = 0, side = 1) =>
  (s: Flight): void => {
    const n = w.normal;
    // The ship is on the left of the star, and ahead lies in the plane.
    const ahead = [0, -n[2], n[1]] as const;
    s.x = w.x - w.radius - over;
    s.y = w.y + high * n[1];
    s.z = w.z + high * n[2];
    [s.vx, s.vy, s.vz] = [0, side * speed * ahead[1], side * speed * ahead[2]];
    s.nose = [0, side * ahead[1], side * ahead[2]];
    s.up = [...n];
    s.right = [side, 0, 0];
  };
/** The first step without the button, so that the press is a fresh one. */
const holds =
  (more: Hands = {}) =>
  (s: Flight): Hands =>
    s.seconds > 0 ? { sling: true, ...more } : {};

describe('the hold in the bowl', () => {
  it('leads a ship round on a level circle, as low as it came past, either way round', () => {
    for (const side of [1, -1]) {
      const { log, s } = fly(holds(), 1.5, {}, beside(60, 600, 0, side));
      expect(s.hold).not.toBeNull();
      for (const { over, high } of log) {
        expect(Math.abs(over - 60)).toBeLessThan(6);
        expect(Math.abs(high)).toBeLessThan(0.5);
      }
    }
  });

  it('takes speed and no charge: about 49 cu/s² at 600 cu/s and 29 at 500, 40 cu over the face', () => {
    const at = (speed: number) => fly(holds(), 0.1, {}, beside(40, speed)).log.at(-1)!.hold!;
    expect(Math.abs(at(600).slows! - 49)).toBeLessThan(5);
    expect(Math.abs(at(500).slows! - 29)).toBeLessThan(4);
    expect(at(600).cost).toBe(0);
    const { log, s } = fly(holds(), 1, {}, beside(40, 600));
    expect(log.at(-1)!.speed).toBeLessThan(560);
    expect(log.at(-1)!.speed).toBeGreaterThan(540);
    // So low the caps are behind the limb, and the light is the star's own.
    const own = leg.gates[0]!.light!;
    const far = own.at / (w.radius + 40);
    expect(s.light / (own.rate * far * far)).toBeCloseTo(1, 1);
  });

  it('pulls toward the star and never away: it saves nobody from the face', () => {
    const { log } = fly(holds({ pitch: 0, yaw: -1 }), 0.6, {}, beside(60, 600));
    for (const { hold } of log) if (hold) expect(hold.pull).toBeGreaterThanOrEqual(0);
    const dive = (sling: boolean) =>
      fly(
        () => ({ sling }),
        4,
        {},
        (s) => {
          s.x += 120;
        },
      );
    expect(dive(true).of('hit')).toHaveLength(1);
    expect(dive(true).of('sling')).toHaveLength(0);
    expect(dive(false).of('hit')).toHaveLength(1);
  });

  it('never pulls harder than the line stands or its current gives', () => {
    for (const slingPull of [1000, 2100]) {
      const { log } = fly(holds(), 1, { slingPull }, beside(30, 600));
      for (const { hold, over } of log) {
        if (!hold) continue;
        const near = w.radius / (w.radius + over);
        const bow = Math.min(DEEPEST, over);
        const tesla = 5 * near * near * near;
        expect(hold.pull).toBeLessThanOrEqual(Math.min(slingPull, 24 * tesla * bow) * 1.02);
        expect(hold.amps).toBeLessThanOrEqual(2.4 + 1e-9);
      }
    }
  });

  it('slides out when it is too fast for so low a circle, and keeps the lowest that the line can carry', () => {
    const { log } = fly(holds(), 3, { slingPull: 1000 }, beside(30, 600));
    expect(log.some(({ hold }) => hold?.isSliding)).toBe(true);
    const rest = log.slice(-60).map(({ over }) => over);
    expect(Math.min(...rest)).toBeGreaterThan(60);
    expect(Math.max(...rest) - Math.min(...rest)).toBeLessThan(6);
  });

  it('moves its circle with the stick, toward the star and away from it as the pilot sees them', () => {
    // The star is on the right.
    const after = (more: Hands, start = beside(80, 500)) => fly(holds(more), 0.5, {}, start).log;
    expect(after({ yaw: 1 }).at(-1)!.over).toBeLessThan(50);
    expect(after({ yaw: -1 }).at(-1)!.over).toBeGreaterThan(110);
    // On its back the ship has the star on its left.
    const rolled = (s: Flight): void => {
      beside(80, 500)(s);
      s.up = s.up.map((v) => -v) as momentum.Dir;
      s.right = [-1, 0, 0];
    };
    expect(after({ yaw: -1 }, rolled).at(-1)!.over).toBeLessThan(50);
  });

  it('brings a ship down to a lower circle on the way in, with the stick held toward the star', () => {
    const start = (s: Flight): void => {
      beside(60, 600)(s);
      const n = w.normal;
      s.y += n[2] * 260;
      s.z -= n[1] * 260;
    };
    const lowest = (more: Hands) =>
      Math.min(...fly(holds(more), 0.8, {}, start).log.map(({ over }) => over));
    expect(lowest({ yaw: 1 })).toBeLessThan(lowest({}) - 20);
  });

  it('does not turn the ship at once with a stick that is still held when it lets go', () => {
    const turned = (after: Hands) => {
      const { s } = fly(
        (one) => (one.seconds < 0.3 ? holds({ pitch: 1 })(one) : { thrust: true, ...after }),
        0.8,
        {},
        beside(60, 600),
      );
      return dot(s.nose, w.normal);
    };
    const lean = turned({});
    expect(lean).toBeGreaterThan(0.7);
    // Half a second too long: the nose has moved on, and does not go over the top.
    const s = fly(
      (one) => (one.seconds < 0.3 ? holds({ pitch: 1 })(one) : { pitch: 1, thrust: true }),
      0.65,
      {},
      beside(60, 600),
    ).s;
    const ahead = dot(s.nose, [s.vx, s.vy, s.vz]) / speedOf(s);
    expect(ahead).toBeGreaterThan(0);
    // A stick that has been to its middle turns it as ever.
    const free = fly(
      (one) =>
        one.seconds < 0.3
          ? holds({ pitch: 1 })(one)
          : { pitch: one.seconds < 0.32 ? 0 : 1, thrust: true },
      0.65,
      {},
      beside(60, 600),
    ).s;
    expect(dot(free.nose, s.nose)).toBeLessThan(0.9);
  });

  it('is a groove: the field pulls the ship back to the plane, and too far off it lets go', () => {
    const { log } = fly(holds(), 2, {}, beside(60, 600, 10));
    const highs = log.map(({ high }) => high);
    expect(Math.min(...highs)).toBeLessThan(-8);
    expect(Math.max(...highs)).toBeLessThan(11);
    // 1.7 times a lap, whatever the speed: it crosses the plane at half of that each time.
    const crossed = highs.filter((h, i) => i > 0 && h < 0 !== highs[i - 1]! < 0).length;
    expect(crossed).toBeGreaterThanOrEqual(1);
    expect(crossed).toBeLessThanOrEqual(3);
    expect(fly(holds(), 0.2, {}, beside(60, 600, 30)).of('sling')).toHaveLength(0);
    const fast = fly(holds(), 1, {}, (s) => {
      beside(60, 600, 10)(s);
      const n = w.normal;
      s.vy += 90 * n[1];
      s.vz += 90 * n[2];
    });
    expect(fast.of('slingEnd').map(({ cause }) => cause)).toEqual(['parted']);
  });

  it('is not to be had near the rim or over the whirlpool, and no sling is thrown in clear space', () => {
    const far = fly(holds(), 0.1, {}, beside(w.rim - w.radius - 20, 600));
    expect(far.s.hold).toBeNull();
    const clear = fly(holds(), 0.1, {}, beside(800, 600, 400));
    expect(clear.of('slingNo').map(({ why }) => why)).toEqual(['thin']);
    expect(clear.s.sling).toBeNull();
    // In the thin top there is gas to grip.
    const wide = w.radius + 800;
    const top = fly(holds(), 0.1, {}, beside(800, 600, 3.7 * map.thicknessOf(w, wide)));
    expect(top.s.sling).not.toBeNull();
  });

  it('says ahead why the star will let go', () => {
    const { s } = fly(holds(), 0.05, {}, (one) => {
      beside(60, 600, 10)(one);
      one.vy += 90 * w.normal[1];
      one.vz += 90 * w.normal[2];
    });
    const way = [...map.flyAhead(s, 1, { sling: true })];
    expect(way.find(({ ends }) => ends)?.ends).toBe('high');
  });
});

describe('the whirlpool', () => {
  it('has a middle that stops a fast ship without a blow, and lets it wade out at about 50 cu/s', () => {
    const { of, s } = fly(() => ({}), 1.5, {}, beside(1000, 600, 20));
    expect(of('hit')).toHaveLength(0);
    expect(of('mire')).toHaveLength(1);
    const flow = map.layerAt(w, s)!.flow;
    expect(Math.hypot(s.vx - flow[0], s.vy - flow[1], s.vz - flow[2])).toBeLessThan(20);
    expect(s.outcome).toBeNull();
    // Straight up with the engine on.
    const climb = (one: Flight): Hands => {
      Object.assign(one, { nose: [...w.normal], up: [-1, 0, 0] });
      return { thrust: true };
    };
    const up = fly(climb, 1.5, {}, beside(1000, 0, 0));
    const { lifts, high } = placeOf(up.s);
    expect(high).toBeGreaterThan(30);
    expect(lifts).toBeLessThan(130);
    const out = fly(climb, 4, {}, beside(1000, 0, 0));
    expect(out.s.isMired).toBe(false);
  });

  it('brakes a ship that clips its rim by as much gas as it flew through, and never throws it back', () => {
    const at =
      (high: number) =>
      (s: Flight): void => {
        beside(340, 0, high)(s);
        s.vx = -600;
      };
    const [deep, clip] = [fly(() => ({}), 0.6, {}, at(0)), fly(() => ({}), 0.6, {}, at(52))];
    expect(deep.of('hit')).toHaveLength(0);
    expect(speedOf(deep.s)).toBeLessThan(150);
    expect(speedOf(clip.s)).toBeGreaterThan(300);
    expect(speedOf(clip.s)).toBeLessThan(590);
    // Outward all the way.
    for (const { s } of [deep, clip]) expect(placeOf(s).over).toBeGreaterThan(w.rim - w.radius);
    const start = fly(() => ({}), 0.01, {}, at(0)).s;
    const last = [...map.flyAhead(start, 1)].at(-1)!;
    expect(last.isGas).toBe(true);
    expect(last.isHit).toBeUndefined();
  });

  it('slows a hull in its thin top by the density and the square of the speed', () => {
    const slowed = (thicknesses: number, speed: number, side = 1): number => {
      const high = thicknesses * map.thicknessOf(w, w.radius + 1000);
      const { s } = fly(() => ({}), 5 * DT, {}, beside(1000, speed, high, side));
      return (speed - speedOf(s)) / (5 * DT);
    };
    // In 1.3e-5 kg/m³ it is as much as the engine gives, less with the gas, which goes round at 83 cu/s, and more against it.
    const even = map.layerOf(w, 1.3e-5);
    const [along, against] = [slowed(even, 600), slowed(even, 600, -1)];
    expect(Math.abs(Math.min(along, against) - 120 * (517 / 600) ** 2)).toBeLessThan(6);
    expect(Math.abs(Math.max(along, against) - 120 * (683 / 600) ** 2)).toBeLessThan(6);
    expect(slowed(even, 300)).toBeLessThan(0.5 * slowed(even, 600));
    expect(slowed(map.layerOf(w, 1e-7), 600)).toBeLessThan(5);
  });
});

describe('a flight through the bowl', () => {
  it('has to be levelled: the button alone does not keep the star', () => {
    const { of, s } = fly(({ seconds }) => ({ sling: seconds > 2.4, thrust: true }), 4.4);
    expect(s.hold).toBeNull();
    expect(of('slingEnd').every(({ cause }) => cause === 'parted')).toBe(true);
    // A short pull of the nose does it, anywhere in most of a second.
    for (const at of [1.6, 1.9, 2.2]) {
      const pull = (one: Flight): Hands => ({
        ...(one.seconds < at || one.hold ? {} : lean(one, one.seconds < at + 0.2 ? 1 : 0)),
        ...{ sling: one.seconds > 2.4, thrust: one.seconds > at },
      });
      expect(fly(pull, 4.4).s.hold).not.toBeNull();
    }
  });

  it('passes close over the face with hands off, below the groove, and the gate stays shut', () => {
    const { log, of, s } = fly(() => ({}), 7);
    const lowest = log.reduce((a, b) => (b.over < a.over ? b : a));
    expect(lowest.over).toBeGreaterThan(30);
    expect(lowest.over).toBeLessThan(70);
    expect(lowest.high).toBeLessThan(-10);
    expect(of('hit')).toHaveLength(0);
    // Under the plane one of the caps shines on it all the way out, and still it is not enough.
    expect(s.charge).toBeLessThan(map.asksOf(leg));
  });

  it.each([1000, 2100])(
    'can be levelled, held and climbed out of, with a line of %d',
    (slingPull) => {
      const { of, s } = fly(pilot({ out: 3.85, lift: 0.3 }), 7, { slingPull });
      expect(of('sling')).toHaveLength(1);
      expect(of('hit')).toHaveLength(0);
      const { over, high } = placeOf(s);
      expect(over).toBeGreaterThan(1000);
      expect(high).toBeGreaterThan(100);
      expect(s.charge).toBeGreaterThan(map.asksOf(leg));
    },
  );

  it('has its gate where such a flight can end', () => {
    const times = [3.7, 3.75, 3.8, 3.85, 3.9, 3.95].flatMap((out) =>
      [0, 0.1, 0.2, 0.3].map((lift) => fly(pilot({ out, lift }), 9).s),
    );
    const home = times.filter(({ outcome, hits }) => outcome === 'arrived' && hits === 0);
    expect(home.length).toBeGreaterThanOrEqual(3);
  });

  it('ends at the rim for a pilot who does not climb', () => {
    const { of, s } = fly((one) => (one.seconds >= 3.8 ? {} : pilot({ out: 9 })(one)), 9);
    expect(of('mire')).toHaveLength(1);
    // The rim is no springboard to the gate.
    expect(s.outcome).toBeNull();
    expect(speedOf(s)).toBeLessThan(250);
  });
});

describe('the star that is fed harder', () => {
  const furnace = makeBowl('furnace');
  /** Levels out, holds on with the stick to one side for a while, climbs with the last of it and burns to the gate. */
  const round = (aside: number, out: number, press = 2.3) => {
    const s = momentum.createFlight(furnace, 0.8, { ...TUNING });
    let low = Number.POSITIVE_INFINITY;
    while (s.seconds < 8 && s.outcome === null) {
      const t = s.seconds;
      if (s.hold) low = Math.min(low, map.spotIn(furnace.whirlpool, s).wide - w.radius);
      const hands: Hands = {
        thrust: t >= 1.9,
        pitch: (t >= 1.9 && t < 2.05) || (t >= out - 0.3 && t < out) ? 1 : 0,
        sling: t >= press && t < out,
        yaw: t >= press && t < 3.3 ? aside : 0,
      };
      momentum.stepFlight(s, { ...momentum.idle(), ...hands }, DT);
    }
    return { s, low };
  };

  it('opens its gate for a turn where its caps show, and not for the faster one under them', () => {
    const rise = map.capsRiseAt(furnace.whirlpool);
    const [deep, high] = [round(1, 3.6), round(-0.5, 3.78)];
    expect(deep.low).toBeLessThan(rise - 20);
    expect(high.low).toBeGreaterThan(rise + 10);
    const asks = map.asksOf(furnace);
    expect(deep.s.charge).toBeLessThan(asks);
    expect(deep.s.outcome).toBeNull();
    expect(high.s.charge).toBeGreaterThan(1.1 * asks);
    expect(high.s.outcome).toBe('arrived');
  });

  it('catches a ship whose pilot has pressed over the dome already', () => {
    // At this moment the ship is inside the rim, and the curtains are still under it.
    const { s } = round(0, 3.7, 2.3);
    expect(s.slings).toBe(1);
  });
});
