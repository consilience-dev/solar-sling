import { describe, expect, it } from 'vitest';
import { type BodySpec, C_SU, DT, type HazardSpec, SHIP_RADIUS_SU, ShipMode } from '@/contracts';
import { TAU } from '@/core/dmath';
import type { Mods } from '../mods';
import { TRANSIT_FIXTURES } from './fixtures';
import { releasePreview } from './motion';
import { predict } from './predict';
import { clone, hash } from './state';
import { arena, BALANCE, COAST, fly, HOLD, LOCKED, launch, masher, only, place } from './test-kit';

const ANCHOR = { ringRadius: 40, minRadius: 8 };
const withRing: Partial<BodySpec> = { radius: 4, anchor: ANCHOR };
const HARD: Partial<BodySpec> = { radius: 20, collide: 'bounce', damage: 1, kind: 'planet' };
const ring = (mods?: Mods, stats = {}) => launch(arena(withRing), 1, { ...stats, mods });

describe('without play-changing perks', () => {
  it.each(Object.keys(TRANSIT_FIXTURES))('%s flies exactly as before', (name) => {
    const { spec } = TRANSIT_FIXTURES[name as keyof typeof TRANSIT_FIXTURES];
    const zero: Mods = { whip: 0, ricochet: 0, sail: 0, after: 0, surf: 0, chain: 0 };
    const plain = launch(spec);
    const idle = launch(spec, 1, { mods: zero });
    fly(plain, 4000, masher(11));
    fly(idle, 4000, masher(11));
    // The mods themselves are part of the hash, so compare without them.
    idle.stats = plain.stats;
    expect(hash(idle)).toBe(hash(plain));
  });
});

/** A body moving at 0.1 c toward +y, so that a release has to be timed. */
const PLANET: Partial<BodySpec> = {
  ...withRing,
  orbit: { a: 100, e: 0, argPeri: 0, meanAnomaly0: 0, period: (TAU * 100) / (0.1 * C_SU), dir: 1 },
};
/** Starts against the planet's motion, so that turning around gains speed. */
const onPlanet = (mods?: Mods) =>
  place(launch(arena(PLANET), 1, { mods, maxTetherAngle: 1e9 }), 135, 0, Math.PI, 1);

/** Holds for at least half a second and on, up to the first tick on which letting go is perfect. */
function holdTillPerfect(s: ReturnType<typeof onPlanet>): void {
  fly(s, 60, HOLD);
  for (let i = 0; i < 2000; i++) {
    const [release] = only(fly(clone(s), 1), 'tetherRelease');
    if (release?.event.quality === 'perfect') return;
    fly(s, 1, HOLD);
  }
  throw new Error('no perfect release found');
}

describe('Whipcrack', () => {
  const swing = (mods?: Mods) => {
    const s = onPlanet(mods);
    holdTillPerfect(s);
    const { windUp } = s;
    return { s, windUp, release: only(fly(s, 1), 'tetherRelease')[0]!.event };
  };

  it('adds a quarter of the wind-up to a perfect release', () => {
    const { s, windUp, release } = swing({ whip: 0.25 });
    const plain = swing().s;
    expect(windUp).toBeGreaterThan(0.01);
    expect(s.w).toBeCloseTo(plain.w + windUp / 4, 9);
    expect(release).toMatchObject({ quality: 'perfect', w: s.w, dw: s.w - s.tWIn });
    expect(s.dwEarned).toBeCloseTo(plain.dwEarned + windUp / 4, 9);
  });

  it('does nothing around a body at rest, where no release can be mistimed', () => {
    const release = (mods?: Mods) => {
      const s = place(ring(mods), 35, 0, 0, 1);
      fly(s, 60, HOLD);
      fly(s, 1);
      return s.w;
    };
    expect(release({ whip: 0.25 })).toBe(release());
  });

  it('is part of what releasePreview promises, without touching the state', () => {
    const s = onPlanet({ whip: 0.25 });
    holdTillPerfect(s);
    const before = hash(s);
    const seen = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };
    expect(releasePreview(s, seen)).toBe(true);
    expect(hash(s)).toBe(before);
    fly(s, 1);
    expect(seen.w).toBeCloseTo(s.w, 12);
    expect(seen.dw).toBeCloseTo(s.w - s.tWIn, 12);
  });

  it('gives nothing when the line overheats', () => {
    const s = place(ring({ whip: 0.25 }, { maxTetherAngle: 1 }), 35, 0, 0, 1);
    while (s.mode === ShipMode.Tethered || s.tethers === 0) {
      fly(s, 1, HOLD);
    }
    expect(s.windUp).toBeGreaterThan(0.01);
    expect(s.w).toBeCloseTo(1, 9);
    expect(s.dwEarned).toBeCloseTo(0, 9);
  });
});

