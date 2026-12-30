import './duel.css';
import { defaultQuality } from '@/render/core/quality';
import { OwnTiles, openVoyage, type Planetary, sunOf, type TileSource } from '@/render/voyage';
import { ground, voyage } from '@/sim';
import { HelperTiles } from '../voyage/tiles';
import { EYE_END, EYE_WAY, eyeAt } from './eye-way';
import { dress } from './look';
import { ReadOut } from './read-out';
import { landing, PLANET, ROUTE, storySystem } from './world';

/** The same flight as the WebGPU test page, in WebGL2, live, with the same numbers on the screen. */
type Vec = voyage.Vec;

const TUNING = {
  /** Most pixels at picture size 100 %, as on the other page. */
  pixels: 2.3e6,
  sizes: [1, 0.75, 0.5],
  /** Turning by the mouse, rad for each point, and how far up and down one can look. */
  ...{ turn: 0.0035, steepest: 1.55 },
  /** Free flight: speed for each m of height, 1/s, the least, m/s, how much faster with Shift, and the lowest eye, m. */
  free: { by: 0.7, least: 3, fast: 5, eye: 2.5 },
  longestFrame: 0.1,
  /** Of the picture, beside the game's own. */
  film: { exposure: 1.6, contrast: 1.55 },
  /** Pieces are asked for this far ahead of a flight no faster than this, m/s. */
  ahead: 200_000,
  every: 250,
  /** Pieces are built by so many helpers, if the computer has the cores: with 4 the land below 1 km came late. */
  helpers: 7,
  /** Rounds that the first ground may take. */
  ready: 4000,
};
/** The other page of the pair. */
const OTHER = 'https://claude.ai/artifact/QCSX9SxgtB8xRvJBuhwGnR';

const query = new URLSearchParams(location.search);
const isStepped = query.has('step');
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = byId<HTMLCanvasElement>('view');
const read = byId('read');
const readOut = new ReadOut('WebGL2');
canvas.addEventListener('webglcontextlost', (e) =>
  readOut.loseDevice(
    performance.now(),
    (e as WebGLContextEvent).statusMessage || 'no reason given',
  ),
);

voyage.SYSTEMS.splice(0, voyage.SYSTEMS.length, storySystem());
const planet = voyage.findBody(PLANET).body;
const { files: _, paint, ...rest } = ground.groundFor(planet)!;
dress(planet, { isTall: true });
const planetary: Planetary[] = [
  { body: PLANET, paint, sun: sunOf(planet), spec: { ...rest, maps: [] } },
];
const own = new ground.Ground(planetary[0]!.spec);
const grounds: voyage.Grounds = (id) => (id === PLANET ? own : undefined);

