// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as crossing from '@/sim/crossing';
import { type CrossingDisplay, createCrossingDisplay } from '@/ui/race/crossing';
import { displayPlan } from './crossing/choices';

const { crossingAt, planCrossing } = crossing;
type Crossing = crossing.Crossing;

const FRAME = 1 / 20;

const planOf = (c: Crossing) => displayPlan(crossing, c, null);

describe('the display of a crossing, fed by its sums', () => {
  let mount: HTMLElement;
  let display: CrossingDisplay;
  const text = (selector: string) => mount.querySelector(selector)?.textContent ?? '';
  const number = (selector: string) =>
    Number(
      text(selector)
        .replace(/,/g, '')
        .match(/\d+(\.\d+)?/)?.[0],
    );

  beforeEach(async () => {
    vi.useFakeTimers();
    mount = document.createElement('div');
    document.body.append(mount);
    await act(() => {
      display = createCrossingDisplay(mount);
    });
  });
  afterEach(() => {
    display.dispose();
    mount.remove();
    vi.useRealTimers();
  });

  /** Flies one crossing and gives back every line of the computer, in order. */
  async function fly(c: Crossing): Promise<string[]> {
    const lines: string[] = [];
    await act(() => display.start(planOf(c)));
    for (let t = 0; t < c.aboard + 5; t += FRAME) {
      const now = crossingAt(c, t);
      await act(() => display.update({ ...now, isTurning: now.turned > 0 && now.turned < 1 }));
      const line = text('.crossing-line');
      if (line && line !== lines.at(-1)) lines.push(line);
      // Half of the last digit shown, and a hair for the rounding of the number itself.
      expect(Math.abs(number('.race-speed') - now.level)).toBeLessThan(0.0501);
      expect(Math.abs(number('.race-arrive') - now.secondsLeft)).toBeLessThan(0.0501);
      if (now.yearsOutside >= 1) {
        const half = now.yearsOutside < 99.95 ? 0.0501 : 0.501;
        expect(text('.crossing-outside')).toContain('years');
        expect(Math.abs(number('.crossing-outside b') - now.yearsOutside)).toBeLessThan(half);
      }
      await act(() => void vi.advanceTimersByTime(FRAME * 1000));
    }
    return lines;
  }

  it.each([4, 1000, 27000])(
    'shows every number to its last digit over %i light-years',
    async (d) => {
      for (const charge of [1, 4, 16]) await fly(planCrossing(d, charge));
    },
  );

  it("says the computer's lines in the order of a crossing at the gate's mark", async () => {
    expect(await fly(planCrossing(4, 1))).toEqual([
      'The gate sets your course. 4 light-years to the next star.',
      'Energy spent. Coasting at level 24.5.',
      'Turning to brake.',
      'Braking.',
      'Arrived. 21.3 seconds for us. 4.0 years outside.',
      'The drive is empty. This star will fill it.',
    ]);
  });

  it('keeps to what can be read when the coast is short, or there is none', async () => {
    const short = await fly(planCrossing(4, 8));
    expect(short.slice(1, 3)).toEqual(['Energy spent. Coasting at level 27.5.', 'Braking.']);
    const full = await fly(planCrossing(4, 16));
    expect(full[1]).toBe('Braking.');
  });

  it('cuts the timeline as the plan does', async () => {
    const c = planCrossing(4, 1);
    await act(() => display.start(planOf(c)));
    await act(() => display.card(true));
    expect(text('.crossing-card header')).toBe('aboard21.3 soutside4.0 yearstop speedlevel 24.5');
    expect(text('.crossing-parts .is-coast')).toBe('Coast10.0 s aboard3.8 years outside');
    expect(text('.race-tip')).toBe('With twice the charge: 16.4 s');
    await act(() => display.start(planOf(planCrossing(4, 16))));
    await act(() => display.card(true));
    expect(mount.querySelector('.race-tip')).toBeNull();
  });
});
