// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type CrossingDisplay, type CrossingNow, createCrossingDisplay } from './index';
import { PLAN } from './previews';
import { countText, oneDecimal, outsideText } from './text';

const NOW: CrossingNow = {
  part: 'burn',
  isTurning: false,
  level: 14.72,
  yearsOutside: 0,
  secondsLeft: 17.93,
  clock: 3.4,
};

describe('the words of a crossing', () => {
  it('counts the time outside in the unit it has reached', () => {
    const day = 1 / 365.25;
    const times = [0, day / 86400, day / 24, 2.5 * day, 0.9999, 1, 4.2, 99.96, 1000, 27000];
    expect(times.map(outsideText)).toEqual([
      '0 seconds',
      '1 second',
      '1 hour',
      '2 days',
      '365 days',
      '1.0 years',
      '4.2 years',
      '100 years',
      '1,000 years',
      '27,000 years',
    ]);
  });

  it('gives tenths only where there are any', () => {
    expect([4, 4.2, 30, 27000].map(countText)).toEqual(['4', '4.2', '30', '27,000']);
    expect([-0.01, 24.57].map(oneDecimal)).toEqual(['0.0', '24.6']);
  });
});

describe('the display of a crossing', () => {
  let mount: HTMLElement;
  let display: CrossingDisplay;
  const text = (selector: string) =>
    (mount.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const line = () => text('.crossing-line');
  const update = (now: Partial<CrossingNow> = {}) => act(() => display.update({ ...NOW, ...now }));
  /** Time passes in the flight, in frames, and nothing else changes. */
  const wait = (seconds: number, now: Partial<CrossingNow> = {}) =>
    act(() => {
      for (let i = 0; i < seconds * 60; i++) display.update({ ...NOW, ...now }, 1 / 60);
    });

  beforeEach(async () => {
    mount = document.createElement('div');
    document.body.append(mount);
    await act(() => {
      display = createCrossingDisplay(mount);
      display.start(PLAN);
    });
    await update();
  });
  afterEach(() => {
    display.dispose();
    mount.remove();
  });

  it('shows the level, the time left and the time outside', async () => {
    expect(text('.race-speed')).toBe('speed level14.7');
    expect(text('.race-arrive')).toBe('Arrive in17.9s');
    expect(text('.crossing-top')).toBe('top 24.6');
    await update({ yearsOutside: 2.14 });
    expect(text('.crossing-outside')).toBe("time passed outside2.1 yearsship's clock3.4 s");
    expect(mount.textContent).not.toContain('%');
  });

  it('marks a ghost on the ladder, and makes room for one that goes higher', async () => {
    expect(mount.querySelector('.crossing-ghost')).toBeNull();
    const ghost = { name: 'Ace', color: '#ff9a4d', topLevel: 31.2, isOwn: false };
    await act(() => display.start({ ...PLAN, ghost }));
    expect(text('.crossing-ghost')).toBe('ghost: Ace 31.2');
    const { bottom } = mount.querySelector<HTMLElement>('.crossing-ghost')!.style;
    expect(Number.parseFloat(bottom)).toBeLessThanOrEqual(100);
    const own = { ...ghost, name: 'Last time', isOwn: true };
    await act(() => display.start({ ...PLAN, ghost: own }));
    expect(text('.crossing-ghost')).toBe('Last time 31.2');
  });

  it('promises no star to fill the drive where the race is over', async () => {
    await act(() => display.start({ ...PLAN, isLast: true }, true));
    expect(line()).toBe('');
    const there = { part: 'arrived', secondsLeft: 0 } as const;
    await wait(2.9, there);
    expect(line()).toContain('Arrived.');
    await wait(0.2, there);
    expect(line()).toBe('');
    expect(display.isTalking()).toBe(false);
  });

  it('says each change once, longer at the gate and at the arrival, and nothing between', async () => {
    expect(line()).toBe('The gate sets your course. 4.2 light-years to the next star.');
    await wait(2.9);
    expect(line()).toContain('The gate sets your course');
    await wait(0.2);
    expect(line()).toBe('');
    const coast = { part: 'coast' } as const;
    await wait(0.1, coast);
    expect(line()).toBe('Energy spent. Coasting at level 24.6.');
    await wait(2, coast);
    expect(line()).toBe('');
    await wait(1, { ...coast, isTurning: true });
    expect(line()).toBe('Turning to brake.');
    await wait(0.1, { part: 'brake' });
    expect(line()).toBe('Braking.');
    await wait(2, { part: 'brake' });
    expect(line()).toBe('');
    expect(display.isTalking()).toBe(false);
    const there = { part: 'arrived', secondsLeft: 0 } as const;
    await wait(2.9, there);
    expect(line()).toBe('Arrived. 21.4 seconds for us. 4.2 years outside.');
    await wait(0.2, there);
    expect(line()).toBe('The drive is empty. This star will fill it.');
    await wait(2.7, there);
    expect(line()).toContain('The drive is empty');
    expect(display.isTalking()).toBe(true);
    await wait(0.4, there);
    expect(line()).toBe('');
    expect(display.isTalking()).toBe(false);
  });

  it('goes by the time of the flight and not by that of the browser', async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await update();
    expect(line()).toContain('The gate sets your course');
    await act(() => display.update(NOW, 3));
    expect(line()).toBe('');
  });

  it('lets the line of the gate stand though the burn is over sooner, and says only what still holds', async () => {
    await wait(1);
    await wait(1, { part: 'coast' });
    expect(line()).toContain('The gate sets your course');
    await wait(1.1, { part: 'brake' });
    expect(line()).toBe('Braking.');
  });

  it('does not talk over itself in a coast that is over at once', async () => {
    await wait(3);
    await wait(0.2, { part: 'coast' });
    await update({ part: 'coast', isTurning: true });
    expect(line()).toContain('Coasting at level');
    await wait(1, { part: 'brake' });
    expect(line()).toBe('Braking.');
  });

  it('begins again at once, whatever was on the screen', async () => {
    await update({ part: 'arrived' });
    await act(() => display.card(true));
    await act(() => display.start(PLAN));
    await update();
    expect(mount.querySelector('.crossing-card')).toBeNull();
    expect(line()).toContain('The gate sets your course');
    await wait(3.1);
    // The lines that would have followed the arrival are gone with it.
    expect(line()).toBe('');
  });

  it('cuts the timeline by the clock on board, and leaves out a coast there was not', async () => {
    await act(() => display.card(true));
    expect(mount.querySelector('.race-arrive')).toBeNull();
    const parts = () =>
      [...mount.querySelectorAll('.crossing-parts li')].map((li) => li.textContent);
    expect(parts()).toEqual([
      'Burn5.7 s aboard47 days outside',
      'Coast10.0 s aboard3.9 years outside',
      'Brake5.7 s aboard47 days outside',
    ]);
    const coast = { seconds: 0, years: 0 };
    await act(() => display.start({ ...PLAN, sections: { ...PLAN.sections, coast } }));
    await act(() => display.card(true));
    expect(parts()).toHaveLength(2);
  });

  it('touches the page only when a shown value changes', async () => {
    const changes: MutationRecord[] = [];
    const watch = new MutationObserver((records) => changes.push(...records));
    watch.observe(mount, { subtree: true, childList: true, characterData: true, attributes: true });
    await update({ level: 14.721, secondsLeft: 17.94, yearsOutside: 1e-9 });
    changes.push(...watch.takeRecords());
    expect(changes).toHaveLength(0);
    watch.disconnect();
  });
});
