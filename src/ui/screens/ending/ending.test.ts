// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENDINGS, REASONS } from '@/content';
import { DEFAULT_BALANCE, type ReasonId, type RunState, type RunStatus } from '@/contracts';
import { cosh, sinh, tanh } from '@/core';
import { formatBeta, formatGamma, formatInt, formatLy } from '../../format';
import { createMockStore } from '../../mock';
import { type Mounted, mountForTest } from '../../test-utils';
import { bests, seat, tally } from './index';
import { lessonOf } from './lesson';
import { ENDING_PREVIEWS, endRun } from './mock';
import { scoreLines } from './score';
import { shareText } from './share';
import { isTowed, missesSpicyPaint } from './state';
import { ARRIVAL, TABLES, TOWED } from './text';

const STATUSES: ReadonlyArray<Exclude<RunStatus, 'active'>> = [
  'won',
  'starved',
  'destroyed',
  'swallowed',
  'abandoned',
];
let ui: Mounted;
let clock: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  clock = vi.spyOn(performance, 'now').mockReturnValue(0);
});
afterEach(() => {
  ui?.unmount();
  vi.restoreAllMocks();
});

const open = async (
  ...how: Parameters<typeof endRun> extends [unknown, ...infer R] ? R : never
) => {
  ui = await mountForTest((s) => endRun(s, ...how));
  clock.mockReturnValue(10_000);
};
/** A finished run without the screen. */
function finished(status: RunStatus, systems: number, patch: Partial<RunState> = {}) {
  const store = createMockStore();
  endRun(store, status, systems, patch);
  return { run: store.data.value.run!, map: store.data.value.map! };
}
const total = (lines: ReturnType<typeof scoreLines>) =>
  lines.reduce((sum, line) => sum + line.points, 0);

