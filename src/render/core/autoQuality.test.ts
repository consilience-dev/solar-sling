import { describe, expect, it } from 'vitest';
import { AutoQuality } from './autoQuality';
import { TIERS } from './quality';

/** Runs `seconds` of frames whose length follows from the current quality. */
function play(
  auto: AutoQuality,
  seconds: number,
  cost: (auto: AutoQuality) => number,
  { hasGpuTime = false, vsyncMs = 16.6 } = {},
) {
  const tiers = [auto.tier];
  for (let t = 0; t < seconds * 1000; ) {
    const ms = cost(auto);
    const frame = Math.max(vsyncMs, ms);
    t += frame;
    if (auto.update(frame, hasGpuTime ? ms : null) === 'tier') tiers.push(auto.tier);
  }
  return tiers;
}
const chosen = () => {
  const auto = new AutoQuality();
  auto.choose('high', 1);
  return auto;
};
const WEIGHT = { low: 0.4, medium: 0.6, high: 1, ultra: 2 };
const pixels = (full: number) => (a: AutoQuality) => full * WEIGHT[a.tier] * a.scale ** 2;

describe('AutoQuality', () => {
  it('leaves a fast machine alone', () => {
    const auto = chosen();
    expect(play(auto, 60, pixels(9))).toEqual(['high']);
    expect(auto.scale).toBe(1);
  });
  it('solves a small overload with resolution alone', () => {
    const auto = chosen();
    expect(play(auto, 60, pixels(26), { hasGpuTime: true })).toEqual(['high']);
    expect(auto.scale).toBeLessThan(1);
    expect(pixels(26)(auto)).toBeLessThan(18.6);
  });
  it('drops tiers one by one on a very slow machine, and stays there', () => {
    const auto = chosen();
    expect(play(auto, 120, pixels(220))).toEqual(['high', 'medium', 'low']);
    expect(auto.scale).toBe(TIERS.low.resolution.min);
    expect(auto.isLowered).toBe(true);
  });
  it('returns to full quality when lowering it did not help', () => {
    const auto = chosen();
    // A power saver caps the browser at 30 frames per second.
    const capped = { vsyncMs: 33.3 };
    // The first try only touches the resolution, the second goes all the way, then it rests for ten minutes.
    expect(play(auto, 20, () => 5, capped)).toEqual(['high']);
    expect(auto.scale).toBe(1);
    expect(play(auto, 40, () => 5, capped)).toEqual(['high', 'medium', 'low', 'high']);
    expect(play(auto, 500, () => 5, capped)).toEqual(['high']);
    expect(auto.scale).toBe(1);
  });
  it('still drops tiers when a first try at the resolution was hidden by vsync', () => {
    const auto = chosen();
    // 32 ms of work needs half the frames: only a lower tier gets under 16.6 ms.
    const cost = (a: AutoQuality) => (a.tier === 'high' ? 14 + 18 * a.scale ** 2 : 12);
    const vsync = (a: AutoQuality) => 16.6 * Math.ceil(cost(a) / 16.6);
    play(auto, 60, vsync);
    expect(auto.tier).toBe('medium');
  });
  it('comes back once the GPU has room again, and waits longer each time', () => {
    const auto = chosen();
    const gpu = { hasGpuTime: true };
    play(auto, 20, pixels(60), gpu);
    expect(auto.tier).toBe('medium');
    expect(play(auto, 30, pixels(4), gpu)).toEqual(['medium', 'high']);
    play(auto, 20, pixels(60), gpu);
    expect(play(auto, 30, pixels(4), gpu)).toEqual(['medium']);
  });
  it('gives a fine display more pixels than a plain one only when the machine has room for them', () => {
    // Work follows the pixels that are really drawn.
    const work = (full: number) => (a: AutoQuality) => full * WEIGHT[a.tier] * a.density ** 2;
    const onRetina = () => {
      const auto = chosen();
      auto.setDisplay(2);
      return auto;
    };
    const strong = onRetina();
    expect(strong.density).toBeCloseTo(1);
    play(strong, 6, work(4), { hasGpuTime: true });
    expect(strong.density).toBeCloseTo(TIERS.high.maxWorldDpr);
    // Where one pixel for each CSS pixel is all that it can do, it stays there.
    const busy = onRetina();
    expect(play(busy, 60, work(14), { hasGpuTime: true })).toEqual(['high']);
    expect(busy.density).toBeCloseTo(1);
    // A slow one goes as low as on a plain display, and no lower, before the tier drops.
    const slow = onRetina();
    let least = 9;
    play(slow, 60, (a) => {
      if (a.tier === 'high') least = Math.min(least, a.density);
      return work(60)(a);
    });
    expect(least).toBeCloseTo(TIERS.high.resolution.min);
    expect(slow.tier).not.toBe('high');
  });
  it('starts over when the player chooses a tier', () => {
    const auto = chosen();
    play(auto, 60, pixels(220));
    auto.choose('medium', 0.8);
    expect([auto.tier, auto.scale, auto.isLowered]).toEqual(['medium', 0.8, false]);
  });
});
