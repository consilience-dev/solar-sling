import '@/ui/fonts';
import './engines.css';
import { type Drive, openBench, SHIP_NAMES } from '@/render/ship/engines/bench';
import { STYLE_IDS, STYLES } from '@/render/ship/engines/styles';
import { el } from '../proto/dom';

/** The page of the engines: a ship that flies itself, and buttons for how its engines look and what they do. */

const TUNING = { longestFrame: 0.1, renew: 0.5 };

const host = document.getElementById('view')!;
const panel = document.getElementById('panel')!;

async function start(): Promise<void> {
  const canvas = el('canvas');
  host.append(canvas);
  const speed = el('p', 'speed', 'Painting the sky…');
  panel.append(speed);
  await new Promise((go) => setTimeout(go, 30));
  const bench = await openBench(canvas, { isQuick: location.hash === '#step' });
  const fit = () =>
    bench.resize(
      Math.max(1, host.clientWidth),
      Math.max(1, host.clientHeight),
      devicePixelRatio || 1,
    );
  addEventListener('resize', fit);
  fit();

  /** A row of buttons of which one is down. */
  const row = <T extends string>(
    label: string,
    choices: readonly (readonly [T, string])[],
    first: T,
    pick: (id: T) => void,
  ) => {
    const buttons = choices.map(([id, text]) => {
      const node = el('button', '', text);
      node.type = 'button';
      node.setAttribute('aria-pressed', String(id === first));
      node.onclick = () => {
        for (const one of buttons) one.setAttribute('aria-pressed', String(one === node));
        pick(id);
      };
      return node;
    });
    const group = el('div', 'group', el('span', '', label), ...buttons);
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    return group;
  };
  const boost = el('button', '', 'Boost!');
  boost.type = 'button';
  boost.onclick = () => bench.boost();
  const flight = row<Drive>(
    'Flight',
    [
      ['show', 'All in turn'],
      ['drift', 'Drift'],
      ['push', 'Push'],
    ],
    'show',
    (drive) => bench.setDrive(drive),
  );
  flight.append(boost);
  panel.append(
    el(
      'div',
      'bar',
      row(
        'Engines',
        STYLE_IDS.map((id) => [id, STYLES[id].name] as const),
        STYLE_IDS[0]!,
        (id) => bench.setStyle(id),
      ),
      flight,
      row(
        'Ship',
        SHIP_NAMES.map((id, i) => [id, String(i + 1)] as const),
        SHIP_NAMES[0]!,
        (id) => bench.setShip(id),
      ),
    ),
  );

  let held: PointerEvent | null = null;
  host.addEventListener('pointerdown', (e) => {
    held = e;
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove', (e) => {
    if (!held || held.pointerId !== e.pointerId) return;
    bench.drag(
      (e.clientX - held.clientX) / host.clientHeight,
      (e.clientY - held.clientY) / host.clientHeight,
    );
    held = e;
  });
  for (const type of ['pointerup', 'pointercancel'] as const)
    host.addEventListener(type, () => {
      held = null;
    });
  host.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      bench.zoom(e.deltaY);
    },
    { passive: false },
  );

  // For checks without a graphics card the page draws only when told to.
  Object.assign(window, { bench });
  if (location.hash === '#step') return;
  let last: number | null = null;
  let [frames, passed] = [0, 0];
  const loop = (ms: number) => {
    requestAnimationFrame(loop);
    const took = last === null ? 0 : (ms - last) / 1000;
    last = ms;
    if (document.hidden) return;
    bench.draw(Math.min(TUNING.longestFrame, took));
    frames++;
    passed += took;
    if (passed < TUNING.renew) return;
    speed.textContent = `${Math.round(frames / passed)} fps · drag to look round, scroll to come closer`;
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
