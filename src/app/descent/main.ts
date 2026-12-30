import '@/ui/fonts';
import '@/ui/tokens.css';
import './descent.css';
import { defaultQuality } from '@/render/core/quality';
import { makeRay } from '@/render/story/ships/ray-flight';
import { OwnTiles, openVoyage, type Planetary, sunOf, type TileSource } from '@/render/voyage';
import { ground, voyage } from '@/sim';
import type { Commands } from '../controls/bindings';
import { aim, Controls, noHands, nothingHeld } from '../controls/input';
import { HelperTiles } from '../voyage/tiles';
import { lengthWords, speedWords } from '../voyage/words';
import { dress } from './look';
import { PLANET, ROUTE, storySystem } from './world';

/** One unbroken flight in Taren's ship: from orbit, through the air and the clouds, to just over the ground. */

const TUNING = {
  /** Pieces are built by so many helpers: this world is made up as one goes, and has few maps to keep. */
  helpers: 4,
  step: 1 / 120,
  longestFrame: 0.25,
  /** The hands take over from the computer when they push further than this. */
  hands: 0.35,
  /** Seconds that a note stays, frames this long count as waits, ms, and frames that the first ground may take. */
  ...{ note: 6, wait: 33, ready: 1500 },
  camera: { fov: 78, distance: 330, height: 62, angle: -5, stiffness: 0.55 },
};

const query = new URLSearchParams(location.search);
const isStepped = query.has('step');
const byId = (id: string) => document.getElementById(id)!;
const host = byId('view');
const canvas = document.createElement('canvas');
host.append(canvas);

voyage.SYSTEMS.splice(
  0,
  voyage.SYSTEMS.length,
  storySystem(Number(query.get('seed')) || undefined),
);
const planet = voyage.findBody(PLANET).body;
const { files: _, paint, ...rest } = ground.groundFor(planet)!;
dress(planet);
const planetary: Planetary[] = [
  { body: PLANET, paint, sun: sunOf(planet), spec: { ...rest, maps: [] } },
];
const own = new ground.Ground(planetary[0]!.spec);
const grounds: voyage.Grounds = (id) => (id === PLANET ? own : undefined);

const { game, view } = await openVoyage(
  canvas,
  defaultQuality('high'),
  undefined,
  makeRay,
  !query.has('told'),
);
let tiles: TileSource = new OwnTiles(planetary, isStepped ? 1000 : 1);
if (!isStepped)
  tiles = new HelperTiles(
    planetary,
    () => {
      tiles = new OwnTiles(planetary);
      view.load({ tiles, maps: {}, grounds });
    },
    TUNING.helpers,
  );
view.load({ tiles, maps: {}, grounds });
view.setCameraValues(TUNING.camera);
const resize = () =>
  game.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), devicePixelRatio || 1);
addEventListener('resize', resize);
resize();

// The display: small, so that the picture has the page.
const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
type Command = 'down' | 'mine' | 'proof';
const COMMANDS: Commands<Command> = {
  keys: { KeyR: 'down', KeyG: 'mine', KeyI: 'proof' },
  pad: { 8: 'down', 3: 'mine' },
  shared: {},
};
const page = byId('page');
const speedLine = make('b');
const heightLine = make('span');
const note = make('div', { className: 'note' });
const proof = make('div', { className: 'proof', hidden: true });
const button = (text: string, key: string, command: Command) =>
  make('button', { type: 'button', onclick: () => run(command) }, text, make('kbd', {}, key));
const loading = make(
  'div',
  { className: 'loading' },
  'Building the planet',
  make('b', {}, make('i')),
);
page.append(
  make('div', { className: 'instruments' }, speedLine, heightLine),
  note,
  proof,
  make(
    'div',
    { className: 'tools' },
    button('From orbit', 'R', 'down'),
    button('Fly it yourself', 'G', 'mine'),
  ),
  loading,
);
let noteFor = 0;
function say(text: string): void {
  note.textContent = text;
  note.classList.add('is-on');
  noteFor = TUNING.note;
}

