import '@/ui/fonts';
import '@/ui/tokens.css';
import './voyage.css';
import { Vector3 } from 'three';
import { defaultQuality } from '@/render/core/quality';
import { OwnTiles, openVoyage, type TileSource } from '@/render/voyage';
import { voyage } from '@/sim';
import type { Commands } from '../controls/bindings';
import { aim, Controls, noHands, nothingHeld } from '../controls/input';
import { showPictureSign } from '../proto/picture-sign';
import { loadGrounds } from './grounds';
import { HelperTiles } from './tiles';
import { lengthWords, speedWords, timeWords } from './words';

/** One flight, by hand or by the computer, from the ground of a planet to the ground of another star's planet. */

const TUNING = {
  step: 1 / 120,
  /** A longer frame than this is a page that was out of sight, s. */
  longestFrame: 0.25,
  start: 'mars',
  /** The ship looks at the wall of the canyon. */
  toward: [-0.2, -0.8, -0.8] as voyage.Vec,
  target: 'proxima-b',
  /** Other flights to watch: into the deep gas of a giant, and to the made star. */
  giant: 'jupiter',
  /** The made star that is there without being asked for: a living world with seas, and a giant with moons of ice. */
  system: '1-1597',
  /** Stars that "Another star" picks from. */
  stars: 36 ** 5,
  /** So many are looked at for a living world. One star in six has one. */
  tries: 200,
  /** The hands take over from the computer when they push further than this. */
  hands: 0.35,
  /** Seconds that a note stays. */
  note: 5,
  /** Watching: from the ground to the take-off, and from the arrival to the way down, s. */
  watch: { start: 2.5, land: 0.4 },
  /** Watching, the camera looks back at the planet that the ship leaves, between these heights, m. */
  back: [1500, 60_000_000],
  drag: 0.5,
  /** Below this height, m, the computer lands right here. */
  here: 200_000,
  /** Frames that the first ground may take before the flight begins without the last of it. */
  ready: 1500,
  /** Frames this long are counted as waits, ms. */
  wait: 50,
};

type Command = 'drive' | 'land' | 'next' | 'before' | 'again' | 'watch' | 'help';
const COMMANDS: Commands<Command> = {
  keys: {
    ...{ Enter: 'drive', ShiftLeft: 'drive', KeyG: 'land', KeyT: 'next', KeyY: 'before' },
    ...{ KeyR: 'again', KeyP: 'watch', KeyH: 'help' },
  },
  pad: { 3: 'drive', 12: 'land', 15: 'next', 14: 'before', 8: 'again', 9: 'help' },
  shared: {},
};

const byId = (id: string) => document.getElementById(id)!;
const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const page = byId('page');
const host = byId('view');
const canvas = make('canvas');
host.append(canvas);

const bar = make('i');
const loading = make('div', { className: 'loading' }, 'Fetching Mars', make('b', {}, bar));
page.append(loading);
/** `#1-abc` in the address of the page is another star to fly to. Every one that anybody can write down is there. */
const wanted = /#(1-[0-9a-z]{1,7})/.exec(location.hash)?.[1] ?? TUNING.system;
let made = voyage.openSystem(wanted);
let best = bestOf(made);
/** The best place to go: a living world, or else one with ground, or else a giant. */
function bestOf(system: voyage.StarSystem): voyage.Body {
  return system.bodies.filter((b) => b.kind !== 'star').sort((a, b) => worth(b) - worth(a))[0]!;
}
function worth(body: voyage.Body): number {
  const world = body.world;
  return world?.hasLife ? 3 : body.kind === 'rock' ? (world?.air ? 2 : 1) : 0;
}
const isStepped = location.hash.includes('step');

const { game, view } = await openVoyage(canvas, defaultQuality('high'));
const fetchGrounds = () =>
  loadGrounds((share) => {
    bar.style.width = `${100 * share}%`;
  });
