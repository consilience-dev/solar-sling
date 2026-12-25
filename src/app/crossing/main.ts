import '@/ui/fonts';
import './crossing.css';
import { crossing } from '@/sim';
import { createCrossingDisplay } from '@/ui/race/crossing';
import { type Commands, DEFAULT_KEYS } from '../controls/bindings';
import { Controls, nothingHeld } from '../controls/input';
import { Sound } from '../proto/sound';
import { Approaching, type OtherMark } from './approaching';
import {
  CHARGES,
  type Choices,
  DISTANCES,
  displayNow,
  displayPlan,
  LOOKS,
  type Look,
  markFor,
  PUSHES,
  planOf,
  racersOf,
  resultLine,
  SHIPS,
  type Ship,
  SLIDERS,
} from './choices';
import { heardOf } from './heard';
import { Joins } from './joins';
import { fillMoment, newMoment } from './moment';
import { fetchNextStar } from './next-star';
import { openPicture } from './view';

/** A page to fly one crossing after another between two stars, second for second on the ship's own clock. */

const TUNING = {
  /** A longer frame than this is a page that was out of sight: the clock waits for it, s. */
  longestFrame: 0.25,
  /** The ship waits so long before the drive lights: one frame, so that the picture sees it light, s. */
  wait: -0.001,
  /** Dragging this share of the picture's height looks as far as the stick held right over. */
  drag: 0.5,
};

type Command = 'go' | 'choices' | 'mute' | 'look';
const COMMANDS: Commands<Command> = {
  keys: { Enter: 'go', KeyR: 'go', Escape: 'choices', KeyM: 'mute', KeyV: 'look' },
  pad: { 0: 'go', 8: 'go', 1: 'choices', 3: 'look' },
  shared: {},
};

const QUESTIONS = [
  'Which view of light speed is best? Should the bubble stay, or close to one bright point? Turn the sound on for this one.',
  'Fly it with the harder push and with the softer one. Which feels right?',
  'Is the coast better in two seconds, or as long as it is aboard?',
  'After three crossings: what is a level?',
  'Fly one at charge 1 and one at charge 4. Do the two boards say why more charge was worth it?',
  'Is it good to pick where you arrive while you brake?',
];

const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const choices: Choices = {
  lightYears: DISTANCES[0],
  charge: CHARGES[0],
  k: crossing.CROSSING_TUNING.k,
  mark: crossing.CROSSING_TUNING.mark,
  isCruise: true,
  look: 'bubble',
  ship: 'saucer',
};

const page = document.getElementById('page')!;
const host = document.getElementById('view')!;
const display = createCrossingDisplay(document.getElementById('display')!);
const controls = new Controls<Command>(COMMANDS);
const [picture, { chart, shell }] = await Promise.all([openPicture(host), fetchNextStar()]);
const approaching = new Approaching(document.getElementById('display')!, controls);
const sound = new Sound();
const held = nothingHeld();
const state = crossing.newCrossingState();

let plan = planOf(crossing, choices);
let showing = crossing.showingOf(plan);
let approach = crossing.newApproach(shell);
/** Where the last crossing arrived. */
let lastMark: OtherMark | null = null;
/** The last one flown that was another crossing than this, to compare with. */
let before: crossing.Crossing | null = null;
let seconds = TUNING.wait;
let isFlying = false;
let racers = racersOf(crossing, plan);
/** The distance that the picture was built for, and the building of it. */
let built = { lightYears: 0, ship: '' as Ship | '', isDone: Promise.resolve() };
let isReady = false;
let hasFlown = false;

/** Ticks every button that says what is chosen, after a slider moved. */
const reticks: (() => void)[] = [];
/** One choice out of a few, as a row of buttons that a keyboard can walk through. */
function row<T extends string | number | boolean>(
  legend: string,
  name: keyof Choices,
  options: readonly T[],
  text: (option: T) => string,
  pick = (option: T): void => {
    Object.assign(choices, { [name]: option });
  },
): HTMLElement {
  const buttons = options.map((option) => {
    const input = make('input', { type: 'radio', name });
    const retick = () => {
      input.checked = choices[name] === option;
    };
    retick();
    reticks.push(retick);
    input.onchange = () => {
      pick(option);
      tellAhead();
      void build();
    };
    return make('label', {}, input, make('span', {}, text(option)));
  });
  return make(
    'fieldset',
    {},
    make('legend', {}, legend),
    make('div', { className: 'row' }, ...buttons),
  );
}

type SliderName = keyof typeof SLIDERS;
/** Puts a slider where its choice is, after another one moved it. */
const redraw = {} as Record<SliderName, () => void>;
const tie = make('input', { type: 'checkbox', checked: true });
function follow(): void {
  if (!tie.checked) return;
  choices.mark = markFor(choices.k, crossing.CROSSING_TUNING);
  redraw.mark();
}
tie.onchange = () => {
  follow();
  tellAhead();
};

