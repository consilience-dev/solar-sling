import { Vector3 } from 'three';
import '@/ui/fonts';
import './bodies.css';
import { EXHIBITS, type Exhibit, exhibit } from '@/render/celestial/exhibits';
import { openStage, type Spot } from '@/render/celestial/stage';
import { defaultQuality } from '@/render/core/quality';
import { makeFlyby } from '@/render/worlds/flyby';
import { showPictureSign } from '../proto/picture-sign';

/** A page to look at every star, black hole, planet and pair: pick one, fly past it, or drag to look round it. */

const TUNING = {
  first: 'feeding-black-hole',
  longestFrame: 0.1,
  /** The controls leave the picture free after so long without a touch, s. */
  restAfter: 3.5,
  /** The pass: how long, s, how high over it, how far it bends, and where it starts, in sizes of what it passes. */
  pass: { seconds: 26, height: 0.42, bend: 0.9, lean: 0.35, from: 5.2 },
  look: { far: [1.15, 9] as const, start: 2.6, turn: 0.005, zoom: 0.0012, high: 1.45, tilt: 0.32 },
  drift: 0.02,
  clock: 20,
};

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
  const { game, stage } = await openStage(canvas, defaultQuality('high'));
  let shown: Exhibit = exhibit(TUNING.first);
  let clock = TUNING.clock;
  let t = 0;
  let isPassing = true;
  let isPlaying = true;
  let sinceTouch = 0;
  let [turn, tilt, far] = [0.6, TUNING.look.tilt, TUNING.look.start];

  const title = make('h1');
  const about = make('p');
  const after = make('p', { className: 'after' });
  const state = make('p', { role: 'status' });
  const pick = make('select');
  const groups = [...new Set(EXHIBITS.map((e) => e.group))].reverse();
  for (const group of groups) {
    const list = make('optgroup', { label: group });
    for (const e of EXHIBITS)
      if (e.group === group) list.append(make('option', { value: e.id }, e.name));
    pick.append(list);
  }
  const mode = make(
    'select',
    {},
    make('option', { value: 'pass' }, 'Fly past it'),
    make('option', { value: 'look' }, 'Look round it'),
  );
  const play = make('button', { type: 'button', textContent: 'Pause' });
  const time = make('input', { type: 'range', min: '0', max: '1', step: '0.001', value: '0' });
  time.setAttribute('aria-label', 'Moment of the pass');
  const hint = make('p', { className: 'note' });
  const timeRow = make('div', { className: 'time' }, make('label', {}, play, time));
  panel.append(
    make('div', { className: 'about' }, title, about, after, state),
    make(
      'div',
      { className: 'bar' },
      timeRow,
      make('label', {}, 'Show', pick),
      make('label', {}, 'View', mode),
      hint,
    ),
  );

  const describe = () => {
    title.textContent = shown.name;
    about.textContent = shown.about;
    after.textContent = `Modelled on: ${shown.after}`;
    hint.textContent = isPassing
      ? 'The ship flies itself here. In the game you steer.'
      : 'Drag to go round it. Scroll or pinch to go nearer.';
    time.disabled = !isPassing;
  };
  const show = async (id: string) => {
    const next = exhibit(id);
    pick.value = id;
    state.textContent = 'Fetching…';
    try {
      await stage.setSystem(next.system());
      shown = next;
      t = 0;
      state.textContent = '';
      describe();
    } catch (error) {
      console.error(error);
      state.textContent = 'This one could not be fetched. Pick it again to retry.';
    }
  };
  pick.onchange = () => show(pick.value);
  mode.onchange = () => {
    isPassing = mode.value === 'pass';
    describe();
  };
  const setPlaying = (on: boolean) => {
    isPlaying = on;
    play.textContent = on ? 'Pause' : 'Play';
  };
  play.onclick = () => setPlaying(!isPlaying);
  time.oninput = () => {
    t = Number(time.value) * TUNING.pass.seconds;
    setPlaying(false);
  };
  addEventListener('keydown', (e) => {
    const isControl =
      e.target instanceof HTMLButtonElement || e.target instanceof HTMLSelectElement;
    if (e.code !== 'Space' || isControl) return;
    e.preventDefault();
    setPlaying(!isPlaying);
  });
  for (const kind of ['pointermove', 'pointerdown', 'keydown', 'focusin'])
    addEventListener(kind, () => {
      sinceTouch = 0;
    });

  const touches = new Map<number, PointerEvent>();
  const { look } = TUNING;
  const nearer = (by: number) => {
    far = Math.min(look.far[1], Math.max(look.far[0], far * by));
  };
  const spread = () => {
    const [a, b] = [...touches.values()];
    return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
  };
  const toLook = () => {
    if (!isPassing) return;
    isPassing = false;
    mode.value = 'look';
    describe();
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, e);
  };
  canvas.onpointermove = (e) => {
    const last = touches.get(e.pointerId);
    if (!last) return;
    const before = spread();
    touches.set(e.pointerId, e);
    toLook();
    if (touches.size > 1) {
      const now = spread();
      if (before > 0 && now > 0) nearer(before / now);
      return;
    }
    turn -= (e.clientX - last.clientX) * look.turn;
    tilt += (e.clientY - last.clientY) * look.turn;
    tilt = Math.min(look.high, Math.max(-look.high, tilt));
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => {
    touches.delete(e.pointerId);
  };
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      sinceTouch = 0;
      toLook();
      nearer(Math.exp(e.deltaY * look.zoom));
    },
    { passive: false },
  );

  const fit = () => game.resize(innerWidth, innerHeight, devicePixelRatio);
  addEventListener('resize', fit);
  fit();
  showPictureSign(game);

  const spot: Spot = {
    ...{ position: new Vector3(), nose: new Vector3(), up: new Vector3(0, 1, 0) },
    speed: 0,
  };
  const point = { position: new Vector3(), velocity: new Vector3() };
  /** Along a hyperbola past the middle, with the nose a little toward it. */
  const passAt = (at: number) => {
    const { pass } = TUNING;
    const { size: radius } = shown;
    const speed = (2 * pass.from * radius) / pass.seconds;
    const height = pass.height * radius;
    makeFlyby({ radius, height, speed, bend: pass.bend, lean: pass.lean }).at(
      at - pass.seconds * 0.55,
      point,
    );
    spot.position.copy(point.position);
    spot.speed = Math.min(300, point.velocity.length());
    spot.nose.copy(point.velocity).normalize();
    // Toward it while it is ahead, and a look back once it is behind.
    const to = point.position.clone().negate().normalize();
    spot.nose.lerp(to, 0.55 + 0.3 * Math.min(1, at / pass.seconds)).normalize();
    spot.up.set(0, 1, 0);
  };
  const lookAt = () => {
    const { size } = shown;
    const flat = Math.cos(tilt);
    spot.position.set(Math.sin(turn) * flat, Math.sin(tilt), Math.cos(turn) * flat);
    spot.nose.copy(spot.position).negate();
    spot.position.multiplyScalar(far * size);
    spot.up.set(0, 1, 0);
    spot.speed = 0;
  };

  const draw = (dt: number) => {
    const frame = { alpha: 1, dt, time: clock };
    if (isPassing) passAt(t);
    else lookAt();
    stage.show(spot, frame);
    game.render(frame);
    sinceTouch += dt;
    panel.classList.toggle('is-resting', isPlaying && sinceTouch > TUNING.restAfter);
    if (isPlaying) time.value = String(t / TUNING.pass.seconds);
  };
  let last: number | null = null;
  const loop = (ms: number) => {
    const dt = last === null ? 0 : Math.min(TUNING.longestFrame, (ms - last) / 1000);
    last = ms;
    if (isPlaying) {
      clock += dt;
      if (isPassing) t = (t + dt) % TUNING.pass.seconds;
      else if (touches.size === 0) turn += TUNING.drift * dt;
    }
    draw(dt);
    requestAnimationFrame(loop);
  };
  await show(shown.id);
  // For checks without a graphics card: the page draws only when told to.
  if (location.hash !== '#step') return void requestAnimationFrame(loop);
  Object.assign(window, {
    async look(id: string, from: number[], to: number[], at: number, hasShip = true) {
      if (shown.id !== id) await show(id);
      const position = new Vector3(...from);
      const nose = new Vector3(...to).sub(position).normalize();
      const frame = { alpha: 1, dt: 0, time: at };
      do stage.show({ position, nose, up: new Vector3(0, 1, 0), speed: 150 }, frame, hasShip);
      while (!stage.isReady);
      game.render(frame);
    },
    async pass(id: string, share: number, at: number) {
      if (shown.id !== id) await show(id);
      clock = at;
      t = share * TUNING.pass.seconds;
      isPassing = true;
      draw(0);
    },
    isOpen: true,
  });
}

start().catch((error: unknown) => {
  console.error(error);
  panel.replaceChildren(
    make('p', { className: 'trouble' }, 'This page needs WebGL 2, and could not start it here.'),
  );
});