let loaded = await fetchGrounds();
let tiles: TileSource;
function useGrounds(): void {
  const own = () => {
    tiles = new OwnTiles(loaded.planets, isStepped ? 1000 : 1);
    view.load({ ...loaded, tiles });
  };
  if (isStepped) {
    own();
    return;
  }
  // A browser that refuses helpers still gets its ground, a piece in each frame.
  tiles = new HelperTiles(loaded.planets, own);
  view.load({ ...loaded, tiles });
}
useGrounds();

const resize = () =>
  game.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), devicePixelRatio || 1);
addEventListener('resize', resize);
resize();
showPictureSign(game);

const listBodies = () => voyage.SYSTEMS.flatMap((s) => s.bodies.map((body) => ({ body })));
let bodies = listBodies();
let target = TUNING.target;
let state = voyage.createVoyage(TUNING.start, loaded.grounds, 0, undefined, TUNING.toward);
let shown = state;
const last = { at: [...state.at], nose: [...state.nose], up: [...state.up], system: state.system };
let isWatching = false;
/** While the worlds of another star are being built, nothing flies. */
let isOpening = false;
let watched = 0;
let time = 0;
let left = 0;

// The display.
const speedLine = make('b');
const placeLine = make('span');
const clockLine = make('span');
const targetLine = make('span');
const instruments = make(
  'div',
  { className: 'instruments' },
  speedLine,
  placeLine,
  clockLine,
  targetLine,
);
const mark = make('div', { className: 'mark' }, make('i'), make('span'));
const note = make('div', { className: 'note' });
const proof = make('div', { className: 'proof' });
const pick = make('select', { ariaLabel: 'Where to' });
function fillPick(): void {
  pick.replaceChildren(
    ...voyage.SYSTEMS.map((system) =>
      make(
        'optgroup',
        { label: `System of ${system.name}` },
        ...system.bodies.map((body) => make('option', { value: body.id }, body.name)),
      ),
    ),
  );
  pick.value = target;
}
fillPick();
pick.onchange = () => {
  target = pick.value;
  pick.blur();
};
const button = (text: string, key: string, command: Command) =>
  make('button', { type: 'button', onclick: () => run(command) }, text, make('kbd', {}, key));
const tools = make(
  'div',
  { className: 'tools' },
  pick,
  button('Main drive', 'Enter', 'drive'),
  button('Land for me', 'G', 'land'),
  button('Watch', 'P', 'watch'),
  button('Start again', 'R', 'again'),
  button('Keys', 'H', 'help'),
);
const about = make('p');
const toMade = make('button', { type: 'button', onclick: () => watch(best.id) });
function tellOfMade(): void {
  about.textContent = `One flight without a break. Mars is real and measured, and so are the sizes and distances of the known planets. ${made.name} is made up from what is known of real planets, and there are as many more as you want. The higher you are, the faster you can go.`;
  toMade.textContent = `Watch: ${best.name}`;
}
tellOfMade();
const card = make(
  'section',
  { className: 'card' },
  make('h1', {}, 'From the ground of Mars to any other world'),
  about,
  make(
    'div',
    { className: 'go' },
    make('button', { type: 'button', onclick: () => run('watch') }, 'Watch: Proxima b'),
    make(
      'button',
      { type: 'button', onclick: () => watch(TUNING.giant) },
      'Watch: down into Jupiter',
    ),
    toMade,
    make('button', { type: 'button', onclick: () => hideCard() }, 'Fly it yourself'),
    make('button', { type: 'button', onclick: () => another(true) }, 'Another living world'),
    make('button', { type: 'button', onclick: () => another(false) }, 'Any other star'),
  ),
  make(
    'dl',
    {},
    ...(
      [
        ['W A S D or arrows', 'turn'],
        ['Q E', 'roll'],
        ['Space', 'engine'],
        ['X', 'push back'],
        ['V', 'brake and hover'],
        ['T', 'choose where to go'],
        ['Enter', 'main drive: fly there'],
        ['G', 'land for me'],
        ['Drag', 'look around'],
      ] as const
    ).flatMap(([key, what]) => [make('dt', {}, key), make('dd', {}, what)]),
  ),
  make(
    'p',
    { className: 'small' },
    'To take off by hand, hold Space and pull the nose up with S. To land by hand, come down slowly with the belly to the ground and let go. The field under the ship catches it. A controller works too.',
  ),
);
page.append(instruments, mark, note, proof, tools, card);