function slider(label: string, name: SliderName, unit: string, digits: number): HTMLElement {
  const { min, max, step } = SLIDERS[name];
  const input = make('input', { type: 'range', min: `${min}`, max: `${max}`, step: `${step}` });
  const value = make('output');
  redraw[name] = () => {
    input.value = String(choices[name]);
    value.textContent = `${choices[name].toFixed(digits)} ${unit}`;
  };
  redraw[name]();
  input.oninput = () => {
    choices[name] = Number(input.value);
    // Moved by hand, the mark no longer goes by the push.
    if (name === 'mark') tie.checked = false;
    else follow();
    redraw[name]();
    for (const retick of reticks) retick();
    tellAhead();
  };
  return make('label', { className: 'slider' }, make('span', {}, label), input, value);
}

const showingFor = (c: crossing.Crossing) =>
  crossing.showingOf(c, choices.isCruise ? undefined : Number.POSITIVE_INFINITY);
const ahead = make('p', { className: 'ahead' });
function tellAhead(): void {
  const next = planOf(crossing, choices);
  ahead.replaceChildren(
    make('b', {}, `${next.aboard.toFixed(1)} s`),
    ` on the ship's clock, ${next.coast.toFixed(1)} s of it coasting. You watch for `,
    make('b', {}, `${showingFor(next).total.toFixed(1)} s`),
  );
}

function setLook(look: Look): void {
  choices.look = look;
  picture.setLook(look);
  for (const retick of reticks) retick();
}
const switchLook = make('button', { type: 'button' }, 'View (V)');
const otherLook = () => {
  switchLook.blur();
  const at = LOOKS.findIndex(({ look }) => look === choices.look);
  setLook(LOOKS[(at + 1) % LOOKS.length]!.look);
};
switchLook.onclick = otherLook;

const count = (value: number) => value.toLocaleString('en-US');
const card = make(
  'section',
  { className: 'card' },
  make('h1', {}, 'Cross to another star'),
  row(
    'Near light speed',
    'look',
    LOOKS.map(({ look }) => look),
    (look) => LOOKS.find((one) => one.look === look)!.name,
    setLook,
  ),
  make(
    'p',
    { className: 'keys views' },
    'Bubble: the new look, which grows through the whole burn and stays until you brake. Bubble to a point: the same, but the ring goes on closing. Colorful sky: the visor zooms in on the dot. The glow and its colors are real. The clumps in it are painted, and so are most of the stars streaming past. True dot: what your eyes would see. V or Y goes on to the next one at any moment.',
  ),
  row(
    'Ship',
    'ship',
    SHIPS.map(({ ship }) => ship),
    (ship) => SHIPS.find((one) => one.ship === ship)!.name,
  ),
  row('Light-years', 'lightYears', DISTANCES, count),
  row('Charge held at the gate', 'charge', CHARGES, (c) => (c === 'full' ? 'Full burn' : `${c}`)),
  row(
    'Push of the main drive',
    'k',
    PUSHES.map(({ k }) => k),
    (k) => `${PUSHES.find((push) => push.k === k)!.name}: k ${k.toFixed(2)} s`,
    (k) => {
      choices.k = k;
      redraw.k();
      tie.checked = true;
      follow();
    },
  ),
  row('The coast on the screen', 'isCruise', [true, false], (isCruise) =>
    isCruise ? 'In 2 seconds' : 'As long as aboard',
  ),
  make(
    'details',
    {},
    make('summary', {}, 'Sliders'),
    slider('Drive time k: less is a harder push', 'k', 's', 2),
    slider('Charge 1 is this far short of a full burn', 'mark', 'levels', 1),
    make('label', { className: 'tie' }, tie, 'Move it with k, so that the coast stays as long'),
  ),
  ahead,
  make('button', { type: 'button', className: 'go', onclick: () => void go() }, 'Go'),
  make(
    'p',
    { className: 'keys' },
    'Enter or A to go, again at any time with R. In the brake one push of W, A, S, D or the left stick picks the side of the star where you arrive, and B or the D-pad down gives it back to the computer. The crossing ends there for now: what the side does is flown when the run has a second system. Drag or the right stick looks around. M turns the sound off. The ships on the two boards are examples.',
  ),
  make('h2', {}, 'To tell us'),
  make('ol', {}, ...QUESTIONS.map((q) => make('li', {}, q))),
);

