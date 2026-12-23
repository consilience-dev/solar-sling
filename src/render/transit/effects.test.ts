import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@/contracts';
import { transit } from '@/sim';
import { TransitEffects } from './effects';
import { TransitMarks } from './marks';
import { SpinPower } from './power';
import { launch } from './shots/flights';
import { StageFrame } from './stage';

const { fxDock, fxSunlike } = transit;

/** Marks drawn by the effects of one release, with +0.10 wound up. */
function marksAfter(over: Partial<Extract<GameEvent, { type: 'tetherRelease' }>>, dock = false) {
  const spec = dock ? fxDock : fxSunlike;
  const s = launch(spec, { x: 0, y: -200, w: 0.5, bearing: 0 });
  const f = new StageFrame(spec);
  f.update(s, s, 1);
  const marks = new TransitMarks({ value: 0 });
  Object.assign(marks.wound, { x: 5, y: 5, height: 3, value: 0.1 });
  const effects = new TransitEffects(marks.wound);
  const event = { body: 0, dw: 0.1, w: 0.5, bearing: 0, forced: false, quality: 'good', ...over };
  effects.handle([{ type: 'tetherRelease', ...event } as GameEvent], f, new SpinPower(), 0);
  marks.begin(f);
  effects.draw(marks, f, false);
  marks.end();
  return { glyphs: marks.glyphs.count, shake: effects.shake, punch: effects.punch };
}

describe('TransitEffects on a release', () => {
  it('grows with the gain', () => {
    const small = marksAfter({ dw: 0.05 });
    const big = marksAfter({ dw: 0.5 });
    expect(big.glyphs).toBeGreaterThan(small.glyphs);
    expect(big.shake).toBeGreaterThan(small.shake);
    expect(big.punch).toBeGreaterThan(small.punch);
  });

  it('shatters the wind-up on a bad or forced release only', () => {
    const kept = marksAfter({ dw: -0.1 }).glyphs;
    expect(marksAfter({ dw: -0.1, quality: 'bad' }).glyphs).toBeGreaterThan(kept + 15);
    expect(marksAfter({ dw: -0.1, forced: true }).glyphs).toBeGreaterThan(kept + 15);
  });

  it('does not call it a loss when the ship brakes for a dock', () => {
    const plain = marksAfter({ dw: -0.1, quality: 'ok' }, true).glyphs;
    expect(marksAfter({ dw: -0.1, quality: 'bad' }, true).glyphs).toBeLessThanOrEqual(plain);
  });
});