function hideCard(): void {
  card.hidden = true;
  (document.activeElement as HTMLElement | null)?.blur();
}
let noteFor = 0;
function say(text: string): void {
  note.textContent = text;
  note.classList.add('is-on');
  noteFor = TUNING.note;
}

const nameOf = (id: string) => voyage.findBody(id).body.name;
function begin(): void {
  state = voyage.createVoyage(TUNING.start, loaded.grounds, 0, undefined, TUNING.toward);
  shown = state;
  keepLast();
  longest = waits = 0;
  isWatching = false;
  watched = 0;
  view.jump();
}
function order(kind: 'drive' | 'land', body: string): void {
  // Low over the ground a hand that asks to land means the ground below, not a landing place far away.
  state.order = { kind, body, isHere: kind === 'land' && state.height < TUNING.here };
  view.punch(kind === 'drive' ? 6 : 0);
}
function choose(by: number): void {
  const i = bodies.findIndex((b) => b.body.id === target);
  target = bodies[(i + by + bodies.length) % bodies.length]!.body.id;
  pick.value = target;
}
/** Starts again on Mars, and the computer flies all the way to the ground of `body`, or into its gas. */
function watch(body: string): void {
  hideCard();
  begin();
  target = body;
  pick.value = target;
  isWatching = true;
}
/** Puts a star that nobody has seen yet in the place of the made one. The ship begins again on Mars. */
async function another(isLiving: boolean): Promise<void> {
  if (isOpening) return;
  let star = '';
  for (let i = 0; i < TUNING.tries; i++) {
    star = `1-${Math.floor(Math.random() * TUNING.stars).toString(36)}`;
    if (!isLiving || voyage.hasLife(star)) break;
  }
  await openStar(star);
}
async function openStar(star: string): Promise<void> {
  isOpening = true;
  loading.firstChild!.textContent = 'Building the worlds of a new star';
  page.append(loading);
  // The picture of that has to be there before the work begins.
  await new Promise((go) => setTimeout(go, 50));
  voyage.SYSTEMS.splice(voyage.SYSTEMS.indexOf(made), 1);
  made = voyage.openSystem(star);
  best = bestOf(made);
  bodies = listBodies();
  target = best.id;
  fillPick();
  tellOfMade();
  if (tiles instanceof HelperTiles) tiles.close();
  loaded = await fetchGrounds();
  useGrounds();
  begin();
  if (isStepped) frame(0);
  else await getReady();
  view.jump();
  loading.remove();
  before = null;
  isOpening = false;
}
function run(command: Command): void {
  if (command === 'help') {
    card.hidden = !card.hidden;
    return;
  }
  hideCard();
  if (command === 'next') choose(1);
  else if (command === 'before') choose(-1);
  else if (command === 'again') begin();
  else if (command === 'watch') watch(TUNING.target);
  else if (state.order) state.order = null;
  else if (command === 'drive') {
    if (state.near.id === target && state.height < 3 * state.near.radius)
      say(`You are at ${nameOf(target)} already. T chooses another place, G lands.`);
    else order('drive', target);
  } else if (state.near.kind !== 'rock' && voyage.floatsAt(state.near) === null)
    say(`${nameOf(state.near.id)} has no ground to land on.`);
  else if (state.height > 12 * state.near.radius) say('Too far from the ground to land.');
  else order('land', state.near.id);
}

