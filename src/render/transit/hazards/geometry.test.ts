import { describe, expect, it } from 'vitest';
import type { FieldSpec, HazardSpec, SystemSpec, TransitState } from '@/contracts';
import { DEFAULT_BALANCE, DT, SHIP_RADIUS_SU } from '@/contracts';
import { wrapPi } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import { transit } from '@/sim';
import { beamAngle, flareAt, gwavePhase, rockAngle, shellFront } from './geometry';

const { bodyState } = transit.transitSim;
type Kind<K extends HazardSpec['kind']> = Extract<HazardSpec, { kind: K }>;
const find = <K extends HazardSpec['kind']>(spec: SystemSpec, kind: K) =>
  spec.hazards.find((h) => h.kind === kind) as Kind<K>;

const COAST = { anchor: false, steer: 0, boost: false };
const blank = () => ({ x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
const now = { stage: 'idle', warned: 0, front: 0 } as Parameters<typeof flareAt>[3];

/** Puts a fresh ship at a point around a body, lets the real sim run one tick and returns the result. */
function tick(spec: SystemSpec, body: number, t: number, d: number, angle: number): TransitState {
  const { ship, run } = DEFAULT_BALANCE;
  const entry = { lane: 0, w: run.minW };
  const s = transit.transitSim.create(spec, entry, ship, run.start, DEFAULT_BALANCE);
  const at = bodyState(spec, body, t, blank());
  s.t = t;
  s.x = at.x + d * Math.cos(angle);
  s.y = at.y + d * Math.sin(angle);
  transit.transitSim.step(s, COAST);
  return s;
}
/** Where the ship ended up, seen from the body. */
function polar(s: TransitState, body: number) {
  const at = bodyState(s.spec, body, s.t, blank());
  return { at, d: Math.hypot(s.x - at.x, s.y - at.y), psi: Math.atan2(s.y - at.y, s.x - at.x) };
}
const hurtBy = (s: TransitState, cause: string) =>
  s.events.some((e) => e.type === 'damage' && e.cause === cause);

/** Compares the sim with the drawn shape at many points. Both answers have to occur often. */
function agree(samples: number, probe: (i: number) => { hit: boolean; drawn: boolean }): void {
  let hits = 0;
  for (let i = 0; i < samples; i++) {
    const { hit, drawn } = probe(i);
    expect(hit, `sample ${i}`).toBe(drawn);
    if (hit) hits++;
  }
  expect(hits).toBeGreaterThan(samples * 0.1);
  expect(hits).toBeLessThan(samples * 0.9);
}

describe('drawn hazards and the sim agree', () => {
  it('beams', () => {
    const spec = transit.fxPulsar;
    const h = find(spec, 'beam');
    const rng = makeRng(1);
    agree(400, () => {
      const t = rng.range(0, 60);
      const beam = rng.int(0, h.count - 1);
      const s = tick(
        spec,
        h.body,
        t,
        rng.range(20, 320),
        beamAngle(h, beam, t) + rng.range(-0.2, 0.2),
      );
      const { d, psi } = polar(s, h.body);
      let drawn = false;
      for (let i = 0; i < h.count; i++) {
        const off = Math.abs(wrapPi(psi - beamAngle(h, i, s.t)));
        drawn ||= off <= h.halfWidth + SHIP_RADIUS_SU / d && d <= h.length;
      }
      return { hit: hurtBy(s, 'beam'), drawn };
    });
  });

  it('flare fronts', () => {
    const spec = transit.fxFlare;
    const h = find(spec, 'flare');
    const rng = makeRng(2);
    agree(400, () => {
      const e = rng.pick(h.events);
      const t = e.t0 + rng.range(-1, 6);
      const surface = bodyState(spec, h.body, t, blank()).radius;
      const front = flareAt(e, surface, t, now).front;
      const s = tick(spec, h.body, t, front + rng.range(-8, 8), e.angle + rng.range(-0.6, 0.6));
      const { at, d, psi } = polar(s, h.body);
      const drawn = h.events.some((f) => {
        const { stage, front: rf } = flareAt(f, at.radius, s.t, now);
        const inBand = Math.abs(d - rf) <= f.thickness / 2 + SHIP_RADIUS_SU;
        return stage === 'front' && inBand && Math.abs(wrapPi(psi - f.angle)) <= f.halfWidth;
      });
      return { hit: hurtBy(s, 'flare'), drawn };
    });
  });

  it('the shell', () => {
    const spec = transit.fxShell;
    const h = find(spec, 'shell');
    const rng = makeRng(3);
    agree(400, () => {
      const t = rng.range(h.t0 - 1, h.t0 + h.maxRadius / h.speed + 1);
      const s = tick(
        spec,
        h.body,
        t,
        Math.max(9, shellFront(h, t) + rng.range(-9, 9)),
        rng.range(-3, 3),
      );
      const front = shellFront(h, s.t);
      const drawn =
        front > 0 && front < h.maxRadius && Math.abs(polar(s, h.body).d - front) <= h.thickness / 2;
      return { hit: s.events.some((e) => e.type === 'shellHit'), drawn };
    });
  });

  it('belt rocks', () => {
    const spec = transit.fxBelt;
    const h = find(spec, 'belt');
    const rng = makeRng(4);
    agree(400, () => {
      const t = rng.range(0, 90);
      const rock = rng.int(0, h.rocks.length - 1);
      const { r } = h.rocks[rock]!;
      const s = tick(
        spec,
        h.body,
        t,
        r + rng.range(-3, 3),
        rockAngle(h, rock, t) + rng.range(-3, 3) / r,
      );
      const { at } = polar(s, h.body);
      const drawn = h.rocks.map((k, i) => {
        const a = rockAngle(h, i, s.t);
        const gap = Math.hypot(s.x - at.x - k.r * Math.cos(a), s.y - at.y - k.r * Math.sin(a));
        return gap <= k.radius + SHIP_RADIUS_SU ? 1 : 0;
      });
      expect(Array.from(s.rockGone)).toEqual(drawn);
      return { hit: s.rockGone.includes(1), drawn: drawn.includes(1) };
    });
  });

  it('jets', () => {
    const spec = transit.fxJet;
    const jets = spec.hazards.filter((h) => h.kind === 'jet');
    const rng = makeRng(6);
    agree(400, () => {
      const h = rng.pick(jets);
      const [t, d, angle] = [rng.range(0, 60), rng.range(12, 350), h.angle + rng.range(-0.3, 0.3)];
      const calm = tick({ ...spec, hazards: [] }, h.body, t, d, angle);
      const s = tick(spec, h.body, t, d, angle);
      const at = polar(s, h.body);
      const drawn = jets.some(
        (j) =>
          at.d >= j.innerRadius &&
          at.d <= j.length &&
          Math.abs(wrapPi(at.psi - j.angle)) <= j.halfWidth,
      );
      return { hit: s.px !== calm.px || s.py !== calm.py, drawn };
    });
  });

  it('gravitational waves push outward on the drawn crests', () => {
    const spec = transit.fxRipples;
    const f = spec.fields.find((k) => k.kind === 'gwave') as Extract<FieldSpec, { kind: 'gwave' }>;
    const rng = makeRng(5);
    for (let i = 0; i < 100; i++) {
      const [t, d, angle] = [rng.range(0, 40), rng.range(120, 220), rng.range(-3, 3)];
      const before = tick({ ...spec, fields: [] }, f.body, t, d, angle);
      const after = tick(spec, f.body, t, d, angle);
      const push =
        ((after.px - before.px) * Math.cos(angle) + (after.py - before.py) * Math.sin(angle)) / DT;
      // The sim holds speed above a minimum, so only the sign and the peak are compared.
      const wave = Math.cos(gwavePhase(f, angle, d, t));
      if (Math.abs(wave) > 0.2) expect(Math.sign(push)).toBe(Math.sign(wave));
    }
  });
});

describe('spec numbers', () => {
  it('beam i starts at phase0 + i turns / count and turns by angVel', () => {
    const h = find(transit.fxPulsar, 'beam');
    expect(beamAngle(h, 0, 0)).toBeCloseTo(0.3, 12);
    expect(beamAngle(h, 1, 0)).toBeCloseTo(0.3 - Math.PI, 12);
    expect(beamAngle(h, 0, 2)).toBeCloseTo(1.4, 12);
  });

  it('a flare warns, runs and burns out at its range', () => {
    // t0 4, warn 1.5, speed 45, range 240, star radius 9.
    const e = find(transit.fxFlare, 'flare').events[0]!;
    const at = (t: number) => ({ ...flareAt(e, 9, t, now) });
    expect(at(2.4).stage).toBe('idle');
    expect(at(3.25)).toEqual({ stage: 'warn', warned: 0.5, front: 9 });
    expect(at(5)).toEqual({ stage: 'front', warned: 1, front: 54 });
    expect(at(9.1).stage).toBe('front');
    expect(at(9.2).stage).toBe('spent');
  });

  it('inner rocks lap outer ones by Kepler', () => {
    const base = find(transit.fxBelt, 'belt');
    const rocks = [55, 220].map((r) => ({ r, angle0: 0.5, radius: 1 }));
    const h = { ...base, rocks };
    expect(rockAngle(h, 1, 3) - 0.5).toBeCloseTo(3 * base.angVelRef, 12);
    expect(rockAngle(h, 0, 3) - 0.5).toBeCloseTo(8 * 3 * base.angVelRef, 12);
    expect(rockAngle({ ...h, dir: -1 }, 1, 3) - 0.5).toBeCloseTo(-3 * base.angVelRef, 12);
  });

  it('wave crests travel outward', () => {
    const f = {
      kind: 'gwave',
      body: 0,
      amplitude: 1,
      wavelength: 90,
      omega: 1,
      radius: 300,
    } as const;
    // A crest at distance d has moved out by omega * wavelength / PI per second.
    expect(gwavePhase(f, 0.3, 100 + 90 / Math.PI, 1)).toBeCloseTo(gwavePhase(f, 0.3, 100, 0), 9);
  });
});
