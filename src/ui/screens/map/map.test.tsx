// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type Mounted, mountForTest } from '../../test-utils';
import { MAP_PREVIEWS } from './previews';

let ui: Mounted;
let chosen: number[];
async function open(preview: string) {
  ui = await mountForTest((store) => {
    MAP_PREVIEWS[preview]!(store);
    store.actions.chooseDestination = (id) => chosen.push(id);
  });
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  chosen = [];
});
afterEach(() => {
  ui.unmount();
  vi.useRealTimers();
});

const choices = () => [...ui.root.querySelectorAll<HTMLElement>('.map-choice')];
const id = (el: HTMLElement) => Number(el.dataset.node);
const title = () => ui.text('.map-card h2');
const wait = (ms = 2000) => act(() => void vi.advanceTimersByTime(ms));
const point = (el: HTMLElement, type: string, pointerType: string) =>
  act(
    () =>
      void el.dispatchEvent(
        new PointerEvent(type, { pointerType, bubbles: type !== 'pointerenter' }),
      ),
  );
const tap = async (el: HTMLElement) => {
  await point(el, 'pointerdown', 'touch');
  await act(() => el.focus());
  await ui.click(el);
};

it('starts with a route picked and its card open, and calls nothing by itself', async () => {
  await open('map');
  expect(choices()).toHaveLength(3);
  expect(document.activeElement).toBe(ui.root.querySelector('.map-choice.is-selected'));
  expect(ui.root.querySelector('.map-choice.is-selected .map-name')?.textContent).toBe(title());
  await wait();
  expect(chosen).toEqual([]);
});

it('chooses with the keyboard alone, once', async () => {
  await open('map');
  await act(() => choices()[0]!.focus());
  await ui.press('ArrowRight');
  const target = document.activeElement as HTMLElement;
  expect(target).toBe(choices()[1]);
  // The browser turns Enter on a button into a click; so does the pad's A button.
  await ui.click(target);
  await ui.click(target);
  await ui.click(choices()[2]!);
  await wait();
  expect(chosen).toEqual([id(target)]);
});

it('shows a card on hover and sets course on click', async () => {
  await open('map');
  const last = choices()[2]!;
  await point(last, 'pointerenter', 'mouse');
  expect(title()).toBe(last.querySelector('.map-name')?.textContent);
  await point(last, 'pointerdown', 'mouse');
  await ui.click(last);
  expect(chosen).toEqual([]);
  await wait();
  expect(chosen).toEqual([id(last)]);
});

it('needs two taps on the same system with a finger', async () => {
  await open('map');
  const [a, b] = choices() as [HTMLElement, HTMLElement];
  await tap(a);
  await tap(b);
  await wait();
  expect(chosen).toEqual([]);
  expect(title()).toBe(b.querySelector('.map-name')?.textContent);
  await tap(b);
  await wait();
  expect(chosen).toEqual([id(b)]);
});

it('sets course from the button on the card', async () => {
  await open('map');
  await act(() => choices()[2]!.focus());
  const wanted = id(choices()[2]!);
  await ui.click(ui.button('Set course'));
  await wait();
  expect(chosen).toEqual([wanted]);
});

it('says nothing about rations, hunger or closed routes', async () => {
  await open('map');
  for (const preview of Object.keys(MAP_PREVIEWS)) {
    ui.unmount();
    await open(preview);
    const closed = [id(choices()[0]!)];
    await act(() => {
      ui.store.data.value = { ...ui.store.data.value, closedNodes: closed };
    });
    for (const choice of choices()) {
      await act(() => choice.focus());
      expect(ui.text('.map-card').toLowerCase()).not.toMatch(/ration|starv|hung|closed|leaves/);
    }
  }
  await ui.click(choices()[0]!);
  await wait();
  expect(chosen).toHaveLength(1);
});

