// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { courseTitle, LIGHTHOUSE_AT, PAIR_AT } from './courses';
import { type Home, Hud, type HudActions } from './hud';
import { LessonDesk } from './lessons';
import { DEFAULTS } from './tune';

const nothing = (): void => {};

function page(isOffered: boolean, home: Home | null = null) {
  const root = document.createElement('div');
  const actions: HudActions = {
    ...{ start: nothing, again: nothing, next: nothing, free: nothing, learn: nothing },
    ...{ system: nothing, rings: nothing, change: nothing, watch: nothing, row: nothing },
    ...{ watchRow: nothing, weigh: nothing, listen: nothing },
    ghosts: () => [],
    toggleGhost: () => false,
    pasteRun: async () => '',
    runCode: () => null,
  };
  const desk = new LessonDesk(
    { again: nothing, next: nothing, show: nothing, skip: nothing, open: nothing },
    isOffered,
  );
  return { root, hud: new Hud(root, DEFAULTS, actions, false, desk, home) };
}

/** Everything that stands on the page before the first flight: the start card and the Sliders panel. */
function wordsOf(
  isOffered: boolean,
  hasBoosts = true,
  title = 'Course 1',
  home: Home | null = null,
): string {
  const { root, hud } = page(isOffered, home);
  hud.hasBoosts = hasBoosts;
  hud.showStart('rocket', title);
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
  const home = {
    title: 'A canyon on Mars',
    lead: 'Drop in.',
    free: 'Free flight: no rings',
    weight: 2,
    weights: [{ pull: 2, name: 'Heavy', says: 'Falls.' }],
  };
  const words = wordsOf(false, true, 'Course 1', home);
  expect(words).toContain('A canyon on MarsDrop in.WeightHeavyFalls.');
  expect(words).toContain('Free flight: no rings');
  expect(words).not.toMatch(/Lighthouse|Ring courses|Momentum flight/);
});

it('lists the key for a boost only where the ship has one', () => {
  expect(wordsOf(false)).toContain('one hard kick');
  expect(wordsOf(false, false)).not.toContain('one hard kick');
});

it('says to turn the nose first where a swing would go away from the target', () => {
  const { hud } = page(false);
  const said = (isAstray: boolean) => {
    hud.prompt('costlySling', true, isAstray);
    // biome-ignore lint/complexity/useLiteralKeys: the words, without a whole frame of the display
    const line = hud['promptOf'](0) ?? [];
    return line.map((part) => (typeof part === 'string' ? part : part.key)).join('');
  };
  expect(said(false)).toBe('Too fast for the gate. Hold V to swing, costs speed');
  expect(said(true)).toBe(
    'Too fast for the gate. Nose toward it, then hold V to swing, costs speed',
  );
});

it('says on the start card which system it is, and what there is to do', () => {
  for (const number of [LIGHTHOUSE_AT, PAIR_AT]) {
    const words = wordsOf(false, false, courseTitle(number));
    expect(words).toContain(courseTitle(number));
    expect(words).toContain('until the gate opens');
    expect(words).toContain('Ring courses');
    expect(words).not.toContain('Momentum flight');
  }
});
