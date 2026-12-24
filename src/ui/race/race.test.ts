// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRaceDisplay, type FlightData, type RaceDisplay, type ResultData } from './index';
import {
  bestText,
  clockText,
  gapText,
  gapTone,
  headline,
  hitsText,
  lightRange,
  parText,
  partsText,
  percent,
  returnsText,
  titleOf,
  yearsText,
} from './text';

const FLIGHT: FlightData = {
  speed: 184,
  rings: { taken: 3, of: 6 },
  seconds: 27.46,
  fuel: 0.62,
  isReserve: false,
  hull: 3,
  hullOf: 4,
  hits: 0,
  lightShare: 0.78,
};
const PILOT = {
  id: 'pilot',
  name: 'Pilot',
  color: '#6fb7ff',
  seconds: 49.6,
  missed: 0,
  gap: -1.3,
  isBeaten: true,
  canWatch: true,
};
const RESULT: ResultData = {
  outcome: 'arrived',
  seconds: 48.3,
  rings: { taken: 6, of: 6 },
  hits: 0,
  isSafe: false,
  par: null,
  medal: { name: 'Pilot', tone: 'silver' },
  best: null,
  isBest: true,
  against: 'pilot',
  rivals: [PILOT],
  start: { share: 0.66, yearsPerYear: 0.88 },
  end: { share: 0.85, yearsPerYear: 1.61 },
  tip: 'Turn early.',
  uncounted: '',
  report: 'the numbers',
};

describe('the words of a race', () => {
  it('gives a gap that reads as nothing no colour', () => {
    expect([-0.04, 0.04, -0.06, 0.06].map(gapTone)).toEqual(['', '', 'race-ahead', 'race-behind']);
  });

  it('says the hits first where a ship cannot be wrecked, and a clean flight as one', () => {
    expect(titleOf({ ...RESULT, hits: 5 })).toBe('You arrived');
    expect(titleOf({ ...RESULT, hits: 5, isSafe: true })).toBe('You arrived with 5 hits');
    expect(titleOf({ ...RESULT, hits: 0, isSafe: true })).toBe('A clean flight');
    expect(titleOf({ ...RESULT, hits: 0, returns: 1, isSafe: true })).toBe('You arrived');
    expect([1, 2].map(returnsText)).toEqual(['1 return', '2 returns']);
  });

  it('says whether the par was beaten: with every ring, and with few hits where that is asked', () => {
    const par = { seconds: 51, hits: null };
    expect(parText(RESULT)).toBe('');
    // Each is cut to its tenth, and the two still add up.
    expect(partsText({ seconds: 27.36 }, 11.69)).toBe('gate 11.6 + crossing 15.7 s');
    expect(parText({ ...RESULT, par, hits: 5 })).toBe('Par 51.0 s: beaten');
    expect(parText({ ...RESULT, par, seconds: 52 })).toBe('Par 51.0 s');
    expect(parText({ ...RESULT, par, rings: { taken: 5, of: 6 } })).toBe('Par 51.0 s');
    const strict = { ...par, hits: 1 };
    expect(parText({ ...RESULT, par: strict, hits: 1 })).toBe('Par 51.0 s: beaten');
    expect(parText({ ...RESULT, par: strict, hits: 2 })).toBe(
      'Par 51.0 s: beaten only with 1 hit or none',
    );
  });

  it('gives light speed as many nines as it takes, and never all of it', () => {
    expect([0.66, 0.984, 0.995, 0.9995, 0.99999].map(percent)).toEqual([
      '66%',
      '98%',
      '99.5%',
      '99.95%',
      '99.999%',
    ]);
    expect(percent(0.9999999999)).not.toBe('100%');
  });

  it('shortens light-years per ship year as they grow', () => {
    expect([0.883, 9.996, 12.34, 99.96, 250.4].map(yearsText)).toEqual([
      '0.88',
      '10.0',
      '12.3',
      '100',
      '250',
    ]);
    expect(lightRange(RESULT.start, RESULT.end)).toEqual([
      '66% to 85% of light speed',
      '0.88 to 1.61 light-years per ship year',
    ]);
    expect(lightRange(RESULT.start, RESULT.start)).toEqual([
      '66% of light speed',
      '0.88 light-years per ship year',
    ]);
  });

  it('counts time in tenths, and signs a gap', () => {
    expect([0, 27.46, 59.99, 60, 83.21].map(clockText)).toEqual([
      '0.0',
      '27.4',
      '59.9',
      '1:00.0',
      '1:23.2',
    ]);
    expect([0.42, -0.42, -0.01].map(gapText)).toEqual(['+0.4 s', '−0.4 s', '0.0 s']);
    expect([0, 1, 2].map(hitsText)).toEqual(['No hits', '1 hit', '2 hits']);
  });

  it('says missed rings before any time', () => {
    const rings = { taken: 4, of: 6 };
    const missed = (gap: number) =>
      headline({ ...RESULT, rings, rivals: [{ ...PILOT, gap, isBeaten: false }] });
    expect(missed(-5)).toBe('You arrived 5.0 s before the Pilot, but you missed 2 rings.');
    expect(missed(3)).toBe('You missed 2 rings.');
  });

  it('names who was faster, and who missed a ring', () => {
    const against = (change: Partial<typeof PILOT>) =>
      headline({ ...RESULT, rivals: [{ ...PILOT, ...change }] });
    expect(against({})).toBe('You beat the Pilot by 1.3 s.');
    expect(against({ gap: 2, isBeaten: false })).toBe('Every ring. The Pilot was faster by 2.0 s.');
    expect(against({ gap: 2, missed: 1 })).toBe('You beat the Pilot: it missed 1 ring.');
    expect(against({ name: 'Your best' })).toBe('You beat your best by 1.3 s.');
    expect(headline({ ...RESULT, against: null })).toBe('Every ring, a full time.');
    expect(headline({ ...RESULT, outcome: 'wrecked', rings: { taken: 1, of: 6 } })).toBe(
      'The hull gave out after 1 of 6 rings.',
    );
  });

  it('compares with the best before, or says why the flight does not count', () => {
    const best = { seconds: 50.1, missed: 0 };
    expect(bestText(RESULT)).toBe('Your first time here.');
    expect(bestText({ ...RESULT, best })).toBe('Your best yet, by 1.8 s.');
    expect(bestText({ ...RESULT, best: { seconds: 40, missed: 2 } })).toBe(
      'Your best yet: more rings than before.',
    );
    expect(bestText({ ...RESULT, best, isBest: false })).toBe('Your best is 50.1 s.');
    expect(bestText({ ...RESULT, uncounted: 'Practice.' })).toBe('Practice.');
  });
});