it('names the diner and never speaks of par', async () => {
  await open('map-mid');
  expect(ui.text('.map-goal')).toMatch(/^A★ Diner ?\d+ stops away$/);
  expect(ui.text('.map-speed')).toMatch(/^0\.\d{4}c ?Redline 0\.\d{4}c$/);
  expect(ui.text('.map')).not.toMatch(/\bpar\b/i);
  ui.unmount();
  await open('map-scanner');
  expect(ui.text('.map-speed')).toContain('Riding the redline!');
});

it('shows what is on offer: speed, danger and the way there', async () => {
  await open('map');
  const facts = ui.text('.map-facts');
  expect(facts).toMatch(/Speed on offer ?×\d\.\d/);
  expect(facts).toMatch(/Risk ?(Calm|Mild|Tricky|Dangerous|Deadly)/);
  expect(ui.text('.map-trip')).toContain('light-years away');
});

it('marks flown systems with their medal and shows the stars of the run', async () => {
  await open('map-mid');
  const golds = ui.root.querySelectorAll<HTMLElement>('.is-visited.map-medal--3');
  expect(golds).toHaveLength(2);
  expect(ui.text('.map-stars')).toBe('12');
  await point(golds[0]!, 'pointerenter', 'mouse');
  expect(ui.text('.map-note')).toContain('You flew here. Gold medal');
});

it('marks the lifeline and says who suggests it', async () => {
  await open('map-mid');
  expect(ui.root.querySelector('.map-choice.is-selected .map-lifering')).not.toBeNull();
  expect(ui.text('.map-note--lifeline')).toBe('Moxa strongly suggests this one');
});

it('waits for the end of a pause before it leaves', async () => {
  await open('map');
  await ui.click(choices()[0]!);
  await act(() => {
    ui.store.paused.value = true;
  });
  await wait(5000);
  expect(chosen).toEqual([]);
  await act(() => {
    ui.store.paused.value = false;
  });
  await wait();
  expect(chosen).toHaveLength(1);
});

it('does not fire after the screen is gone', async () => {
  await open('map');
  await ui.click(choices()[0]!);
  await act(() => {
    ui.store.mode.value = 'title';
  });
  await wait();
  expect(chosen).toEqual([]);
});

it('hides names and ratings beyond the next layer unless the scanner is aboard', async () => {
  await open('map');
  expect(ui.root.querySelectorAll('.is-far').length).toBeGreaterThan(20);
  expect(ui.root.querySelector('.is-far .map-pips')).toBeNull();
  ui.unmount();
  await open('map-scanner');
  expect(ui.root.querySelectorAll('.is-far .map-pips').length).toBeGreaterThan(20);
});

it('says in words what the resources are for', async () => {
  await open('map');
  const goods = [...ui.root.querySelectorAll('.map-card .map-loot b')].map((b) => b.textContent);
  expect(goods).toContain('Snacks');
  const tips = [...ui.root.querySelectorAll<HTMLElement>('.map-strip li')].map((li) => li.title);
  expect(tips).toHaveLength(6);
  expect(tips[0]).toMatch(/^Snacks: .*hull/);
});

it('writes the names of regions clear of the systems, and each region once on the last card', async () => {
  await open('map');
  const names = [...ui.root.querySelectorAll<SVGTextElement>('.map-region')];
  expect(names.length).toBeGreaterThan(1);
  const systems = [...ui.root.querySelectorAll<HTMLElement>('.map-systems .map-node')];
  for (const name of names) {
    const [x, y] = name
      .getAttribute('transform')!
      .match(/-?[\d.]+/g)!
      .map(Number) as [number, number];
    for (const { style } of systems) {
      const [dx, dy] = [Number.parseFloat(style.left) - x, Number.parseFloat(style.top) - y];
      expect(Math.hypot(dx, dy), name.textContent!).toBeGreaterThan(18);
    }
  }
  ui.unmount();
  await open('map-final');
  expect(ui.text('.map-card-kind')).toBe('The Centre of the Galaxy');
});