function hear(event: voyage.VoyageEvent): void {
  if (event.type === 'landed') {
    const gauge = gaugeWords();
    say(
      gauge
        ? `${state.near.world?.gas?.floats.isHeld ? 'The field of the ship goes no deeper than this' : 'The gas is as heavy as the ship here, and carries it'}: ${gauge}. ${tallied()}`
        : `Landed on ${nameOf(event.body)}. ${tallied()}`,
    );
    isWatching = false;
  } else if (event.type === 'hit') {
    view.jolt(Math.min(1, event.speed / 60));
  } else if (event.type === 'arrived')
    say(`${nameOf(event.body)}. The ship is yours. G takes it down.`);
  else if (event.type === 'system')
    say(`Half way. ${voyage.SYSTEMS[state.system]!.name} is the nearer star now.`);
}
/** In deep gas: pressure and warmth outside. */
function gaugeWords(): string {
  const gauge = voyage.gaugeAt(state.near, state.height + state.ground);
  if (!gauge || gauge.bar < 0.01) return '';
  const { bar, kelvin } = gauge;
  return `${bar < 10 ? bar.toFixed(bar < 1 ? 2 : 1) : Math.round(bar)} bar, ${Math.round(kelvin - 273)} °C`;
}
const tallied = () =>
  `${timeWords(state.seconds)} on your clock, ${timeWords(state.outside)} on the clocks at home.`;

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
  const whole = host.clientHeight * TUNING.drag;
  const turn = (by: number) => Math.max(-1, Math.min(1, by / whole));
  drag[0] = turn(dragFrom[0] - e.clientX);
  drag[1] = turn(dragFrom[1] - e.clientY);
});
for (const kind of ['pointerup', 'pointercancel'] as const)
  host.addEventListener(kind, () => {
    dragFrom = null;
    drag[0] = drag[1] = 0;
  });

function keepLast(): void {
  last.at = [...state.at];
  last.nose = [...state.nose];
  last.up = [...state.up];
  last.system = state.system;
}

/** Between the last two steps, so that the picture moves evenly whatever the screen's own pace is. */
function between(alpha: number): voyage.Voyage {
  if (last.system !== state.system) return state;
  const mix = (a: readonly number[], b: readonly number[]) =>
    b.map((x, i) => a[i]! + (x - a[i]!) * alpha) as voyage.Vec;
  return {
    ...state,
    at: mix(last.at, state.at),
    nose: voyage.unitOf(mix(last.nose, state.nose)),
    up: voyage.unitOf(mix(last.up, state.up)),
  };
}

/** What the computer does by itself while somebody watches. */
function lead(dt: number): void {
  if (!isWatching || state.order) return;
  watched += dt;
  const isThere = state.near.id === target;
  if (watched < (isThere ? TUNING.watch.land : TUNING.watch.start)) return;
  watched = 0;
  order(isThere ? 'land' : 'drive', target);
}

function step(dt: number): void {
  controls.step();
  controls.read(held);
  const { right, up } = view.axes();
  aim(held, { engine: 'rocket', invertPitch: false, cameraRight: right, cameraUp: up }, hands);
  const push = Math.max(Math.abs(held.x), Math.abs(held.y), held.thrust, held.reverse);
  if ((push > TUNING.hands || held.drift) && (state.order || isWatching)) {
    state.order = null;
    isWatching = false;
  }
  lead(dt);
  const input = { ...hands, brake: hands.sling, sling: false, drift: false, boost: false };
  voyage.stepVoyage(state, input, loaded.grounds, hear, dt);
}

let longest = 0;
let waits = 0;
const spot = new Vector3();
function display(dt: number, took: number): void {
  if (state.seconds > 1 && !state.landed) {
    longest = Math.max(longest, took);
    if (took > TUNING.wait) waits++;
  }
  const speed = voyage.lengthOf(state.v);
  const isDeep = voyage.floatsAt(state.near) !== null;
  speedLine.textContent = state.landed ? (isDeep ? 'Floating' : 'Landed') : speedWords(speed);
  // Over deep gas heights count from where the pressure is that of the air at home.
  const over = isDeep ? state.height + state.ground : state.height;
  const where = `${lengthWords(Math.abs(over))} ${isDeep && over < 0 ? 'down in' : 'over'} ${nameOf(state.near.id)}`;
  const gauge = gaugeWords();
  placeLine.textContent = gauge ? `${where} · ${gauge}` : where;
  clockLine.textContent = `Your clock ${timeWords(state.seconds)} · at home ${timeWords(state.outside)}`;
  const way = voyage.lengthOf(voyage.wayTo(state, target)) - voyage.findBody(target).body.radius;
  const doing = state.order?.kind === 'land' ? 'Landing' : state.order ? 'Main drive' : 'Next';
  targetLine.textContent = `${doing}: ${nameOf(target)}, ${lengthWords(way)}`;
  const { drawn, missing, waiting } = view.status;
  proof.textContent = `Longest frame ${Math.round(longest)} ms, ${waits} over ${TUNING.wait} ms · ground: ${drawn} pieces shown, ${missing} missing, ${waiting} being made`;
  const isFront = view.spotOf(target, spot);
  const isOn = isFront && Math.abs(spot.x) < 1 && Math.abs(spot.y) < 1 && way > 3e6;
  mark.hidden = !isOn;
  if (isOn) {
    mark.style.left = `${50 + 50 * spot.x}%`;
    mark.style.top = `${50 - 50 * spot.y}%`;
    mark.lastElementChild!.textContent = nameOf(target);
  }
  noteFor -= dt;
  if (noteFor <= 0) note.classList.remove('is-on');
}