describe('Afterburner', () => {
  const boosted = (mods?: Mods) => {
    const s = place(ring(mods, LOCKED), 36, 0, 0, 1);
    fly(s, 5, HOLD);
    fly(s, 1, { ...HOLD, boost: true });
    return s;
  };

  it('pulls the line in by a quarter within 0.2 s, without a jump, and winds up the ship', () => {
    const s = boosted({ after: 0.25 });
    let last = s.tRadius;
    for (let i = 0; i < 24; i++) {
      fly(s, 1, HOLD);
      expect(last - s.tRadius).toBeLessThan(0.6);
      last = s.tRadius;
    }
    expect(s.tRadius).toBeCloseTo(27, 9);
    expect(s.windUp).toBeCloseTo(BALANCE.transit.windK * Math.log(4 / 3), 9);
    fly(s, 24, HOLD);
    expect(s.tRadius).toBeCloseTo(27, 9);
  });

  it('leaves the line alone without the perk, and stops at a release', () => {
    const plain = boosted();
    fly(plain, 24, HOLD);
    expect(plain.tRadius).toBeCloseTo(36, 9);
    const s = boosted({ after: 0.25 });
    fly(s, 2);
    fly(s, 20, HOLD);
    expect(s.mode).toBe(ShipMode.Tethered);
    const radius = s.tRadius;
    fly(s, 24, HOLD);
    expect(s.tRadius).toBeCloseTo(radius, 9);
  });
});

describe('Cold Line', () => {
  const COLD = { cold: 0.1 };
  const FREE_LINE = { maxTetherAngle: 1e9 };
  /** Seconds are counted from the moment the line is at its shortest. */
  function wound(mods: Mods | undefined, seconds: number) {
    const s = place(ring(mods, FREE_LINE), 35, 0, 0, 0.5);
    while (s.tRadius > ANCHOR.minRadius || s.mode !== ShipMode.Tethered) fly(s, 1, HOLD);
    const before = s.windUp;
    fly(s, Math.round(seconds / DT), HOLD);
    return s.windUp - before;
  }

  it('keeps winding up at the shortest length, slowly and only with the perk', () => {
    expect(wound(undefined, 2)).toBe(0);
    expect(wound(COLD, 2)).toBeCloseTo(2 * 0.1 * BALANCE.transit.windK, 9);
  });

  it('adds nothing while the line is still coming in', () => {
    const after = (mods?: Mods) => {
      const s = place(ring(mods, FREE_LINE), 35, 0, 0, 0.5);
      fly(s, 60, HOLD);
      return s.windUp;
    };
    expect(after(COLD)).toBe(after());
  });

  it('never winds up on the line to a dock', () => {
    const spec = {
      ...arena(withRing),
      dock: { body: 0, radius: 1, maxRelBeta: 0.01, holdSeconds: 1e9 },
    };
    const s = place(launch(spec, 1, { ...FREE_LINE, mods: COLD }), ANCHOR.minRadius, 0, 0, 0.5);
    fly(s, 200, HOLD);
    expect(s.mode).toBe(ShipMode.Tethered);
    expect(s.windUp).toBe(0);
  });
});

describe('Ricochet Plating', () => {
  const crash = (mods?: Mods) => {
    const s = place(launch(arena(HARD), 1, { mods }), 0, -40, 0, 1);
    const log = fly(s, 60);
    expect(only(log, 'collision')).toHaveLength(1);
    return { s, log };
  };

  it('makes the first bounce free and mirrors the path', () => {
    const { s, log } = crash({ ricochet: 1 });
    expect(s.w).toBeCloseTo(1, 9);
    expect(Math.abs(s.bearing)).toBeCloseTo(Math.PI, 9);
    expect(s.damageTaken).toBe(0);
    expect(only(log, 'bumper')).toHaveLength(1);
  });

  it('charges the second bounce, and every bounce without the perk', () => {
    const { s } = crash({ ricochet: 1 });
    s.invuln = 0;
    place(s, 0, -40, 0, 1);
    fly(s, 60);
    expect(s.damageTaken).toBe(1);
    expect(s.w).toBeCloseTo(1 - BALANCE.transit.crashWLoss, 9);
    expect(crash().s.damageTaken).toBe(1);
  });

  it('does not waste the charge on a bounce that would not hurt', () => {
    const s = place(launch(arena(HARD), 1, { mods: { ricochet: 1 } }), 0, -40, 0, 1);
    s.invuln = 10;
    fly(s, 60);
    expect(s._ricochets).toBe(1);
  });
});