const { place: from, toward } = voyage.startOf(ROUTE, planet.radius);
let state: voyage.Voyage;
let glide: voyage.Glide | null = null;
const last = { at: [0, 0, 0], nose: [0, 0, 0], up: [0, 0, 0] };
let time = 0;
let left = 0;
function keepLast(): void {
  last.at = [...state.at];
  last.nose = [...state.nose];
  last.up = [...state.up];
}
/** Back in orbit, and the computer flies. */
function begin(): void {
  state = voyage.createVoyage(PLANET, grounds, ROUTE.high, voyage.placeOf(from), toward);
  state.v = state.nose.map((x) => x * 1000) as voyage.Vec;
  glide = voyage.beginGlide(ROUTE);
  keepLast();
  view.jump();
}
begin();
function run(command: Command): void {
  if (command === 'down') begin();
  else if (command === 'proof') proof.hidden = !proof.hidden;
  else takeOver();
  (document.activeElement as HTMLElement | null)?.blur();
}
/** The hands take the ship as it flies, wherever that is. */
function takeOver(): void {
  if (!glide) return;
  glide = null;
  say('The ship is yours. Space: engine. W A S D: turn. V: brake. R: from orbit again');
}

const controls = new Controls<Command>(COMMANDS);
const held = nothingHeld();
const hands = noHands();
let dragFrom: readonly [number, number] | null = null;
const drag: [number, number] = [0, 0];
host.addEventListener('pointerdown', (e) => {
  dragFrom = [e.clientX, e.clientY];
  host.setPointerCapture(e.pointerId);
});
host.addEventListener('pointermove', (e) => {
  if (!dragFrom) return;
  const turn = (by: number) => Math.max(-1, Math.min(1, by / (host.clientHeight * 0.5)));
  drag[0] = turn(dragFrom[0] - e.clientX);
  drag[1] = turn(dragFrom[1] - e.clientY);
});
for (const kind of ['pointerup', 'pointercancel'] as const)
  host.addEventListener(kind, () => {
    dragFrom = null;
    drag[0] = drag[1] = 0;
  });

function step(dt: number): void {
  controls.step();
  controls.read(held);
  const push = Math.max(Math.abs(held.x), Math.abs(held.y), held.thrust, held.reverse);
  if (push > TUNING.hands) takeOver();
  if (glide) {
    voyage.stepGlide(state, glide, grounds, dt);
    if (glide.isDone) takeOver();
    return;
  }
  const { right, up } = view.axes();
  aim(held, { engine: 'rocket', invertPitch: false, cameraRight: right, cameraUp: up }, hands);
  const input = { ...hands, brake: hands.sling, sling: false, drift: false, boost: false };
  voyage.stepVoyage(state, input, grounds, () => {}, dt);
}
/** Between the last two steps, so that the picture moves evenly whatever the screen's own pace is. */
function between(alpha: number): voyage.Voyage {
  const mix = (a: readonly number[], b: readonly number[]) =>
    b.map((x, i) => a[i]! + (x - a[i]!) * alpha) as voyage.Vec;
  return {
    ...state,
    at: mix(last.at, state.at),
    nose: voyage.unitOf(mix(last.nose, state.nose)),
    up: voyage.unitOf(mix(last.up, state.up)),
  };
}

const slow = { longest: 0, over: 0, frames: 0 };
function display(dt: number, took: number): void {
  speedLine.textContent = speedWords(voyage.lengthOf(state.v));
  heightLine.textContent = `${lengthWords(Math.max(0, state.height))} over the ground`;
  noteFor -= dt;
  if (noteFor <= 0) note.classList.remove('is-on');
  if (took > 0) {
    slow.frames++;
    slow.longest = Math.max(slow.longest, took);
    if (took > TUNING.wait) slow.over++;
  }
  if (proof.hidden) return;
  const { drawn, missing, waiting } = view.status;
  const { fps, cpuMs, gpuMs, triangles } = game.stats();
  proof.textContent = `${fps.toFixed(0)} pictures a second · chip ${gpuMs?.toFixed(1) ?? '?'} ms · code ${cpuMs.toFixed(1)} ms · longest ${Math.round(slow.longest)} ms, ${slow.over} over ${TUNING.wait} · ground: ${drawn} pieces, ${missing} missing, ${waiting} being made · ${(triangles / 1e6).toFixed(2)} M triangles`;
}

