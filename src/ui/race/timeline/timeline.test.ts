// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTimeline, type RunPart, type RunTimeline, type TimelineDisplay } from './index';
import { RUN, TIMELINE_PREVIEWS } from './previews';
import { differenceText, finishText, toneOf, verdict, whereText } from './text';

const plain = (text: string | null) => (text ?? '').replaceAll('\u00a0', ' ');

describe('the words of a timeline', () => {
  it('says which run is younger and which is earlier', () => {
    const say = (ship: number, finish: number) => plain(verdict({ ship, finish }, 'last time'));
    expect(say(-3.68, 3.4)).toBe('You arrive 3.4 s later than last time, but 3.7 s younger.');
    expect(say(-3.68, -1)).toBe('You arrive 1.0 s earlier than last time, and 3.7 s younger.');
    expect(say(2, 0.01)).toBe('You arrive 2.0 s older than last time, at the same moment.');
    expect(say(0, 2)).toBe('You arrive 2.0 s later than last time, and no older or younger.');
    expect(say(0.02, -0.02)).toBe('The same as last time on both clocks.');
  });

  it('names the parts that did most for the run and against it', () => {
    const [system, over] = RUN.parts;
    const both = 'Aboard, you won 7.1 s on the crossing and lost 3.4 s at the Lighthouse.';
    const where = (...parts: RunPart[]) => plain(whereText(parts));
    expect(where(system!, over!)).toBe(both);
    expect(where(over!)).toBe('Aboard, you won 7.1 s on the crossing.');
    expect(where(system!)).toBe('Aboard, you lost 3.4 s at the Lighthouse.');
    expect(where({ ...system!, difference: { ship: 0.01, finish: 0 } })).toBe('');
    expect(where({ ...system!, difference: null })).toBe('');
  });

  it('shows no sign and no colour for a difference that reads as nothing', () => {
    expect([-0.04, 0.04, -0.06, 2].map(differenceText).map(plain)).toEqual([
      'the same',
      'the same',
      '−0.1 s',
      '+2.0 s',
    ]);
    expect([0, -1, 1].map(toneOf)).toEqual(['race-same', 'race-ahead', 'race-behind']);
  });

  it('keeps the years and the seconds of the finish line apart', () => {
    expect(finishText({ years: 9004.2, seconds: 35.74 })).toBe('9,004 years + 35.7 s');
    expect(finishText({ years: 0, seconds: 17.2 })).toBe('17.2 s');
  });
});

describe('the timeline', () => {
  let mount: HTMLElement;
  let display: TimelineDisplay;
  const show = (run: RunTimeline | null) => act(() => display.show(run));
  const texts = (selector: string) =>
    [...mount.querySelectorAll(selector)].map((node) => plain(node.textContent));

  beforeEach(async () => {
    mount = document.createElement('div');
    document.body.append(mount);
    await act(() => {
      display = createTimeline(mount);
    });
  });
  afterEach(() => {
    display.dispose();
    mount.remove();
  });

  it('adds the parts up in its last row', async () => {
    await show(RUN);
    expect(texts('tfoot td b')).toEqual(['31.5 s', '4.2 years + 17.9 s']);
    expect(texts('tfoot td small')).toEqual(['−3.7 s', '+3.4 s']);
    expect(texts('.timeline-run b')).toEqual(['31.5 s', '35.2 s']);
  });

  it('draws both runs at one scale', async () => {
    await show(RUN);
    const [mine, last] = [...mount.querySelectorAll('.timeline-bar')].map((bar) =>
      [...bar.querySelectorAll('i')].reduce((sum, i) => sum + Number.parseFloat(i.style.width), 0),
    );
    expect(last).toBeCloseTo(100, 3);
    expect(mine).toBeCloseTo((100 * 31.48) / 35.16, 3);
  });

  it('makes no comparison on a first run', async () => {
    await show(TIMELINE_PREVIEWS['timeline-first']!);
    expect(texts('td small, .race-headline')).toEqual([]);
    expect(texts('.timeline-run b')).toHaveLength(1);
  });

  it('goes away', async () => {
    await show(RUN);
    await show(null);
    expect(texts('section')).toEqual([]);
  });
});
