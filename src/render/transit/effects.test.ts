import { describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '@/contracts';
import { transit } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import { TransitEffects } from './effects';
import { TransitMarks } from './marks';
import { SpinPower } from './power';
import { launch } from './shots/flights';
import { StageFrame } from './stage';

const { fxDock, fxSunlike } = transit;

/** Marks drawn by the effects of one release, with +0.10 wound up. */
function marksAfter(
  over: Partial<Extract<GameEvent, { type: 'tetherRelease' }>>,
  dock = false,
  before: GameEvent[] = [],
) {
  const spec = dock ? { ...fxDock, dock: { ...fxDock.dock!, maxRelBeta: 0.25 } } : fxSunlike;
  const s = launch(spec, { x: 0, y: -200, w: 0.5, bearing: 0 });
  const f = new StageFrame(spec);
  f.update(s, s, 1);
  const marks = new TransitMarks({ value: 0 });
  Object.assign(marks.wound, { x: 5, y: 5, height: 3, value: 0.1 });
  const effects = new TransitEffects(marks.wound);
  const event = { body: 0, dw: 0.1, w: 0.5, bearing: 0, forced: false, quality: 'good', ...over };
  effects.handle(
    [...before, { type: 'tetherRelease', ...event } as GameEvent],
    f,
    new SpinPower(),
    0,
  );
  const digit = vi.spyOn(marks.glyphs, 'digit');
  marks.begin(f);
  effects.draw(marks, f, false);
  marks.end();
  const shown = digit.mock.calls;
  return { shown, glyphs: marks.glyphs.count, shake: effects.shake, punch: effects.punch };
}

describe('TransitEffects on a release', () => {
  it('grows with the gain', () => {
    const small = marksAfter({ dw: 0.05 });
    const big = marksAfter({ dw: 0.5 });
    expect(big.glyphs).toBeGreaterThan(small.glyphs);
    expect(big.shake).toBeGreaterThan(small.shake);
    expect(big.punch).toBeGreaterThan(small.punch);
  });

  it('shatters the wind-up on a bad release or an overheated line, not on a stun', () => {
    const kept = marksAfter({ dw: -0.1 }).glyphs;
    expect(marksAfter({ dw: -0.1, quality: 'bad' }).glyphs).toBeGreaterThan(kept + 15);
    expect(marksAfter({ dw: -0.1, forced: true }).glyphs).toBe(kept);
    const hot = marksAfter({ dw: -0.1, forced: true }, false, [
      { type: 'tetherOverheat', body: 0 },
    ]);
    expect(hot.glyphs).toBeGreaterThan(kept + 15);
  });

  it('rewards braking for a dock and not speeding up', () => {
    const brake = marksAfter({ dw: -0.3, quality: 'bad' }, true);
    const rush = marksAfter({ dw: 0.3, quality: 'perfect' }, true);
    expect(brake.punch).toBeGreaterThan(0.3);
    expect(rush.punch).toBe(0);
    expect(brake.glyphs).toBeGreaterThan(rush.glyphs);
  });

  it('shows only the newest count of a pickup chain', () => {
    const s = launch(fxSunlike, { x: 0, y: -200, w: 0.5, bearing: 0 });
    const f = new StageFrame(fxSunlike);
    f.update(s, s, 1);
    const marks = new TransitMarks({ value: 0 });
    const effects = new TransitEffects(marks.wound);
    const count = (combos: number[]) => {
      const events = combos.map(
        (combo): GameEvent => ({
          type: 'pickup',
          kind: 'scrap',
          amount: 1,
          id: 0,
          x: 0,
          y: 0,
          z: 0,
          combo,
        }),
      );
      effects.handle(events, f, new SpinPower(), 9);
      marks.begin(f);
      effects.draw(marks, f, false);
      return marks.glyphs.count;
    };
    const plain = count([1]);
    expect(count([2]) - plain).toBe(2);
    expect(count([2, 3, 4]) - 3 * plain).toBe(2);
  });

  it('shows a lost wind-up as a loss, never as a gain', () => {
    const { shown } = marksAfter({ dw: -0.1, forced: true }, false, [
      { type: 'tetherOverheat', body: 0 },
    ]);
    expect(shown.map(([ch]) => ch).join('')).toBe('-0.10');
    for (const [, , , , , color] of shown) expect(color).toBe(GAME_COLORS.loss);
  });
});
