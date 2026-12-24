// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { type CrossingDisplay, type CrossingNow, createCrossingDisplay } from './index';
import { PLAN } from './previews';

const NOW: CrossingNow = {
  ...{ part: 'burn', isTurning: false, level: 14.7, yearsOutside: 0, secondsLeft: 17.9, clock: 3 },
};
const RACERS = [
  { name: 'You', isYou: true, gate: 15.2, arrival: 30.4 },
  { name: 'Legend', isYou: false, gate: 13.8, arrival: 31.3 },
];
let mount: HTMLElement;
let display: CrossingDisplay;
beforeEach(async () => {
  mount = document.createElement('div');
  document.body.append(mount);
  await act(() => {
    display = createCrossingDisplay(mount);
    display.start({ ...PLAN, racers: RACERS, coastShown: 2 });
  });
});
afterEach(() => {
  display.dispose();
  mount.remove();
});
const update = (now: Partial<CrossingNow>, dt = 0) =>
  act(() => display.update({ ...NOW, ...now }, dt));
/** The names on each board, by where they stand. */
const boards = () =>
  [...mount.querySelectorAll('.crossing-board')].map((board) =>
    [...board.querySelectorAll('li')]
      .sort(
        (a, b) =>
          Number(a.querySelector('i')!.textContent) - Number(b.querySelector('i')!.textContent),
      )
      .map((line) => line.querySelector('b')!.textContent),
  );

it('puts up the two boards in the coast, and turns the second one over at the flip', async () => {
  await update({});
  expect(boards()).toEqual([]);
  await update({ part: 'coast' });
  expect(boards()).toEqual([
    ['Legend', 'You'],
    ['Legend', 'You'],
  ]);
  await update({ part: 'coast', isTurning: true });
  expect(boards()).toEqual([
    ['Legend', 'You'],
    ['You', 'Legend'],
  ]);
  await update({ part: 'brake' }, 1);
  expect(boards()).toHaveLength(2);
  await update({ part: 'brake' }, 1);
  expect(boards()).toEqual([]);
});

it('says how much coast went by in the seconds that were shown', async () => {
  await update({ part: 'coast' }, 3);
  await update({ part: 'coast' }, 0.1);
  expect(mount.querySelector('.crossing-line')!.textContent).toBe(
    'Energy spent. Coasting for 10.0 s, shown in 2.0.',
  );
});
