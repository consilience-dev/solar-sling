import '@/ui/fonts';
import './looks.css';
import { openMoving } from '@/render/celestial/study/moving';
import { gpuName } from '@/render/core/gpuInfo';
import { el } from '../proto/dom';
import { PLACES } from './places';
import { type Found, lineOf, verdict } from './timing';

/** The page of the new look in motion: a few places to look round in, and a test of how fast each is drawn. */

const TUNING = {
  /** How long each thing is timed at least, ms. */
  test: 450,
  /** The place where what all places share is left out too. */
  shared: 'star',
  longestFrame: 0.1,
  /** How often the speed in the corner is renewed, s. */
  renew: 0.5,
};

const host = document.getElementById('view')!;
const panel = document.getElementById('panel')!;

async function start(): Promise<void> {
  const canvas = el('canvas');
  host.append(canvas);
  const speed = el('p', 'speed', 'Building the rocks…');
  panel.append(speed);
  await new Promise((go) => setTimeout(go, 30));
  const view = await openMoving(canvas, PLACES);
  const fit = () =>
    view.resize(
      Math.max(1, host.clientWidth),
      Math.max(1, host.clientHeight),
      devicePixelRatio || 1,
    );
  addEventListener('resize', fit);
  fit();

  let isTesting = false;
  let isLight = false;
  const button = (text: string, does: () => void) => {
    const node = el('button', '', text);
    node.type = 'button';
    node.onclick = does;
    return node;
  };
  const names = new Map(PLACES.map(({ id, name }) => [id, name]));
  const show = async (place: string) => {
    for (const [i, { id }] of PLACES.entries())
      choices[i]!.setAttribute('aria-pressed', String(id === place));
    // Some are painted the first time they are seen, which takes a moment.
    if (!isTesting) speed.textContent = `Painting ${names.get(place)!.toLowerCase()}…`;
    await view.go(place);
  };
  const choices = PLACES.map(({ id, name }) => button(name, () => void show(id)));
  const simple = button('Simplified', () => setLight(!isLight));
  const setLight = (on: boolean) => {
    isLight = on;
    simple.setAttribute('aria-pressed', String(on));
    view.setLevel(on ? 'light' : 'drawn');
  };
  const test = button('Test my speed', () => void measure());
  test.className = 'test';
  const bar = el('div', 'bar', ...choices, simple);
  const said = el('section', 'said');
  said.hidden = true;
  panel.append(bar, test, said);

  /** One frame with something left out, ms. */
  const without = async (what: string): Promise<number> => {
    const undo = view.without(what);
    const { frame } = await view.steady(TUNING.test);
    undo();
    return frame;
  };

  async function measure(): Promise<void> {
    if (isTesting) return;
    isTesting = true;
    const [before, wasLight] = [view.place, isLight];
    said.hidden = true;
    const locked = [test, ...bar.querySelectorAll('button')];
    for (const node of locked) node.disabled = true;
    const found: Found[] = [];
    for (const [i, { id, name }] of PLACES.entries()) {
      speed.textContent = `Testing ${name.toLowerCase()}, ${i + 1} of ${PLACES.length}. Leave this tab in front…`;
      setLight(false);
      await show(id);
      const { frame: drawn, page } = await view.steady(TUNING.test);
      const pieces: Found['pieces'] = {};
      for (const what of [...view.pieces, ...(id === TUNING.shared ? view.shared : [])])
        pieces[what] = await without(what);
      const bare = await without('all');
      setLight(true);
      const { frame: light } = await view.steady(TUNING.test);
      found.push({ name, bare, drawn, light, page, pieces });
    }
    speed.textContent = 'Testing the first once more…';
    setLight(false);
    await show(PLACES[0]!.id);
    const { frame: again } = await view.steady(TUNING.test);
    setLight(wasLight);
    await show(before);
    for (const node of locked) node.disabled = false;
    report(found, again);
    isTesting = false;
  }

  function report(found: readonly Found[], again: number): void {
    const { world, screen } = view.drawn();
    const gl = canvas.getContext('webgl2');
    const text = lineOf(
      found,
      again,
      `${world.width} × ${world.height} of ${screen.width} × ${screen.height}`,
      gl ? gpuName(gl) : '',
    );
    const body = el('tbody');
    for (const one of found)
      body.append(
        el(
          'tr',
          '',
          el('th', '', one.name),
          el('td', '', `${one.drawn.toFixed(1)} ms`),
          el('td', '', `${one.light.toFixed(1)} ms`),
          el('td', '', verdict(one)),
        ),
      );
    const heads = ['', 'As drawn', 'Simplified', 'What it means'].map((t) => el('th', '', t));
    const table = el('table', '', el('thead', '', el('tr', '', ...heads)), body);
    const whole = el('p', '', text);
    whole.hidden = true;
    const copy = button('Copy the result', () => {
      navigator.clipboard.writeText(text).then(
        () => {
          copy.textContent = 'Copied';
        },
        () => {
          // Refused inside a frame: the text is selected, for the player's own copy.
          whole.hidden = false;
          getSelection()?.selectAllChildren(whole);
          copy.textContent = 'Selected, now press Cmd C';
        },
      );
    });
    const close = button('Close', () => {
      said.hidden = true;
    });
    said.replaceChildren(
      el('h1', '', 'How fast it runs here'),
      el('p', '', 'Smooth play needs each picture done in under 16 ms, with a few to spare.'),
      table,
      whole,
      el('div', 'row', copy, close),
    );
    said.hidden = false;
    copy.focus();
  }

  let held: PointerEvent | null = null;
  host.addEventListener('pointerdown', (e) => {
    held = e;
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove', (e) => {
    if (!held || held.pointerId !== e.pointerId) return;
    view.drag(
      (e.clientX - held.clientX) / host.clientHeight,
      (e.clientY - held.clientY) / host.clientHeight,
    );
    held = e;
  });
  for (const type of ['pointerup', 'pointercancel'] as const)
    host.addEventListener(type, () => {
      held = null;
    });

  await show(PLACES[0]!.id);
  // For checks without a graphics card the page draws only when told to.
  Object.assign(window, {
    looks: { view, show, setLight, measure, places: PLACES.map(({ id }) => id) },
  });
  if (location.hash === '#step') return;
  let last: number | null = null;
  let [frames, passed] = [0, 0];
  const loop = (ms: number) => {
    requestAnimationFrame(loop);
    const took = last === null ? 0 : (ms - last) / 1000;
    last = ms;
    if (isTesting || document.hidden) return;
    view.draw(Math.min(TUNING.longestFrame, took));
    frames++;
    passed += took;
    if (passed < TUNING.renew) return;
    const { world } = view.drawn();
    speed.textContent = `${Math.round(frames / passed)} fps · ${world.width} × ${world.height} pixels · drag to look round`;
    frames = passed = 0;
  };
  requestAnimationFrame(loop);
}

start().catch((error: unknown) => {
  console.error(error);
  panel.replaceChildren(
    el('section', 'said', 'This page needs WebGL 2, and could not start here.'),
  );
});
