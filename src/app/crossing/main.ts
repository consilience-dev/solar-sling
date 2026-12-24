import '@/ui/fonts';
import './crossing.css';
import { crossing } from '@/sim';
import { createCrossingDisplay } from '@/ui/race/crossing';
import type { Commands } from '../controls/bindings';
import { Controls, nothingHeld } from '../controls/input';
import {
  CHARGES,
  type Choices,
  DISTANCES,
  displayNow,
  displayPlan,
  planOf,
  resultLine,
  SLIDERS,
} from './choices';
import { openSketch } from './sketch';
import type { CrossingMoment } from './view';

/** A page to fly one crossing after another between two stars, second for second on the ship's own clock. */

const TUNING = {
  /** A longer frame than this is a page that was out of sight: the clock waits for it, s. */
  longestFrame: 0.25,
  /** The computer's last words stand for a moment before the timeline covers the picture, s. */
  cardAfter: 1.2,
  /** Dragging this share of the picture's height looks as far as the stick held right over. */
  drag: 0.5,
};

type Command = 'go' | 'choices';
const COMMANDS: Commands<Command> = {
  keys: { Enter: 'go', KeyR: 'go', Escape: 'choices' },
  pad: { 0: 'go', 8: 'go', 1: 'choices' },
  shared: {},
};

const QUESTIONS = [
  'How many seconds should a crossing last? Try the slider.',
  'After three crossings: what is a level?',
  'Fly one at charge 1 and one at charge 4. Does the long coast feel like “I should have charged more”, or like waiting?',
  'Do you want something to do in a crossing?',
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
};

const page = document.getElementById('page')!;
const host = document.getElementById('view')!;
const display = createCrossingDisplay(document.getElementById('display')!);
const controls = new Controls<Command>(COMMANDS);
const picture = openSketch(host);
const held = nothingHeld();
const state = crossing.newCrossingState();

let plan = planOf(crossing, choices);
let before: crossing.Crossing | null = null;
let seconds = 0;
let isFlying = false;
let sinceArrival = 0;

/** One choice out of a few, as a row of buttons that a keyboard can walk through. */
function row<T extends string | number>(
  legend: string,
  name: 'lightYears' | 'charge',
  options: readonly T[],
  text: (option: T) => string,
): HTMLElement {
  const buttons = options.map((option) => {
    const input = make('input', { type: 'radio', name, checked: choices[name] === option });
    input.onchange = () => {
      Object.assign(choices, { [name]: option });
      tellAhead();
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

function slider(label: string, name: 'k' | 'mark', unit: string, digits: number): HTMLElement {
  const { min, max, step } = SLIDERS[name];
  const input = make('input', { type: 'range', min: `${min}`, max: `${max}`, step: `${step}` });
  input.value = String(choices[name]);
  const value = make('output', {}, `${choices[name].toFixed(digits)} ${unit}`);
  input.oninput = () => {
    choices[name] = Number(input.value);
    value.textContent = `${choices[name].toFixed(digits)} ${unit}`;
    tellAhead();
  };
  return make('label', { className: 'slider' }, make('span', {}, label), input, value);
}

const ahead = make('p', { className: 'ahead' });
function tellAhead(): void {
  const next = planOf(crossing, choices);
  ahead.replaceChildren(
    make('b', {}, `${next.aboard.toFixed(1)} s`),
    ` for you, ${next.coast.toFixed(1)} s of it coasting`,
  );
}

const count = (value: number) => value.toLocaleString('en-US');
const card = make(
  'section',
  { className: 'card' },
  make('h1', {}, 'Cross to another star'),
  row('Light-years', 'lightYears', DISTANCES, count),
  row('Charge held at the gate', 'charge', CHARGES, (c) => (c === 'full' ? 'Full burn' : `${c}`)),
  make(
    'details',
    {},
    make('summary', {}, 'Sliders'),
    slider('Drive time k: less is a harder push', 'k', 's', 2),
    slider('Charge 1 is this far short of a full burn', 'mark', 'levels', 1),
  ),
  ahead,
  make('button', { type: 'button', className: 'go', onclick: () => go() }, 'Go'),
  make(
    'p',
    { className: 'keys' },
    'Enter or A to go, again at any time with R. Drag or the right stick looks around.',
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
  make('button', { type: 'button', onclick: () => go() }, 'Again (R)'),
  make('button', { type: 'button', onclick: () => choose() }, 'Choices (Esc)'),
);
page.append(card, result, again);

function show(what: 'choices' | 'crossing' | 'result'): void {
  page.dataset.shows = what;
  display.show(what !== 'choices');
  display.card(what === 'result');
}

function choose(): void {
  isFlying = false;
  seconds = 0;
  tellAhead();
  show('choices');
}

function go(): void {
  before = plan;
  plan = planOf(crossing, choices);
  seconds = 0;
  sinceArrival = 0;
  isFlying = true;
  (document.activeElement as HTMLElement | null)?.blur();
  picture.restart();
  display.start(displayPlan(plan, flown > 0 ? before : null));
  flown++;
  show('crossing');
}
let flown = 0;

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

const moment: CrossingMoment = { seconds: 0, total: 0, burn: 0, coast: 0, level: 0, leftLy: 0 };

function frame(dt: number): void {
  controls.settle();
  controls.read(held);
  for (const command of controls.commands()) {
    if (command === 'go') go();
    else choose();
  }
  if (isFlying) seconds += dt;
  crossing.crossingAt(plan, seconds, state);
  moment.seconds = Math.min(seconds, plan.aboard);
  moment.total = plan.aboard;
  moment.burn = plan.burn;
  moment.coast = plan.coast;
  moment.level = state.level;
  moment.leftLy = state.lightYearsLeft;
  picture.update(moment, dragFrom ? drag : controls.look(), dt);
  if (!isFlying) return;
  display.update(displayNow(state));
  if (state.part !== 'arrived') return;
  sinceArrival += dt;
  if (sinceArrival < TUNING.cardAfter) return;
  isFlying = false;
  line.textContent = resultLine(plan, choices.charge);
  copy.textContent = 'Copy';
  show('result');
}

addEventListener('resize', () => picture.resize());
choose();

let last: number | null = null;
const loop = (ms: number) => {
  const dt = last === null ? 0 : (ms - last) / 1000;
  last = ms;
  frame(dt > TUNING.longestFrame ? 0 : dt);
  requestAnimationFrame(loop);
};
// For checks without a graphics card: the page draws only when told to, `window.step(dt)`.
Object.assign(window, { step: frame });
if (location.hash === '#step') frame(0);
else requestAnimationFrame(loop);