const { game, view } = await openVoyage(
  canvas,
  defaultQuality('ultra'),
  undefined,
  undefined,
  false,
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
view.setEye({ fov: EYE_WAY.fov, ...TUNING.film });

let size = 0;
const shown: [number, number] = [0, 0];
function resize(): void {
  const wide = Math.max(1, innerWidth);
  const high = Math.max(1, innerHeight);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const cap = Math.sqrt(TUNING.pixels / (wide * high * dpr * dpr));
  const scale = dpr * Math.min(1, cap) * TUNING.sizes[size]!;
  game.resize(wide, high, scale);
  canvas.style.width = canvas.style.height = '';
  shown[0] = canvas.width;
  shown[1] = canvas.height;
}
addEventListener('resize', resize);
resize();

const { target, head } = landing(planet.radius);
const landAt = (up: Readonly<Vec>, wide: number) => own.height(up[0], up[1], up[2], wide);

const state = voyage.createVoyage(PLANET, grounds, 1000, ROUTE.low, head);
const eye = {
  /** From the planet's middle, m, the level way it looks, and radians over level. */
  at: [0, 0, 0] as Vec,
  head: [...head] as Vec,
  pitch: 0,
};
let auto = -1;
let time = 0;
let height = 0;
let speed = 0;
const unit = (v: Readonly<Vec>) => voyage.unitOf([...v] as Vec);
const cross = (a: Readonly<Vec>, b: Readonly<Vec>): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const along = (parts: readonly (readonly [Readonly<Vec>, number])[]): Vec =>
  [0, 1, 2].map((i) => parts.reduce((s, [v, k]) => s + v[i]! * k, 0)) as Vec;

function place(t: number): void {
  const spot = eyeAt(t, target, head, planet.radius, landAt);
  eye.at = spot.up.map((x) => x * spot.far) as Vec;
  eye.head = spot.head;
  eye.pitch = spot.pitch;
}
/** Tells the picture where the eye is. */
function settle(dt: number): void {
  const last = [...state.at] as Vec;
  const up = unit(eye.at);
  const nose = along([
    [eye.head, Math.cos(eye.pitch)],
    [up, Math.sin(eye.pitch)],
  ]);
  state.at = eye.at.map((x, i) => x + planet.at[i]!) as Vec;
  state.nose = voyage.unitOf(nose);
  state.up = voyage.unitOf(cross(cross(nose, up), nose));
  state.ground = own.height(up[0], up[1], up[2]);
  height = voyage.lengthOf(eye.at) - planet.radius - state.ground;
  state.height = height;
  state.room = state.gearHeight = Math.max(1, height);
  const moved = state.at.map((x, i) => (dt > 0 ? (x - last[i]!) / dt : 0)) as Vec;
  speed = voyage.lengthOf(moved);
  const k = Math.min(1, TUNING.ahead / Math.max(1, speed));
  state.v = moved.map((x) => x * k) as Vec;
}
function jumpTo(t: number): void {
  place(t);
  settle(0);
  view.jump();
}

const keys = new Set<string>();
const FLY = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ShiftLeft'];
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || !FLY.includes(e.code)) return;
  keys.add(e.code);
  auto = -1;
  e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let isHeld = false;
canvas.addEventListener('pointerdown', (e) => {
  isHeld = true;
  canvas.setPointerCapture(e.pointerId);
});
for (const kind of ['pointerup', 'pointercancel'] as const)
  canvas.addEventListener(kind, () => {
    isHeld = false;
  });
canvas.addEventListener('pointermove', (e) => {
  if (!isHeld) return;
  auto = -1;
  const up = unit(eye.at);
  const a = -e.movementX * TUNING.turn;
  eye.head = unit(
    along([
      [eye.head, Math.cos(a)],
      [cross(up, eye.head), Math.sin(a)],
    ]),
  );
  const { steepest } = TUNING;
  eye.pitch = Math.max(-steepest, Math.min(steepest, eye.pitch - e.movementY * TUNING.turn));
});
let hasClouds = true;
const button = (id: string, press: (b: HTMLElement) => void) => {
  const b = byId(id);
  b.addEventListener('click', () => {
    press(b);
    b.blur();
  });
};
button('fly', () => {
  auto = 0;
});
button('orbit', () => {
  auto = -1;
  jumpTo(0);
});
button('clouds', (b) => {
  hasClouds = !hasClouds;
  view.setClouds(hasClouds);
  b.textContent = `Clouds: ${hasClouds ? 'on' : 'off'}`;
});
button('size', (b) => {
  size = (size + 1) % TUNING.sizes.length;
  resize();
  b.textContent = `Picture size: ${TUNING.sizes[size]! * 100}%`;
});
if (OTHER)
  document.body.append(
    Object.assign(document.createElement('a'), {
      ...{ id: 'other', href: OTHER, target: '_blank', rel: 'noopener' },
      textContent: 'The same flight in WebGPU',
    }),
  );

