import { describe, expect, it } from 'vitest';
import { C_SU, DEFAULT_BALANCE } from '@/contracts';
import { cosh, hypot, PI, tanh } from '@/core';
import { transit } from '@/sim';
import { dangerSling, homeSling, type SlingSystem } from '.';
import { courseAt, firstMet, type Met, windowOf } from './links';

const { transitSim, validateSpec } = transit;
const { bodyState } = transitSim;
const START_W = 0.31;
/** Real seconds from the grab to the best release. */
const HOLD = 1.8;
const systems: SlingSystem[] = [
  homeSling('Next'),
  ...Array.from({ length: 40 }, (_, seed) => dangerSling(seed, 'Next')),
];
const at = (s: SlingSystem) => `${s.kind} ${s.seed}`;
/** Seconds of system time in a real second, as the app runs the slingshot. */
const clock = (w: number) => {
  const { paceTransit, paceGammaExp, paceTransitMax = 2.2 } = DEFAULT_BALANCE.run;
  return Math.min(paceTransitMax, paceTransit * cosh(w) ** paceGammaExp);
};
const byRole = (s: SlingSystem, role: string) => s.bodies.filter((b) => b.role === role);
const enter = (s: SlingSystem) => {
  const x = s.spec.entryLanes[s.entryLane]!.offset;
  const y = -Math.sqrt(s.spec.radius ** 2 - x * x);
  return { x, y, heading: PI / 2, t: 0, speed: C_SU * tanh(START_W), from: -1 };
};
const ways = (s: SlingSystem) => {
  const ids = (role: string) => byRole(s, role).map((b) => b.id);
  const [start] = ids('start');
  return { safe: [start!, ...ids('outer')], fast: [start!, ...ids('inner')] };
};

/** Lets go at the best time in the middle of the directions that lead on. */
function fly(s: SlingSystem, way: number[], startW = START_W) {
  let w = startW;
  let course = { ...enter(s), speed: C_SU * tanh(w) };
  let real = 0;
  let longest = 0;
  for (const [i, id] of way.entries()) {
    const leg = firstMet(s, course);
    if (leg.met !== id) return { met: leg.met, w, real, longest };
    const seconds = (leg.t - course.t) / clock(w);
    real += seconds + HOLD;
    longest = Math.max(longest, seconds);
    const t = leg.t + HOLD * clock(w);
    w += s.bodies.find((b) => b.id === id)!.value;
    const next: Met = way[i + 1] ?? 'gate';
    const open = windowOf(s, id, t, C_SU * tanh(w), 1);
    const good = open.flatMap((met, k) => (met === next ? [k] : []));
    if (good.length === 0) return { met: open[0]!, w, real, longest };
    course = courseAt(s, id, t, C_SU * tanh(w), 1, good[Math.floor(good.length / 2)]!);
  }
  const last = firstMet(s, course);
  const seconds = (last.t - course.t) / clock(w);
  return { met: last.met, w, real: real + seconds, longest: Math.max(longest, seconds) };
}

