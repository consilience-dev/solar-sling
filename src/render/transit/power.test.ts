import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE, type TransitState } from '@/contracts';
import { transit } from '@/sim';
import { medalGoals, SpinPower, spinRate } from './power';
import { flyUntil, HOLD, launch, near } from './shots/flights';
import { StageFrame } from './stage';

const { fxDock, fxSunlike } = transit;

/** One frame of a swing around planet 3, `ticks` sim ticks long, sampled once `share` of the sweep is used up. */
function swing(share: number, ticks: number): { power: SpinPower; curr: TransitState } {
  const s = launch(fxSunlike, near(fxSunlike, 3, 30, -1.9, 0.8, 1.2));
  const f = new StageFrame(fxSunlike);
  const power = new SpinPower();
  let n = 0;
  let last = s.t;
  const { curr } = flyUntil(s, HOLD, (now) => {
    if (++n % ticks) return false;
    f.update(now, now, 1);
    power.update(now, now, f, null, now.t - last);
    last = now.t;
    return now.tSweep > share * now.stats.maxTetherAngle;
  });
  return { power, curr };
}

describe('SpinPower', () => {
  it('grows as the line reels in and the ship whirls faster', () => {
    const early = swing(0.08, 2);
    const late = swing(0.85, 2);
    expect(spinRate(late.curr)).toBeGreaterThan(1.8 * spinRate(early.curr));
    expect(early.power.level).toBeLessThan(0.5 * late.power.level);
    expect(late.power.level).toBeGreaterThan(0.45);
    expect(late.power.sweep).toBeGreaterThan(early.power.sweep);
    expect(late.power.windUp).toBeGreaterThan(early.power.windUp);
  });

  it('shows the same swing whatever the pace of the game clock', () => {
    const slow = swing(0.85, 2).power;
    const fast = swing(0.85, 6).power;
    expect(fast.level).toBeCloseTo(slow.level, 1);
    // The longer frames may overshoot the moment by a few ticks.
    expect(Math.abs(fast.sweep / slow.sweep - 1)).toBeLessThan(0.03);
    expect(fast.turned).toBeCloseTo(slow.turned, 0);
  });

  it('says when the line is fully in', () => {
    const { power, curr } = swing(0.1, 2);
    expect(power.full).toBeLessThan(0.01);
    const f = new StageFrame(fxSunlike);
    const bottom = { ...curr, tRadius: fxSunlike.bodies[3]!.anchor!.minRadius } as TransitState;
    f.update(bottom, bottom, 1);
    for (let i = 0; i < 10; i++) power.update(bottom, bottom, f, null, 0.1);
    expect(power.full).toBeGreaterThan(0.9);
  });

  it('fills the medal bar by what a release now adds, also after an earlier swing', () => {
    const { curr } = swing(0.2, 2);
    const s = transit.transitSim.clone(curr);
    s.bodyBest![s.tBody] = 0.05;
    s.dwEarned = 0.05;
    const p = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };
    let added = 0;
    for (let i = 0; i < 400 && added < 0.05; i++) {
      transit.transitSim.step(s, HOLD);
      transit.transitSim.releasePreview(s, p);
      const f = new StageFrame(fxSunlike);
      const power = new SpinPower();
      f.update(s, s, 1);
      power.update(s, s, f, p, 0.1);
      added = power.pending;
    }
    expect(added).toBeGreaterThanOrEqual(0.05);
    transit.transitSim.step(s, { ...HOLD, anchor: false });
    expect(s.dwEarned - 0.05).toBeCloseTo(added, 9);
    // A boost around a spent body pays speed, but no medal progress.
    const spent = transit.transitSim.clone(curr);
    spent.bodyBest![spent.tBody] = 9;
    transit.transitSim.step(spent, { ...HOLD, boost: true });
    const f = new StageFrame(fxSunlike);
    const power = new SpinPower();
    f.update(spent, spent, 1);
    transit.transitSim.releasePreview(spent, p);
    power.update(spent, spent, f, p, 0.1);
    expect(power.pending).toBe(0);
  });

  it('fades the trail after a release and drops the numbers at once', () => {
    const { power, curr } = swing(0.85, 2);
    const free = { ...curr, mode: 0 } as TransitState;
    const f = new StageFrame(fxSunlike);
    f.update(free, free, 1);
    power.update(free, free, f, null, 0.1);
    expect(power.windUp).toBe(0);
    expect(power.glow).toBeGreaterThan(0.5);
    for (let i = 0; i < 5; i++) power.update(free, free, f, null, 0.1);
    expect(power.glow).toBe(0);
    expect(power.level).toBeLessThan(0.05);
  });
});

describe('medalGoals', () => {
  const start = { x: 0, y: -200, w: 0.5, bearing: 0 };
  it('scales with the par and the boost factor of the system', () => {
    const plain = medalGoals(launch(fxSunlike, start))!;
    expect(plain.bronze).toBeCloseTo(0.5 * fxSunlike.dwPar, 9);
    expect(plain.gold).toBeCloseTo(DEFAULT_BALANCE.medals.gold * fxSunlike.dwPar, 9);
    const rich = medalGoals(launch(Object.assign({ ...fxSunlike }, { boostFactor: 2 }), start))!;
    expect(rich.silver).toBeCloseTo(2 * plain.silver, 9);
  });
  it('has none where the goal is to dock', () => {
    expect(medalGoals(launch(fxDock, start))).toBeNull();
  });
});