describe('Solar Sail', () => {
  const FLARE: HazardSpec = {
    kind: 'flare',
    body: 0,
    damage: 1,
    events: [
      { t0: 0.1, warn: 0.05, angle: 0, halfWidth: 1, speed: 100, range: 150, thickness: 10 },
    ],
  };
  const wind = { kind: 'wind', body: 0, strength: 0.4, radius: 100 } as const;

  it('turns a flare from a wound into a push', () => {
    const at = (mods?: Mods) => {
      const s = place(launch(arena({}, { hazards: [FLARE] }), 1, { mods }), 60, 0, 0, 1);
      fly(s, 120);
      return s;
    };
    expect(at()).toMatchObject({ damageTaken: 1 });
    const s = at({ sail: 1 });
    expect(s.damageTaken).toBe(0);
    expect(s.w).toBeCloseTo(1.08, 9);
    expect(s.bearing).toBeCloseTo(0, 12);
  });

  it('turns the wind along the flight path, also when flying straight at the star', () => {
    const inbound = (mods?: Mods) => {
      const s = place(launch(arena({}, { fields: [wind] }), 1, { mods }), 10, -80, 0, 1);
      fly(s, 40);
      return s;
    };
    expect(inbound().w).toBeLessThan(1);
    const s = inbound({ sail: 1 });
    expect(s.w).toBeGreaterThan(1);
    expect(s.bearing).toBeCloseTo(0, 12);
  });

  it('draws speed from a heat zone, which still heats the ship', () => {
    const hot = arena({ radius: 10, heat: { radius: 60, rate: 0.2 } });
    const at = (mods?: Mods) => {
      const s = place(launch(hot, 1, { mods }), 30, -20, 0, 1);
      fly(s, 60);
      return s;
    };
    const plain = at();
    const s = at({ sail: 1 });
    expect(plain.w).toBeCloseTo(1, 9);
    expect(s.w).toBeGreaterThan(1.01);
    expect(s.heat).toBeGreaterThan(0.02);
  });

  it('shows the speed it gives on a tether in the same tick', () => {
    const hot = arena({ ...withRing, heat: { radius: 60, rate: 0.01 } });
    const s = place(launch(hot, 1, { ...LOCKED, mods: { sail: 1 } }), 30, 0, 0, 1);
    fly(s, 60, HOLD);
    const held = s.w;
    expect(held).toBeGreaterThan(1.01);
    const [release] = only(fly(s, 1), 'tetherRelease');
    expect(release!.event.w).toBeCloseTo(held, 12);
  });

  it('is what the path preview shows', () => {
    const spec = arena({}, { fields: [wind] });
    const s = place(launch(spec, 1, { mods: { sail: 1 } }), 30, -80, 0.2, 1);
    const path = new Float32Array(2);
    expect(predict(s, 60 * DT, 60, path)).toBe(1);
    fly(s, 60);
    expect(path[0]).toBeCloseTo(s.x, 4);
    expect(path[1]).toBeCloseTo(s.y, 4);
  });
});

describe('Gravity Surfer', () => {
  const surf = { surf: 0.04 };
  /** Crosses the ring in a straight line that passes `x` from the body. */
  const cross = (x: number, mods?: Mods) => {
    const s = place(ring(mods), x, -60, 0, 1);
    fly(s, 300);
    expect(s.y).toBeGreaterThan(ANCHOR.ringRadius);
    return s;
  };

  it('kicks once on the way out, more for a closer pass, without turning the ship', () => {
    const close = cross(ANCHOR.minRadius + 1, surf);
    const far = cross(ANCHOR.ringRadius - 1, surf);
    expect(cross(ANCHOR.minRadius + 1).w).toBeCloseTo(1, 9);
    expect(far.w).toBeCloseTo(1 + 0.04 * (0.4 + 0.6 / 40), 3);
    expect(close.w).toBeCloseTo(1 + 0.04 * (0.4 + (0.6 * 31) / 40), 3);
    expect(close.bearing).toBeCloseTo(0, 12);
    expect(close.dwEarned).toBeCloseTo(close.w - 1, 9);
    fly(close, 60);
    expect(close.dwEarned).toBeCloseTo(close.w - 1, 9);
  });

  it('pays nothing for a ring that was grabbed', () => {
    const s = place(ring(surf, LOCKED), 30, -20, 0, 1);
    fly(s, 20, COAST);
    fly(s, 30, HOLD);
    expect(s.tethers).toBe(1);
    const log = fly(s, 200);
    expect(only(log, 'tetherRelease')).toHaveLength(1);
    expect(Math.hypot(s.x, s.y)).toBeGreaterThan(ANCHOR.ringRadius + SHIP_RADIUS_SU);
    expect(s.w).toBeCloseTo(1, 9);
  });
});

