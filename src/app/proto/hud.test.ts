// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { courseTitle, LIGHTHOUSE_AT, PAIR_AT, tipOf } from './courses';
import { Hud, type HudActions } from './hud';
import { LessonDesk } from './lessons';
import { DEFAULTS } from './tune';

const nothing = (): void => {};

function page(isOffered: boolean) {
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
  return { root, hud: new Hud(root, DEFAULTS, actions, false, desk) };
}

/** Everything that stands on the page before the first flight: the start card and the Sliders panel. */
function wordsOf(isOffered: boolean, hasBoosts = true, title = 'Course 1'): string {
  const { root, hud } = page(isOffered);
  hud.hasBoosts = hasBoosts;
  hud.showStart('rocket', title, PAIR_AT, 'left');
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

it('lists the key for a boost only where the ship has one', () => {
  expect(wordsOf(false)).toContain('one hard kick');
  expect(wordsOf(false, false)).not.toContain('one hard kick');
});

it('names what the ship is about to hit', () => {
  const { hud } = page(false);
  const said = (danger: string | null) => {
    hud.prompt('dodge', false, false, danger);
    // biome-ignore lint/complexity/useLiteralKeys: the words, without a whole frame of the display
    return hud['promptOf'](0)?.[0];
  };
  expect(said('ROCK')).toBe('Rock ahead. Hold a side and ');
  expect(said('STAR')).toBe('Star ahead. Hold a side and ');
  // The words stay up a moment longer than the danger.
  expect(said(null)).toBe('Star ahead. Hold a side and ');
  expect(said('BLACK HOLE')).toBe('Black hole ahead. Hold a side and ');
});

it('says to turn the nose first where a swing would go away from the target', () => {
  const { hud } = page(false);
  const said = (isAstray: boolean) => {
    hud.prompt('costlySling', true, isAstray);
    // biome-ignore lint/complexity/useLiteralKeys: the words, without a whole frame of the display
    const line = hud['promptOf'](0) ?? [];
    return line
      .map((part) => (typeof part === 'string' ? part : 'key' in part ? part.key : part.alarm))
      .join('');
  };
  expect(said(false)).toBe('Too fast for the gate. Hold V to swing, costs speed');
  expect(said(true)).toBe(
    'Too fast for the gate. Nose toward it, then hold V to swing, costs speed',
  );
});

it('says an alarm before all else, and on the start card that it is a test page', () => {
  const { hud, root } = page(true);
  hud.prompt('dodge', false, false, 'STAR');
  hud.say('You hit the star in 0.6 s. Let go', true);
  // biome-ignore lint/complexity/useLiteralKeys: the words, without a whole frame of the display
  expect(hud['promptOf'](0)).toEqual([{ alarm: 'You hit the star in 0.6 s. Let go' }]);
  hud.testLine = 'Test page: hold SLING.';
  hud.showStart('rocket', 'The Lighthouse', PAIR_AT, 'left');
  expect(root.textContent).toContain('Test page: hold V.');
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

it('offers the other system beside the way to fly, and the rings and free flight apart from them', () => {
  const { root, hud } = page(false);
  hud.showStart('rocket', 'The Lighthouse', PAIR_AT, 'left');
  const said = (row: string) =>
    [...root.querySelectorAll(`.card ${row} button`)].map((b) => [b.className, b.textContent]);
  expect(said('.main')).toEqual([
    ['go', 'Click to fly'],
    ['go', 'Race The Pair'],
  ]);
  expect(said('.practice').map(([, words]) => words)).toEqual([
    'Ring courses: fly through rings',
    'Free flight: moves to try',
  ]);
  expect(root.querySelector('.practice')?.textContent).toMatch(/^Practice from before/);
});

it('ends a line that is no longer true, and leaves another one up', () => {
  const { hud } = page(false);
  // biome-ignore lint/complexity/useLiteralKeys: the words, without a whole frame of the display
  const said = () => hud['promptOf'](1);
  hud.toast('The gas holds you', 0, 4);
  hud.takeBack('Another line');
  expect(said()).toEqual(['The gas holds you']);
  hud.takeBack('The gas holds you');
  expect(said()).toBe(null);
});

it('says why a press did nothing, also while a line asks for that very press', () => {
  const { hud } = page(false);
  // biome-ignore lint/complexity/useLiteralKeys: the words, without a whole frame of the display
  const said = (now: number) => hud['promptOf'](now);
  hud.prompt('sling', true);
  hud.refuse('A star is in the way', 1, 2);
  expect(said(2)).toEqual(['A star is in the way']);
  expect(said(3.5)?.[0]).toContain('Too fast');
  // A rock ahead is more urgent.
  hud.prompt('dodge', false, false, 'ROCK');
  expect(said(2)?.[0]).toContain('Rock ahead');
});

it('shows the tip of a map that has one, with the key that the player has for the engine', () => {
  const { root, hud } = page(false);
  const tip = () => root.querySelector<HTMLElement>('.card .tip')!;
  hud.showStart('rocket', 'The Lighthouse', PAIR_AT, 'left', tipOf(LIGHTHOUSE_AT));
  expect(tip().hidden).toBe(false);
  expect(tip().textContent).toContain('hold Space');
  hud.showDevice('pad', { state: 'seen', name: 'A pad', names: 'xbox', standard: true });
  expect(tip().textContent).toContain('hold RT');
  hud.showStart('rocket', 'The Pair', LIGHTHOUSE_AT, 'left', tipOf(PAIR_AT));
  expect(tip().hidden).toBe(true);
});

it('teaches the swing on the card of the Pair, with the keys or the buttons that the player has for it', () => {
  const { root, hud } = page(false);
  hud.showStart('rocket', 'The Pair', LIGHTHOUSE_AT, 'left');
  const lead = () => root.querySelector('.card .lead')?.textContent;
  expect(lead()).toMatch(/turn the nose left past sideways, hold V and Space, and let go/);
  const keys = { ...DEFAULTS.keys, drift: ['KeyG'] };
  hud.setSettings({ ...DEFAULTS, keys });
  hud.showStart('rocket', 'The Pair', LIGHTHOUSE_AT, 'left');
  expect(lead()).toContain('hold G and Space');
  hud.showDevice('pad', { state: 'seen', name: 'A pad', names: 'xbox', standard: true });
  expect(lead()).toMatch(/hold \S+ and RT, and let go/);
  hud.showStart('rocket', 'The Pair', LIGHTHOUSE_AT, 'right');
  expect(lead()).toContain('turn the nose right past sideways');
  hud.showStart('rocket', 'The Lighthouse', PAIR_AT, 'left');
  expect(lead()).not.toContain('hold');
});