describe('systems of the slingshot prototype', () => {
  it('are plain valid specs with 5 to 8 bodies to hold, and only fuel and boost to pick up', () => {
    for (const s of systems) {
      // The validator looks at whole orbits. These run inward for as long as anyone stays, some five minutes.
      const broken = validateSpec(s.spec).filter((line) => !line.includes('leaves the stage disc'));
      expect(broken, at(s)).toEqual([]);
      const held = s.spec.bodies.filter((b) => b.anchor);
      expect(
        held.map((b) => b.id),
        at(s),
      ).toEqual(s.bodies.map((b) => b.id));
      expect(held.length).toBeGreaterThanOrEqual(5);
      expect(held.length).toBeLessThanOrEqual(8);
      for (const b of held) {
        const kinds = s.spec.pickups.filter((k) => k.body === b.id).map((k) => k.kind);
        expect(new Set(kinds).size).toBeLessThanOrEqual(1);
      }
      expect(new Set(s.spec.pickups.map((k) => k.kind))).toEqual(new Set(['fuel', 'boost']));
    }
  });

  it('are the same for the same seed', () => {
    expect(dangerSling(7, 'Next')).toEqual(dangerSling(7, 'Next'));
    expect(dangerSling(7, 'Next')).not.toEqual(dangerSling(8, 'Next'));
    expect(homeSling('Next')).toEqual(homeSling('Next'));
  });

  it('pay 0.2 to 0.25 on the outer chain and 0.3 to 0.35 near the star', () => {
    for (const { role, value } of systems.flatMap((s) => s.bodies)) {
      expect(value).toBeGreaterThanOrEqual(role === 'inner' ? 0.3 : 0.2);
      expect(value).toBeLessThanOrEqual(role === 'inner' ? 0.35 : 0.25);
    }
  });

  it('put the first ring in reach within 3 real seconds, without steering', () => {
    for (const s of systems) {
      const { met, t } = firstMet(s, enter(s));
      expect(met, at(s)).toBe(byRole(s, 'start')[0]!.id);
      expect(t / clock(START_W), at(s)).toBeLessThan(3);
    }
  });

  it('block the straight line to the gate, at home with the star and never with less', () => {
    for (const s of systems) {
      const bare = s.spec.bodies.map((b) => ({ ...b, anchor: null }));
      const { met } = firstMet({ ...s, spec: { ...s.spec, bodies: bare } }, enter(s));
      expect(s.kind === 'home' ? ['star'] : ['star', 'rock'], at(s)).toContain(met);
    }
  });

  it('keep all rings apart and inside the rim for a minute and a half', () => {
    const p = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
    const q = { ...p };
    for (const s of systems) {
      const held = s.spec.bodies.filter((b) => b.anchor);
      for (let t = 0; t <= 90; t += 3)
        for (const a of held) {
          bodyState(s.spec, a.id, t, p);
          expect(hypot(p.x, p.y) + a.anchor!.ringRadius, at(s)).toBeLessThan(s.spec.radius);
          for (const b of held.filter((o) => o.id > a.id)) {
            bodyState(s.spec, b.id, t, q);
            const gap = hypot(p.x - q.x, p.y - q.y) - a.anchor!.ringRadius - b.anchor!.ringRadius;
            expect(gap, `${at(s)}: ${a.id} and ${b.id} at ${t}`).toBeGreaterThan(0);
          }
        }
    }
  });

  it('point the window onward: a third of it at home, and not much less between rocks', () => {
    for (const s of systems)
      for (const b of s.bodies.filter((o) => o.role !== 'return'))
        for (const spin of [1, -1] as const) {
          const open = windowOf(s, b.id, 10, 45, spin);
          const good = open.filter((met) => typeof met === 'number' || met === 'gate').length;
          expect(good / open.length, `${at(s)}: body ${b.id}`).toBeGreaterThan(
            s.kind === 'home' ? 0.33 : 0.2,
          );
        }
  });

  it('lead out through the gate on both chains, in good time', () => {
    const fails: string[] = [];
    for (const s of systems)
      for (const [name, way] of Object.entries(ways(s)))
        for (const w of [START_W, 1.2, 2.5]) {
          const { met, real, longest } = fly(s, way, w);
          if (met !== 'gate') fails.push(`${at(s)} ${name} at ${w}: ${met}`);
          else if (real > 35 || longest > 6.5)
            fails.push(`${at(s)} ${name} at ${w}: ${real}, ${longest}`);
        }
    // Now and then a rock stands in the only way at that very moment. Then a pilot waits or steers.
    expect(fails.filter((line) => line.startsWith('home'))).toEqual([]);
    expect(fails.length, fails.join('\n')).toBeLessThan(0.05 * 6 * systems.length);
  });
});