function step(dt: number): void {
  if (auto >= 0) {
    auto += dt / EYE_WAY.seconds;
    place(auto);
    if (auto >= EYE_END) auto = -1;
  } else {
    const { by, least, fast, eye: lowest } = TUNING.free;
    const up = unit(eye.at);
    const nose = along([
      [eye.head, Math.cos(eye.pitch)],
      [up, Math.sin(eye.pitch)],
    ]);
    const has = (code: string) => (keys.has(code) ? 1 : 0);
    const go = Math.max(least, height * by) * (has('ShiftLeft') ? fast : 1) * dt;
    eye.at = along([
      [eye.at, 1],
      [nose, (has('KeyW') - has('KeyS')) * go],
      [cross(eye.head, up), (has('KeyD') - has('KeyA')) * go],
      [up, (has('Space') - has('KeyC')) * go],
    ]);
    const now = unit(eye.at);
    const floor = planet.radius + own.height(now[0], now[1], now[2]) + lowest;
    if (voyage.lengthOf(eye.at) < floor) eye.at = now.map((x) => x * floor) as Vec;
    eye.head = voyage.levelAt(now, eye.head);
  }
  settle(dt);
}
function draw(dt: number): void {
  time += dt;
  const info = { alpha: 1, dt, time };
  view.update(state, info, PLANET);
  game.render(info);
}
const length = (m: number) => {
  const [n, unitOf] = m < 1000 ? [m, 'm'] : [m / 1000, 'km'];
  return `${n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString('en-US')} ${unitOf}`;
};
let saidAt = Number.NEGATIVE_INFINITY;
function say(now: number): void {
  if (now - saidAt < TUNING.every) return;
  saidAt = now;
  const { waiting, missing } = view.status;
  read.textContent = readOut.words(now, {
    ...{ size: shown, waiting, late: missing },
    ...{ height: length(Math.max(0, height)), speed: `${length(speed)}/s` },
  });
  if (readOut.isLost)
    read.append(
      '\n',
      Object.assign(document.createElement('span'), {
        ...{ className: 'lost', textContent: readOut.isLost },
      }),
    );
}

jumpTo(0);
Object.assign(window, {
  duel: {
    ...{ view, game, readOut, eye, state, jumpTo, draw, step, voyage },
    fly() {
      auto = 0;
    },
    get auto() {
      return auto;
    },
    get height() {
      return height;
    },
    /** A still at `t`, or at another height and look, with all its ground there. */
    still(
      t: number,
      o: { alt?: number; pitch?: number; turn?: number; exposure?: number; contrast?: number } = {},
    ) {
      auto = -1;
      view.setEye({ fov: EYE_WAY.fov, ...TUNING.film, ...o });
      place(t);
      const up = unit(eye.at);
      if (o.alt !== undefined) {
        const far = planet.radius + own.height(up[0], up[1], up[2]) + o.alt;
        eye.at = up.map((x) => x * far) as Vec;
      }
      if (o.pitch !== undefined) eye.pitch = (o.pitch * Math.PI) / 180;
      if (o.turn) {
        const a = (o.turn * Math.PI) / 180;
        eye.head = along([
          [eye.head, Math.cos(a)],
          [cross(up, eye.head), Math.sin(a)],
        ]);
      }
      settle(0);
      view.jump();
      for (let i = 0; i < 60; i++) {
        time += 0.1;
        view.update(state, { alpha: 1, dt: 1e-3, time }, PLANET);
        if (view.status.waiting === 0 && i > 3) break;
      }
      draw(1e-3);
      return view.status;
    },
  },
});
if (isStepped) draw(0);
else {
  // The one wait of the page: until the ground of the first picture is there.
  for (let i = 0; i < TUNING.ready; i++) {
    time += 1 / 120;
    view.update(state, { alpha: 1, dt: 1 / 120, time }, PLANET);
    if (view.status.waiting === 0 && tiles.busy === 0 && i > 2) break;
    await new Promise((go) => setTimeout(go, 4));
  }
  view.warm();
  view.jump();
  if (query.has('fly')) auto = 0;
  let last: number | null = null;
  const loop = (ms: number) => {
    const took = last === null ? null : ms - last;
    last = ms;
    const dt = Math.min(TUNING.longestFrame, (took ?? 0) / 1000);
    step(dt);
    draw(dt);
    readOut.add(ms, took, view.status.waiting, view.status.missing, height);
    say(ms);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
Object.assign(window, { ready: true });