const line = make('p', { className: 'line' });
const copy = make('button', { type: 'button' }, 'Copy');
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(line.textContent ?? '');
    copy.textContent = 'Copied';
  } catch {
    // Refused inside a frame: the line is selected, for the player's own copy.
    getSelection()?.selectAllChildren(line);
    copy.textContent = 'Selected';
  }
};
const result = make('div', { className: 'result' }, line, copy);
const again = make(
  'div',
  { className: 'again' },
  switchLook,
  make('button', { type: 'button', onclick: () => void go() }, 'Again (R)'),
  make('button', { type: 'button', onclick: () => choose() }, 'Choices (Esc)'),
);
page.append(card, result, again);

function show(what: 'choices' | 'crossing' | 'result'): void {
  page.dataset.shows = what;
  display.show(what !== 'choices');
  display.card(what === 'result');
}

/** The sky takes a moment to build, so it is begun when the distance is picked. */
function build(): Promise<void> {
  const { lightYears, ship } = choices;
  if (built.lightYears === lightYears && built.ship === ship) return built.isDone;
  const isAsked = () => choices.lightYears === lightYears && choices.ship === ship;
  isReady = false;
  const isDone = built.isDone
    // One that failed does not take the next one with it.
    .catch(() => {})
    .then(async () => {
      if (!isAsked()) return;
      await picture.setShip(ship === 'today' ? null : ship);
      await picture.load(lightYears);
    })
    .then(() => {
      if (isAsked()) isReady = true;
    });
  built = { lightYears, ship, isDone };
  isDone.catch((error: unknown) => {
    console.error('The crossing could not be drawn.', error);
    // The same distance may be tried again.
    if (built.isDone === isDone) built.lightYears = 0;
  });
  return isDone;
}

function choose(): void {
  isFlying = false;
  sound.crossing(null);
  seconds = TUNING.wait;
  approaching.hide();
  picture.restart();
  tellAhead();
  show('choices');
}

async function go(): Promise<void> {
  sound.start(1);
  await build();
  const next = planOf(crossing, choices);
  if (hasFlown && next.topLevel !== plan.topLevel) before = plan;
  plan = next;
  showing = showingFor(plan);
  approach = crossing.newApproach(shell);
  approaching.start(chart, lastMark ? [lastMark] : []);
  seconds = TUNING.wait;
  joins.start();
  sound.crossing(null);
  isFlying = true;
  (document.activeElement as HTMLElement | null)?.blur();
  picture.restart();
  racers = racersOf(crossing, plan);
  display.start(displayPlan(crossing, plan, { before, racers, showing }));
  hasFlown = true;
  show('crossing');
}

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
  drag[1] = turn(e.clientY - dragFrom[1]) * -1;
});
for (const kind of ['pointerup', 'pointercancel'] as const)
  host.addEventListener(kind, () => {
    dragFrom = null;
    drag[0] = drag[1] = 0;
  });

const moment = newMoment();
const joins = new Joins();

/** `took` is the true time since the last frame, however long, for the line of the result. */
function frame(dt: number, took = dt): void {
  controls.settle();
  controls.read(held);
  for (const command of controls.commands()) {
    if (command === 'mute') sound.toggle();
    else if (command === 'look') otherLook();
    else if (command === 'go') void go();
    else choose();
  }
  if (!isReady) return;
  if (isFlying || seconds > 0) seconds += dt;
  const aboard = crossing.aboardAfter(plan, showing, seconds);
  crossing.crossingAt(plan, aboard, state);
  if (isFlying) crossing.pickSide(approach, state, held);
  approaching.update(approach, state, DEFAULT_KEYS, picture);
  fillMoment(moment, showing, state, seconds);
  picture.update(moment, dragFrom ? drag : controls.look(), dt);
  if (!isFlying) return;
  if (seconds > 0) sound.crossing(heardOf(plan, state));
  joins.see(showing, seconds, took);
  const [you] = racers;
  display.update(displayNow(state, you!.gate + Math.max(0, Math.min(aboard, plan.aboard))), dt);
  if (state.part !== 'arrived') return;
  // The computer's last words are read before the timeline comes.
  if (display.isTalking()) return;
  isFlying = false;
  lastMark = { name: 'Last time', mark: crossing.lockedMark(approach), markAt: approach.setAt };
  line.textContent = `${resultLine(plan, choices.charge)} · ${joins}`;
  copy.textContent = 'Copy';
  show('result');
}

addEventListener('resize', () => picture.resize());
choose();
await build();

let last: number | null = null;
const loop = (ms: number) => {
  const dt = last === null ? 0 : (ms - last) / 1000;
  last = ms;
  frame(dt > TUNING.longestFrame ? 0 : dt, dt);
  requestAnimationFrame(loop);
};
// For checks without a graphics card: the page draws only when told to, `window.step(dt)`.
Object.assign(window, { step: frame });
if (location.hash === '#step') frame(0);
else requestAnimationFrame(loop);