describe('the ending screen', () => {
  it.each(STATUSES)('has a text and a bill for %s', async (status) => {
    await open(status, 4);
    expect(ui.text('h2')).toBe(ENDINGS[status].heading);
    expect(ui.root.querySelector('.receipt')).toBeTruthy();
    if (status !== 'won') {
      expect(ui.text('.ending-far')).toContain(formatLy(ui.store.data.value.run!.distanceLy));
      expect(ui.text('.ending-lesson p').length).toBeGreaterThan(10);
    }
  });

  it('prints the numbers of the run', async () => {
    await open('won', 6, { shipYears: 11, galaxyYears: 26412, maxW: 3.2, score: 14000 });
    const bill = ui.text('.receipt');
    for (const part of ['26,412', formatBeta(tanh(3.2)), formatGamma(cosh(3.2)), '14,000'])
      expect(bill).toContain(part);
    expect(ui.text('.ending-time')).toBe(
      'The crew aged 11 years. Back home, 26,412 years went by. The reservation was held.',
    );
  });

  it.each([
    ['counter', 9, '7 more for the booth by the window'],
    ['booth', 17, '11 more for the chef’s table'],
    ['chef', 30, null],
  ] as const)('seats the crew: %s', async (table, stars, next) => {
    await open('won', 6, { stars }, {}, null, { table, stars, onOffer: 34 });
    const card = ui.text('.ending-table');
    expect(card).toContain(TABLES[table].name);
    expect(card).toContain(`${stars} of 34 stars`);
    if (next) expect(card).toContain(next);
    else expect(card).not.toContain('more for');
    expect(shareText(ui.store.data.value.run!)).toContain(`${stars} of 34 stars`);
  });

  it('counts the medals and stars on the bill, and has no table for a lost ship', async () => {
    await open('destroyed', 5);
    const bill = ui.text('.receipt');
    expect(bill).toContain('Three stars×2');
    expect(bill).toContain('Two stars×2');
    expect(bill).toContain('One star×1');
    expect(bill).toContain('Stars earned11');
    expect(ui.root.querySelector('.ending-table')).toBeNull();
  });

  it('has a welcome for every reason to travel', () => {
    for (const reason of Object.keys(REASONS) as ReasonId[])
      expect(ARRIVAL[reason].length).toBeGreaterThan(1);
  });

  it.each([
    ['Fly again', { seed: null, daily: false }],
    ['Same galaxy again', { seed: 42, daily: false }],
  ])('%s starts one run', async (label, expected) => {
    await open('starved', 4);
    const start = vi.spyOn(ui.store.actions, 'startRun').mockImplementation(() => {});
    const back = vi.spyOn(ui.store.actions, 'backToTitle').mockImplementation(() => {});
    await ui.click(ui.button(label));
    await ui.click(ui.button(label));
    await ui.click(ui.button('Back to title'));
    expect(start.mock.calls).toEqual([[{ ...expected, difficulty: 'main', length: 'snack' }]]);
    expect(back).not.toHaveBeenCalled();
  });

  it.each([
    ['starved', 'Fly again', 'short', null],
    ['starved', 'Same galaxy again', 'short', 42],
    ['won', 'Same galaxy again', 'short', 42],
    ['won', 'Fly again', 'snack', null],
  ] as const)(
    'after a short run that %s, %s starts a %s one',
    async (status, label, length, seed) => {
      await open(status, 3);
      const { data } = ui.store;
      const map = data.value.map!;
      await act(() => {
        data.value = { ...data.value, map: { ...map, layers: map.layers.slice(-4) } };
      });
      expect(ui.text('.receipt')).toContain('Quick Bite');
      const start = vi.spyOn(ui.store.actions, 'startRun').mockImplementation(() => {});
      await ui.click(ui.button(label));
      expect(start.mock.calls[0]![0]).toMatchObject({ length, seed });
    },
  );

  it('says what the paint of Extra Spicy takes, when a short run has missed it', async () => {
    await open('won', 6);
    expect(ui.root.textContent).not.toContain('Extra Spicy paint');
    await act(() => {
      missesSpicyPaint.value = true;
    });
    expect(ui.root.textContent).toContain('Extra Spicy paint: finish a Snack Run');
    missesSpicyPaint.value = false;
  });

  it('goes back to the title once', async () => {
    await open('starved', 4);
    const back = vi.spyOn(ui.store.actions, 'backToTitle').mockImplementation(() => {});
    await ui.click(ui.button('Back to title'));
    await ui.click(ui.button('Back to title'));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('ignores a press left over from the flight', async () => {
    await open('starved', 4);
    clock.mockReturnValue(100);
    const start = vi.spyOn(ui.store.actions, 'startRun');
    await ui.press('Enter');
    await ui.click(ui.button('Fly again'));
    expect(start).not.toHaveBeenCalled();
  });

  it('offers the same day again after a daily run, against the best of the day', async () => {
    const config = { ...createMockStore().data.value.run!.config, daily: '2026-12-23' };
    await open('won', 6, { config, score: 15000 }, { score: 1, daily: 16000 });
    expect(ui.text('.receipt')).toContain('Daily run, 2026-12-23');
    expect(ui.text('.receipt')).toContain('16,000');
    expect(ui.root.querySelector('.receipt-stamp')).toBeNull();
    const start = vi.spyOn(ui.store.actions, 'startRun');
    await ui.click(ui.button('Try today again'));
    expect(start.mock.calls[0]![0]).toMatchObject({ seed: null, daily: true });
  });

  it('stamps a new best only when it is one', async () => {
    await open('won', 6, { score: 9000 }, { score: 9000 });
    expect(ui.root.querySelector('.receipt-stamp')).toBeNull();
    await act(() => {
      bests.value = { score: 8999, daily: null };
    });
    expect(ui.root.querySelector('.receipt-stamp')).toBeTruthy();
  });

  it('shows the text to copy when the clipboard is closed', async () => {
    await open('won', 6);
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await act(async () => {
      ui.button('Copy result').click();
      await Promise.resolve();
    });
    const { run } = ui.store.data.value;
    expect(ui.root.querySelector('textarea')?.value).toBe(shareText(run!));
  });
});

describe('a ship on the hook of the tow truck', () => {
  const towed = async () => {
    ui = await mountForTest((s) => ENDING_PREVIEWS['ending-towed']!(s));
  };

  it('is towed in, hears from the crew and sits at the counter without a promise of more', async () => {
    await towed();
    expect(ui.text('h2')).toBe('Towed in');
    expect(TOWED.lines.some(({ text }) => ui.text('.ending-quote').includes(text))).toBe(true);
    const table = ui.text('.ending-table');
    expect(table).toContain(TABLES.counter.name);
    expect(table).toContain(TOWED.table);
    expect(table).not.toContain('more for');
    expect(ui.root.querySelector('.ending-meter')).toBeNull();
    expect(shareText(ui.store.data.value.run!)).toContain('Towed to the A★ Diner.');
  });

  it('is not paid for a clean finale', () => {
    const { run, map } = finished('won', 6, { score: 30_000 });
    const clean = (medal: 0 | 1) => {
      const last = { ...run.history[0]!, archetype: 'sgrA' as const, medal, damageTaken: 0 };
      return scoreLines({ ...run, history: [last] }, map, null, DEFAULT_BALANCE).some(
        ({ label }) => label === 'Systems without a scratch',
      );
    };
    expect([clean(0), clean(1)]).toEqual([false, true]);
  });

  it('is not confused with a slow last system or an arrival that docked', () => {
    const { run } = finished('won', 6);
    const ending = (archetype: 'sgrA' | 'binary', medal: 0 | 1) =>
      isTowed({ ...run, history: [{ ...run.history[0]!, archetype, medal }] });
    expect(ending('sgrA', 0)).toBe(true);
    expect(ending('sgrA', 1)).toBe(false);
    expect(ending('binary', 0)).toBe(false);
  });
});

describe('the score', () => {
  const full = { perfects: 3, pickups: 10, cleanRings: 2, demolished: 1, flowSeconds: 12.4 };
  it.each(STATUSES)('adds up to the total for %s', (status) => {
    for (const score of [0, 10, 4321.4, 20_000]) {
      const { run, map } = finished(status, 5, { score });
      for (const counts of [null, full])
        for (const galaxy of [null, map])
          expect(total(scoreLines(run, galaxy, counts, DEFAULT_BALANCE))).toBe(Math.round(score));
    }
  });

  it('does not name the counted things twice', () => {
    const { run, map } = finished('won', 6, { score: 30_000 });
    const last = (counts: typeof full | null) =>
      scoreLines(run, map, counts, DEFAULT_BALANCE).at(-1)?.label;
    expect(last(null)).toBe('Perfect slings, pickups and stunts');
    expect(last(full)).toBe('Other');
  });

  it('adds the small lines up in one row for short screens', async () => {
    await open('won', 6, { score: 30_000 });
    act(() => {
      tally.value = full;
    });
    const points = (fold: string) =>
      [...ui.root.querySelectorAll(`[data-fold="${fold}"] dd`)].map((dd) =>
        Number(dd.textContent!.replace(/\D/g, '')),
      );
    expect(points('small').length).toBeGreaterThan(3);
    expect(points('sum')).toEqual([points('small').reduce((a, b) => a + b, 0)]);
  });

  it('works out what the history can prove', () => {
    const { run, map } = finished('won', 6, { score: 20_000 });
    const find = (label: string) =>
      scoreLines(run, map, null, DEFAULT_BALANCE).find((l) => l.label === label)?.points;
    const { score } = DEFAULT_BALANCE;
    expect(find('Made it to the diner')).toBe(score.winBonus);
    expect(find('Systems without a scratch')).toBe(4 * score.flawlessStage);
    expect(find('Speed gained')).toBe(Math.round(3 * score.perDw));
  });
});

describe('what would have helped', () => {
  it('counts the snacks that more speed would have saved', () => {
    const { run, map } = finished('starved', 3);
    const legs = [1, 2].map((i) => ({ w: run.history[i]!.wOut, from: run.history[i]!.nodeId }));
    const to = [run.history[2]!.nodeId, map.layers[3]![0]!];
    const dead = { ...run, targetNodeId: to[1]! };
    const eaten = (extra: number) =>
      legs.reduce((sum, { w, from }, i) => {
        const { legLy } = map.edges.find((e) => e.from === from && e.to === to[i])!;
        return sum + (legLy / map.tauStarYears) * (1 / sinh(w + extra));
      }, 0);
    const share = Math.round((1 - eaten(0.1) / eaten(0)) * 100);
    expect(share).toBeGreaterThan(0);
    expect(lessonOf(dead, map)).toBe(
      `Leaving the last 2 systems 0.1 faster would have used ${share}% fewer snacks on the way.`,
    );
  });

  it('says nothing it cannot know', () => {
    const { run, map } = finished('starved', 1, { targetNodeId: -1 });
    expect(lessonOf(run, map)).toBeNull();
    expect(lessonOf(run, null)).toBeNull();
    expect(lessonOf(finished('won', 6).run, map)).toBeNull();
  });

  it('names where the hull went, and offers plating only to a ship without any', () => {
    const { run, map } = finished('destroyed', 2);
    expect(lessonOf(run, map)).toContain('Red Dwarf: one hit there. One level of Hull Plating');
    const plated = { ...run, upgrades: { ...run.upgrades, plating: 1 } };
    expect(lessonOf(plated, map)).not.toContain('Plating');
    // Unhurt in the last system, so it happened afterwards.
    expect(lessonOf(finished('destroyed', 3).run, map)).toContain('between systems');
  });

  it('says nothing about snacks when nobody goes hungry', () => {
    const { run, map } = finished('abandoned', 3);
    expect(lessonOf({ ...run, stats: { ...run.stats, hungerMul: 0 } }, map)).toBeNull();
  });

  it('tells a crew that turned back whether it would have made the next leg', () => {
    const { run, map } = finished('abandoned', 3);
    expect(lessonOf(run, map)).toContain('You could have made it.');
    const hungry = { ...run, res: { ...run.res, snacks: 0.1 } };
    expect(lessonOf(hungry, map)).toContain('Turning back was the clever choice.');
    // Snacks are shown whole everywhere, so tenths would not match the ship's own count.
    for (const crew of [run, hungry]) expect(lessonOf(crew, map)).not.toMatch(/\d\.\d/);
  });
});

describe('sharing', () => {
  it('tells the result without anything about the player', () => {
    const { run } = finished('swallowed', 5, { score: 4321 });
    tally.value = null;
    seat.value = null;
    expect(shareText(run)).toBe(
      [
        'Solar Sling, Snack Run (Main Course)',
        `Over the horizon, 5,200 light-years short of the burger. Top speed ${formatBeta(tanh(run.maxW))} c.`,
        `The crew aged ${formatInt(run.shipYears)} years. Back home, ${formatInt(run.galaxyYears)} years went by.`,
        'Score 4,321. Galaxy 42',
      ].join('\n'),
    );
  });
});