describe('the display of a race', () => {
  let mount: HTMLElement;
  let display: RaceDisplay;
  const actions = { again: vi.fn(), next: vi.fn(), watch: vi.fn() };
  const text = (selector: string) =>
    (mount.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const update = (extra: Partial<FlightData> = {}) =>
    act(() => display.update({ ...FLIGHT, ...extra }));
  const chosen = () => document.activeElement?.textContent?.trim();
  const send = (type: string, key: string, repeat = false) => {
    const e = new KeyboardEvent(type, { key, repeat, bubbles: true, cancelable: true });
    document.activeElement?.dispatchEvent(e);
    return e.defaultPrevented;
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mount = document.createElement('div');
    document.body.append(mount);
    await act(() => {
      display = createRaceDisplay(mount, actions);
    });
    await update();
  });
  afterEach(() => {
    display.dispose();
    mount.remove();
    vi.useRealTimers();
  });

  it('shows the ship, the rings and the clock', async () => {
    expect(text('.race-speed')).toBe('speed185');
    expect(text('.race-clock')).toBe('27.4');
    expect(text('.race-count')).toBe('3/6');
    expect(text('.race-light')).toBe('78% of light speed');
    expect(mount.querySelectorAll('.race-pips--hull .is-on')).toHaveLength(3);
    await update({ isReserve: true, fuel: 0 });
    expect(text('.race-fuel')).toBe('reserve');
  });

  it('shows for a moment what going back has put on the clock', async () => {
    expect(mount.querySelector('.race-added')).toBeNull();
    await update({ seconds: 30, added: 3 });
    expect(text('.race-added')).toBe('+3 s');
    // A slow computer takes longer over the same moment.
    await act(() => void vi.advanceTimersByTime(9000));
    await update({ seconds: 31.9, added: 3 });
    expect(text('.race-added')).toBe('+3 s');
    await update({ seconds: 32.1, added: 3 });
    expect(mount.querySelector('.race-added')).toBeNull();
    await update({ seconds: 40, added: 6 });
    expect(text('.race-added')).toBe('+3 s');
    // A new flight begins with nothing added.
    await update({ seconds: 0, added: 0 });
    expect(mount.querySelector('.race-added')).toBeNull();
  });

  it('says how long the crossing ahead takes, and whether the light still pays', async () => {
    await update({ crossing: { seconds: 21.31, rate: 2.04 } });
    expect(text('.race-crossing')).toBe(
      'Crossing to the next star: 21.3 sEach second in this light saves 2.0 s',
    );
    expect(mount.querySelector('.race-crossing .pays')).not.toBeNull();
    await update({ crossing: { seconds: 15, rate: 0.5 } });
    expect(mount.querySelector('.race-crossing .costs')).not.toBeNull();
    await update({ crossing: { seconds: 15, rate: 0.1 } });
    expect(text('.race-crossing')).toContain('saves 0.1 s');
    await update({ crossing: { seconds: 15, rate: 0.09 } });
    expect(text('.race-crossing')).toContain('More light saves nothing now');
    await update({ crossing: { seconds: null, rate: null } });
    expect(text('.race-crossing')).toBe('The gate to the next star is shut');
    await update({ crossing: null });
    expect(mount.querySelector('.race-crossing')).toBeNull();
  });

  it('makes the time at the next star the large number where one is given, dim until the gate opens and green while it falls', async () => {
    await update({ crossing: { seconds: null, rate: null, arrival: 24.68 } });
    expect(text('.race-clock')).toBe('24.6arrival ▼flown 27.4');
    expect(mount.querySelector('.race-crossing')).toBeNull();
    expect(mount.querySelector('.is-falling')).toBeNull();
    expect(mount.querySelector('.race-clock.is-dim')).not.toBeNull();
    await update({ crossing: { seconds: 15.7, rate: 1.2, arrival: 24.68 } });
    expect(mount.querySelector('.race-clock.is-falling')).not.toBeNull();
    expect(mount.querySelector('.race-clock.is-dim')).toBeNull();
    await update({ crossing: { seconds: 15.7, rate: 0.9, arrival: 24.68 } });
    expect(mount.querySelector('.is-falling')).toBeNull();
    await update({ crossing: null });
    expect(text('.race-clock')).toBe('27.4');
  });

  it('counts the hits in place of a hull that cannot break', async () => {
    await update({ hits: 2 });
    expect(mount.querySelector('.race-hits')).toBeNull();
    await update({ hullOf: 0, hits: 2 });
    expect(text('.race-hits')).toBe('hits2');
    expect(mount.querySelector('.race-hull')).toBeNull();
  });

  it('shows the charge in place of the rings where the ship charges at a star, and no hull that cannot break', async () => {
    await update({ charge: { level: 0.999, light: 0.1, isFolded: false }, hullOf: 0 });
    expect(mount.querySelector('.race-rings, .race-hull')).toBeNull();
    expect(text('.race-charge')).toBe('charge99%');
    expect(mount.querySelector('.race-charge.is-lit')).not.toBeNull();
    await update({ charge: { level: 0.5, light: 0, isFolded: false } });
    expect(mount.querySelector('.race-charge.is-lit')).toBeNull();
    await update({ charge: { level: 1, light: 0.1, isFolded: false } });
    expect(text('.race-charge')).toBe('gate open×1.0');
    await update({ charge: { level: 2.39, light: 0.1, isFolded: false } });
    expect(text('.race-charge')).toBe('gate open×2.3');
    const bar = mount.querySelector<HTMLElement>('.race-charge i')!;
    expect(bar.style.transform).toMatch(/scaleX\(0\.6/);
    // The gate's mark, and the levels at twice and four times that. The third is the end of the bar.
    expect(mount.querySelectorAll('.race-gauge > b').length).toBe(3);
    await update({ charge: { level: 0.5, light: 0, isFolded: true } });
    expect(text('.race-charge')).toBe('collector folded50%');
    await update({ charge: null });
    expect(mount.querySelector('.race-rings')).not.toBeNull();
  });

  it('counts nothing in free flight', async () => {
    await update({ rings: null, seconds: null });
    expect(mount.querySelector('.race-top')).toBeNull();
    expect(text('.race-speed')).toBe('speed185');
  });

  it('touches the page only when a shown value changes', async () => {
    const changes: MutationRecord[] = [];
    const watch = new MutationObserver((records) => changes.push(...records));
    watch.observe(mount, { subtree: true, childList: true, characterData: true, attributes: true });
    // Every value moves, and none of them far enough to read differently.
    await update({ speed: 185.4, seconds: 27.49, fuel: 0.6199, lightShare: 0.7801 });
    changes.push(...watch.takeRecords());
    expect(changes).toHaveLength(0);
    await update({ speed: 192 });
    changes.push(...watch.takeRecords());
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.every((c) => (c.target as Node).parentElement?.closest('.race-speed'))).toBe(
      true,
    );
    watch.disconnect();
  });

  it('says what has just happened for two seconds, two things at most', async () => {
    const gap = { name: 'Pilot', color: '#6fb7ff', seconds: -0.4 };
    await act(() => display.notice({ kind: 'ring', gap }));
    expect(text('.race-notices')).toBe('−0.4 sPilot');
    await act(() => void vi.advanceTimersByTime(1500));
    await act(() => display.notice({ kind: 'ring' }));
    // The next ring took the place of the last one, and has its own two seconds.
    await act(() => void vi.advanceTimersByTime(1500));
    expect(text('.race-notices')).toBe('Ring');
    await act(() => {
      display.notice({ kind: 'hit' });
      display.notice({ kind: 'camera', name: 'Free camera' });
    });
    expect([...mount.querySelectorAll('.race-notices li')].map((li) => li.textContent)).toEqual([
      'Hit',
      'Free camera',
    ]);
    await act(() => void vi.advanceTimersByTime(2100));
    expect(text('.race-notices')).toBe('');
  });

  it('shows one prompt and the list of keys, and takes them away', async () => {
    await act(() => {
      display.prompt(['Too fast. ', { key: 'Space' }, ' to stall']);
      display.keys([{ keys: ['Q', 'E'], does: 'roll' }]);
    });
    expect(text('.race-prompt')).toBe('Too fast. Space to stall');
    expect(text('.race-keys')).toBe('QEroll');
    await act(() => {
      display.prompt(null);
      display.keys(null);
    });
    expect(text('.race-prompt')).toBe('');
    expect(mount.querySelector('.race-keys')).toBeNull();
  });

  it('puts the result in place of the flight, with Fly again chosen', async () => {
    await act(() => display.result(RESULT, { again: 'R', next: 'N' }));
    expect(mount.querySelector('.race-flight')).toBeNull();
    expect(chosen()).toBe('Fly again R');
    expect(text('.race-stamp')).toBe('6 of 6 ringsfull time');
    display.press();
    expect(actions.again).toHaveBeenCalledOnce();
    send('keydown', 'ArrowRight');
    expect(chosen()).toBe('Next track N');
    display.press();
    expect(actions.next).toHaveBeenCalledOnce();
    display.move(-1);
    display.move(-1);
    expect(chosen()).toBe('Watch');
    display.press();
    expect(actions.watch).toHaveBeenCalledWith('pilot');
    await act(() => display.result(null));
    expect(mount.querySelector('.race-flight')).not.toBeNull();
  });

  it('says how near to light speed only where rings bring the ship nearer', async () => {
    await act(() => display.result(RESULT));
    expect(text('.race-facts')).toContain('of light speed');
    const system = { charge: 1.2, gate: 12.2, splits: [] };
    await act(() => display.result({ ...RESULT, system }));
    expect(text('.race-facts')).toBe('No hits');
  });

  it('does not start again from a key that is still held from the flight', async () => {
    await act(() => display.result(RESULT));
    expect(send('keydown', ' ', true)).toBe(true);
    expect(send('keyup', ' ')).toBe(true);
    // Neither does a tap that was meant for the ship, down and up again.
    expect(send('keydown', ' ')).toBe(true);
    expect(send('keyup', ' ')).toBe(true);
    vi.advanceTimersByTime(1000);
    // After a second a new press is the pilot's choice.
    expect(send('keydown', ' ')).toBe(false);
    expect(send('keyup', ' ')).toBe(false);
  });

  it('copies the numbers, or shows them where a page may not copy', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await act(() => display.result(RESULT));
    const copy = mount.querySelector<HTMLElement>('.race-copy')!;
    await act(async () => copy.click());
    expect(writeText).toHaveBeenCalledWith('the numbers');
    expect(copy.textContent).toBe('Copied');
    writeText.mockRejectedValue(new Error('blocked'));
    await act(async () => copy.click());
    expect(text('.race-report')).toBe('the numbers');
    vi.unstubAllGlobals();
  });
});
