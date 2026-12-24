// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { type Home, Hud, type HudActions } from './hud';
import { LessonDesk } from './lessons';
import { DEFAULTS } from './tune';

const nothing = (): void => {};

/** Everything that stands on the page before the first flight: the start card and the Sliders panel. */
function wordsOf(isOffered: boolean, hasBoosts = true, home: Home | null = null): string {
  const root = document.createElement('div');
  const actions: HudActions = {
    ...{ start: nothing, again: nothing, next: nothing, free: nothing, learn: nothing },
    ...{ system: nothing, rings: nothing, change: nothing, watch: nothing, row: nothing },
    ...{ watchRow: nothing, listen: nothing },
    ghosts: () => [],
    toggleGhost: () => false,
    pasteRun: async () => '',
    runCode: () => null,
  };
  const desk = new LessonDesk(
    { again: nothing, next: nothing, show: nothing, skip: nothing, open: nothing },
    isOffered,
  );
  const hud = new Hud(root, DEFAULTS, actions, false, desk, home);
  hud.hasBoosts = hasBoosts;
  hud.showStart('rocket', false);
  return root.textContent ?? '';
}

it('shows the way to the lessons only on a page that offers them', () => {
  const [offered, plain] = [wordsOf(true), wordsOf(false)];
  // On the start card and in the Sliders panel.
  expect(offered.split('Learn to fly')).toHaveLength(3);
  expect(offered).toContain('Nine short lessons');
  expect(plain).toContain('Momentum flight');
  expect(plain).toContain('The Lighthouse');
  expect(plain).not.toMatch(/learn to fly|lesson/i);
});

it('leads to no other map from a page that is about one alone', () => {
  const home = { title: 'A canyon on Mars', lead: 'Drop in.', free: 'Free flight: no rings' };
  const words = wordsOf(false, true, home);
  expect(words).toContain('A canyon on MarsDrop in.');
  expect(words).toContain('Free flight: no rings');
  expect(words).not.toMatch(/Lighthouse|Ring courses|Momentum flight/);
});

it('lists the key for a boost only where the ship has one', () => {
  expect(wordsOf(false)).toContain('one hard kick');
  expect(wordsOf(false, false)).not.toContain('one hard kick');
});