describe('the perk event', () => {
  const fired = (log: ReturnType<typeof fly>) =>
    log
      .map(({ event }) => event as unknown as { type: string; id?: string })
      .filter((e) => e.type === 'perk')
      .map((e) => e.id);

  it('comes with a perfect Whipcrack release and with the Afterburner, once each', () => {
    const s = onPlanet({ whip: 0.25, after: 0.25 });
    s.res.boost = 1;
    fly(s, 60, HOLD);
    expect(fired(fly(s, 30, { ...HOLD, boost: true }))).toEqual(['afterburner']);
    holdTillPerfect(s);
    expect(fired(fly(s, 30))).toEqual(['whipcrack']);
  });

  it('never comes without a perk', () => {
    const s = place(ring(), 35, 0, 0, 1);
    s.res.boost = 1;
    expect(fired([...fly(s, 90, { ...HOLD, boost: true }), ...fly(s, 30)])).toEqual([]);
  });
});

describe('Chain Lightning', () => {
  const far: BodySpec = { ...arena(withRing).bodies[0]!, name: 'Far' };
  /** Two bodies on the same spot are two rings that a test can hop between. */
  const spec = arena(withRing, {}, [far]);
  const chain = { chain: 1 };

  /** Grabs, lets go for `gap` seconds and grabs the other body, `hops` times. */
  function hop(mods: Mods | undefined, hops: number, gap: number, sameBody = false) {
    const s = place(launch(spec, 1, { ...LOCKED, mods }), 30, 0, 0, 1);
    s.res.boost = 0;
    s.combo = 2;
    s.comboTimer = 1;
    fly(s, 10, HOLD);
    for (let i = 0; i < hops; i++) {
      const held = s.tBody;
      fly(s, 1);
      fly(s, Math.round(gap / DT) - 2);
      place(s, 30, 0, 0, 1);
      // Points the anchor search at the wanted body by using up the other one.
      s.sweepBody = sameBody ? 1 - held : held;
      s.tSweep = s.stats.maxTetherAngle;
      fly(s, 2, HOLD);
      expect(s.mode).toBe(ShipMode.Tethered);
      expect(s.tBody === held).toBe(sameBody);
      s.tSweep = 0;
    }
    return s;
  }

  it('gives a boost charge for the third quick catch, and only then', () => {
    expect(hop(chain, 2, 1).res.boost).toBe(0);
    expect(hop(chain, 3, 1).res.boost).toBe(1);
    expect(hop(chain, 5, 1).res.boost).toBe(1);
    expect(hop(undefined, 3, 1).res.boost).toBe(0);
  });

  it('starts over after a slow catch, and the same body is no link', () => {
    expect(hop(chain, 3, 1.7).res.boost).toBe(0);
    expect(hop(chain, 3, 1, true).res.boost).toBe(0);
  });

  it('keeps the combo alive from ring to ring', () => {
    const kept = hop(chain, 1, 1.4);
    expect(kept.combo).toBe(2);
    expect(kept.comboTimer).toBeCloseTo(BALANCE.transit.comboWindow, 1);
    expect(hop(undefined, 1, 1.4).combo).toBe(0);
  });

  it('is not started by an overheated line', () => {
    const s = place(launch(spec, 1, { ...LOCKED, mods: chain, maxTetherAngle: 0.5 }), 30, 0, 0, 1);
    s.combo = 2;
    s.comboTimer = 0.9;
    while (s.tethers === 0 || s.mode === ShipMode.Tethered) fly(s, 1, HOLD);
    expect(s.comboTimer).toBeLessThan(0.9);
    expect(s._linkUntil).toBe(0);
  });
});