function frame(dt: number, took = dt * 1000): void {
  for (const command of controls.commands()) run(command);
  left += dt;
  while (left >= TUNING.step - 1e-9) {
    left -= TUNING.step;
    keepLast();
    step(TUNING.step);
  }
  controls.settle();
  time += dt;
  shown = between(Math.max(0, Math.min(1, left / TUNING.step)));
  const info = { alpha: 1, dt, time };
  const [from, to] = TUNING.back;
  const isLeaving = isWatching && state.order?.kind === 'drive' && state.near.id === TUNING.start;
  const looksBack = isLeaving && state.height > from! && state.height < to!;
  view.look(...(dragFrom ? drag : looksBack ? ([0, 1] as const) : controls.look()));
  view.update(shown, info, target);
  game.render(info);
  display(dt, took);
}

let before: number | null = null;
const loop = (ms: number) => {
  const dt = before === null ? 0 : (ms - before) / 1000;
  before = ms;
  if (!isOpening) frame(dt > TUNING.longestFrame ? 0 : dt, dt * 1000);
  requestAnimationFrame(loop);
};
// For checks without a graphics card: the page flies and draws only when told to.
Object.assign(window, {
  voyage: {
    get best() {
      return best.id;
    },
    openStar,
    watch,
    frame,
    run,
    hideCard,
    /** Flies on without a picture, and then draws a few so that all the ground is there. */
    skip(seconds: number, pictures = 6) {
      for (let t = 0; t < seconds; t += TUNING.step) step(TUNING.step);
      keepLast();
      view.jump();
      for (let i = 0; i < pictures; i++) frame(i === 0 ? 0 : 0.2 * (i / pictures) + 1e-3);
    },
    /** Puts the ship anywhere. */
    put(body: string, height: number, place?: [number, number], toward?: voyage.Vec) {
      state = voyage.createVoyage(body, loaded.grounds, height, place, toward);
      keepLast();
      view.jump();
    },
    /** Everything that the picture needs, without drawing it. */
    settle(most = 40) {
      const info = { alpha: 1, dt: 1e-3, time };
      for (let i = 0; i < most; i++) {
        time = info.time += 0.1;
        view.update(state, info, target);
        if (view.status.waiting === 0) break;
      }
      frame(1e-3);
      return view.status.waiting;
    },
    get state() {
      return state;
    },
    set target(id: string) {
      target = id;
    },
    view,
    game,
    get proof() {
      return { longest, waits, ...view.status };
    },
  },
});
/** The one wait of the page: until all the ground round the ship is there. */
async function getReady(): Promise<void> {
  loading.firstChild!.textContent = 'Building the ground';
  for (let i = 0; i < TUNING.ready; i++) {
    time += TUNING.step;
    view.update(state, { alpha: 1, dt: TUNING.step, time }, target);
    if (view.status.waiting === 0 && tiles.busy === 0 && i > 2) break;
    await new Promise((go) => setTimeout(go, 1000 / 60));
  }
  view.warm();
}
if (isStepped) frame(0);
else {
  await getReady();
  view.jump();
  requestAnimationFrame(loop);
}
loading.remove();
