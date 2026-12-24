import '@/ui/fonts';
import './worlds.css';
import { defaultQuality } from '@/render/core/quality';
import { DEMO, DEMO_SETTINGS, type DemoSettings, openDemo } from '@/render/worlds/demo-view';
import { showPictureSign } from '../proto/picture-sign';

/** A page that flies itself past a planet or a black hole, over and over, with the clock and the body in the viewer's hands. */

const TUNING = {
  /** A longer frame than this is not caught up on, s. */
  longestFrame: 0.1,
  /** The numbers change this often, s. */
  numbersEvery: 0.1,
  /** The controls leave the picture free after so long without a touch while it plays, s. */
  restAfter: 2.5,
};

const settings: DemoSettings = { ...DEMO_SETTINGS, look: 'hole' };
let t = DEMO.from;
let clock = 0;
let pace = 1;
let isPlaying = true;

const panel = document.getElementById('panel')!;
const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

async function start(): Promise<void> {
  const canvas = make('canvas');
  document.getElementById('view')!.append(canvas);
  const { game, view } = await openDemo(canvas, defaultQuality('high'));
  view.set(settings);

  const numbers = make('p', { className: 'numbers' });
  const play = make('button', { type: 'button', textContent: 'Pause' });
  const time = make('input', {
    type: 'range',
    min: String(DEMO.from),
    max: String(DEMO.to),
    step: '0.01',
    value: String(t),
  });
  time.setAttribute('aria-label', 'Moment of the flight');
  const slider = (min: number, max: number, step: number, value: number) =>
    make('input', {
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(value),
    });
  const speed = slider(0.25, 3, 0.05, pace);
  const size = slider(400, 4000, 100, settings.radius);
  const choice = (options: Record<string, string>) =>
    make(
      'select',
      {},
      ...Object.entries(options).map(([value, text]) => make('option', { value }, text)),
    );
  const look = choice({
    hole: 'Black hole',
    ocean: 'Ocean world',
    giant: 'Banded giant',
    moon: 'Bare rock',
  });
  const camera = choice({
    auto: 'Ahead, then look back',
    ahead: 'Always ahead',
    back: 'Always back',
  });
  const tick = (isOn: boolean) => make('input', { type: 'checkbox', checked: isOn });
  const down = tick(settings.hasDown);
  const stretch = tick(settings.isStretched);
  panel.append(
    numbers,
    make(
      'div',
      { className: 'bar' },
      make('div', { className: 'time' }, make('label', {}, play, time)),
      make('label', {}, 'Fly past', look),
      make('label', {}, 'Size', size),
      make('label', {}, 'Speed', speed),
      make('label', {}, 'Camera', camera),
      make('label', {}, down, 'The big body becomes down'),
      make('label', {}, stretch, 'Far bodies look farther'),
      make(
        'p',
        { className: 'note' },
        'The path, the nose and the look back belong to this demo. In the real flight you steer, and look back with the right stick.',
      ),
    ),
  );

  const setPlaying = (on: boolean) => {
    isPlaying = on;
    play.textContent = on ? 'Pause' : 'Play';
  };
  play.onclick = () => setPlaying(!isPlaying);
  time.oninput = () => {
    t = Number(time.value);
    setPlaying(false);
  };
  speed.oninput = () => {
    pace = Number(speed.value);
  };
  const change = (next: Partial<DemoSettings>) => view.set(Object.assign(settings, next));
  size.oninput = () => change({ radius: Number(size.value) });
  look.onchange = () => change({ look: look.value as DemoSettings['look'] });
  camera.onchange = () => change({ view: camera.value as DemoSettings['view'] });
  down.onchange = () => change({ hasDown: down.checked });
  stretch.onchange = () => change({ isStretched: stretch.checked });
  addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    setPlaying(!isPlaying);
  });

  let sinceTouch = 0;
  for (const kind of ['pointermove', 'pointerdown', 'keydown', 'focusin'])
    addEventListener(kind, () => {
      sinceTouch = 0;
    });

  const fit = () => game.resize(innerWidth, innerHeight, devicePixelRatio);
  addEventListener('resize', fit);
  fit();
  showPictureSign(game);

  let sinceNumbers = TUNING.numbersEvery;
  const draw = (dt: number) => {
    clock += dt;
    const frame = { alpha: 1, dt, time: clock };
    const now = view.show(t, frame);
    game.render(frame);
    sinceTouch += dt;
    panel.classList.toggle('is-resting', isPlaying && sinceTouch > TUNING.restAfter);
    sinceNumbers += dt;
    if (sinceNumbers < TUNING.numbersEvery) return;
    sinceNumbers = 0;
    if (isPlaying) time.value = String(t);
    const line = (value: string, text: string) => [make('b', {}, value), text, make('br')];
    numbers.replaceChildren(
      ...line(String(Math.round(now.speed)), 'speed'),
      ...line(
        String(Math.round(now.height)),
        settings.look === 'hole' ? 'to the horizon' : 'above the ground',
      ),
      ...line(`${now.across.toFixed(now.across < 10 ? 1 : 0)}°`, 'of your view, side to side'),
      ...line(String(Math.round(now.ships)), 'ships would fit across it'),
      ...line(String(Math.round(game.stats().fps)), 'frames a second'),
    );
  };

  let last: number | null = null;
  const loop = (ms: number) => {
    const dt = last === null ? 0 : Math.min(TUNING.longestFrame, (ms - last) / 1000);
    last = ms;
    if (isPlaying) {
      t += dt * pace;
      if (t > DEMO.to) t = DEMO.from;
    }
    draw(dt);
    if (!isStepped) requestAnimationFrame(loop);
  };
  // For checks without a graphics card: the page draws only when told to, `window.step(t, dt)`.
  const isStepped = location.hash === '#step';
  Object.assign(window, {
    step: (at: number, dt: number) => {
      t = at;
      draw(dt);
    },
  });
  if (isStepped) draw(0);
  else requestAnimationFrame(loop);
}

start().catch((error: unknown) => {
  console.error(error);
  panel.replaceChildren(
    make('p', { className: 'trouble' }, 'This page needs WebGL 2, and could not start it here.'),
  );
});