function frame(dt: number, took = 0): void {
  for (const command of controls.commands()) run(command);
  left += dt;
  while (left >= TUNING.step - 1e-9) {
    left -= TUNING.step;
    keepLast();
    step(TUNING.step);
  }
  controls.settle();
  draw(dt, between(Math.max(0, Math.min(1, left / TUNING.step))));
  display(dt, took);
}
function draw(dt: number, shown: voyage.Voyage): void {
  time += dt;
  const info = { alpha: 1, dt, time };
  view.look(...(dragFrom ? drag : controls.look()));
  view.update(shown, info, PLANET);
  game.render(info);
}

Object.assign(window, {
  descent: {
    view,
    game,
    planet,
    frame,
    voyage,
    own,
    paint,
    begin,
    draw: (dt: number) => draw(dt, state),
    slow,
    get glide() {
      return glide;
    },
    /** Flies on without a picture. */
    skip(seconds: number) {
      for (let t = 0; t < seconds; t += TUNING.step) step(TUNING.step);
      keepLast();
      view.jump();
    },
    get state() {
      return state;
    },
    /** Puts the ship anywhere: `down` is how many degrees below level it looks, `way` which way round, from north. */
    put(height: number, place: [number, number], down = 0, way = 0) {
      const up = voyage.directionAt(...place);
      const north = voyage.levelAt(up, [0, 1, 0]);
      const east = [
        north[1] * up[2] - north[2] * up[1],
        north[2] * up[0] - north[0] * up[2],
        north[0] * up[1] - north[1] * up[0],
      ];
      const [c, s] = [Math.cos((way * Math.PI) / 180), Math.sin((way * Math.PI) / 180)];
      const toward = north.map((n, i) => n * c + east[i]! * s) as voyage.Vec;
      state = voyage.createVoyage(PLANET, grounds, height, place, toward);
      const lean = Math.tan((down * Math.PI) / 180);
      state.nose = voyage.unitOf(state.nose.map((x, i) => x - lean * state.up[i]!) as voyage.Vec);
      state.up = voyage.levelAt(state.nose, state.up);
      state.v = state.nose.map((x) => x * 100) as voyage.Vec;
      glide = null;
      keepLast();
      view.jump();
    },
    settle(most = 40) {
      const info = { alpha: 1, dt: 1e-3, time };
      for (let i = 0; i < most; i++) {
        time = info.time += 0.1;
        view.update(state, info, PLANET);
        if (view.status.waiting === 0) break;
      }
      draw(1e-3, state);
      return view.status.waiting;
    },
  },
});
/** The one wait of the page: until all the ground round the ship is there. */
async function getReady(): Promise<void> {
  for (let i = 0; i < TUNING.ready; i++) {
    time += TUNING.step;
    view.update(state, { alpha: 1, dt: TUNING.step, time }, PLANET);
    if (view.status.waiting === 0 && tiles.busy === 0 && i > 2) break;
    await new Promise((go) => setTimeout(go, 1000 / 60));
  }
  view.warm();
}
if (isStepped) frame(0);
else {
  await getReady();
  view.jump();
  let before: number | null = null;
  const loop = (ms: number) => {
    const dt = before === null ? 0 : (ms - before) / 1000;
    before = ms;
    frame(dt > TUNING.longestFrame ? 0 : dt, dt * 1000);
    if (!query.has('told')) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
loading.remove();
Object.assign(window, { ready: true });
