import '@/ui/tokens.css';
import '@/ui/fonts';
import './light.css';
import { YARD } from '@/gen/light/yard';
import { defaultQuality } from '@/render/core/quality';
import { openYard, type YardMoment } from '@/render/light';
import { light } from '@/sim';
import { type Commands, DEFAULT_KEYS } from '../controls/bindings';
import { aim, Controls, noHands, nothingHeld } from '../controls/input';
import { showPictureSign } from '../debug/picture-sign';
import { make } from './dom';
import { Signs } from './signs';
import { eventText, gatesTaken, oneDecimal, resultLine } from './words';

/** A page to fly past a ringed planet by hand near light speed. It runs on the ship's own clock, second for second. */

const TUNING = {
  step: 1 / 120,
  /** A longer frame than this is a page that was out of sight: the flight waits for it, s. */
  longestFrame: 0.25,
  /** More steps than these in a frame and the flight slows down, s. */
  mostPerFrame: 0.1,
  /** A line of words stays this long, s. */
  words: 1.6,
  /** The ship flies on for a moment before the result covers the picture, s. */
  after: 0.8,
  /** The scale beside the level goes up to this. */
  scale: 4,
  /** The computer holds this level. */
  computer: 2,
};
const LEVELS = [0, 1, 2, 3];

type Command = 'go' | 'choices';
const COMMANDS: Commands<Command> = {
  keys: { Enter: 'go', KeyR: 'go', Escape: 'choices' },
  pad: { 9: 'go', 8: 'choices' },
  shared: {},
};
const QUESTIONS = [
  'At which level does it stop feeling like your ship?',
  'Can you read the planet and the sky at level 2? At level 3?',
  'When your clock beats the clock outside, does that feel like something you did?',
  'Would you fly this map again for its own sake?',
];

const page = document.getElementById('page')!;
const host = document.getElementById('view')!;
const signs = new Signs(document.getElementById('signs')!, YARD);
const canvas = make('canvas');
host.append(canvas);

const controls = new Controls<Command>(COMMANDS);
// This ship has no boost. What gives it elsewhere pushes back here, and on a controller that is the left trigger.
controls.keys = { ...DEFAULT_KEYS, boost: ['KeyX', 'ShiftLeft', 'ShiftRight'] };
const held = nothingHeld();
const hands = noHands();
const input: light.LightInput = { pitch: 0, yaw: 0, roll: 0, thrust: 0, reverse: 0 };

const choices = { level: 1, isInverted: false, hasZoom: true };
let isComputer = false;
/** The level that the ship on its way arrived at. */
let arrived = choices.level;
let flight = light.createYardFlight(YARD, choices.level);
let state: 'choices' | 'flying' | 'over' = 'choices';
let owed = 0;
let time = 0;
let sinceEnd = 0;
let wordsLeft = 0;

const readout = (label: string, className = '') => {
  const value = make('b');
  return { value, box: make('p', { className }, make('span', {}, label), value) };
};
const yours = readout('Your clock', 'yours');
const outside = readout('Outside');
const gates = readout('Gates');
const level = make('b', { className: 'level' });
const speed = make('span', { className: 'speed' });
const fill = make('i');
const scale = make(
  'div',
  { className: 'scale' },
  fill,
  ...Array.from({ length: TUNING.scale + 1 }, (_, i) => make('span', {}, `${i}`)),
);
const words = make('p', { className: 'words' });
words.setAttribute('role', 'status');
const display = make(
  'div',
  { className: 'display' },
  make('div', { className: 'clocks' }, yours.box, outside.box, gates.box),
  make(
    'div',
    { className: 'ship' },
    scale,
    make('div', {}, make('span', { className: 'label' }, 'Level'), level, speed),
  ),
  words,
);

const tick = (label: string, name: 'isInverted' | 'hasZoom', then?: () => void) => {
  const box = make('input', { type: 'checkbox', checked: choices[name] });
  box.onchange = () => {
    choices[name] = box.checked;
    then?.();
  };
  return make('label', { className: 'tick' }, box, make('span', {}, label));
};
const levels = LEVELS.map((value) => {
  const box = make('input', { type: 'radio', name: 'level', checked: value === choices.level });
  box.onchange = () => {
    choices.level = value;
    reset();
  };
  return make('label', {}, box, make('span', {}, `${value}`));
});
const card = make(
  'section',
  { className: 'card' },
  make('h1', {}, 'Past a ringed giant, near light speed'),
  make(
    'p',
    {},
    'Fly through the seven gates. The engine raises your level. A higher level is a shorter flight on your clock, and a ship that turns less.',
  ),
  make(
    'p',
    { className: 'note' },
    'The planet and its rings are the size of Saturn, and light flies 600 cu/s, as it truly does at 500 km to the cu. The moons are larger than real ones, so that you can see them.',
  ),
  make(
    'fieldset',
    {},
    make('legend', {}, 'Arrive at level'),
    make('div', { className: 'row' }, ...levels),
  ),
  make(
    'dl',
    {},
    ...[
      ['Push', 'Space, or right trigger'],
      ['Push back', 'X or Shift, or left trigger'],
      ['Turn', 'W A S D or arrows, or left stick'],
      ['Roll', 'Q and E, or bumpers'],
      ['Again, choices', 'R, Esc, or Start and Back'],
    ].flatMap(([what, how]) => [make('dt', {}, what!), make('dd', {}, how!)]),
  ),
  tick('W lifts the nose', 'isInverted'),
  tick('Zoom in as the level rises', 'hasZoom', () => view.setZoom(choices.hasZoom)),
  make('button', { type: 'button', className: 'go', onclick: () => go(false) }, 'Fly'),
  make(
    'button',
    { type: 'button', onclick: () => go(true) },
    `Watch the computer fly it at level ${TUNING.computer}`,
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
const result = make(
  'section',
  { className: 'result' },
  line,
  copy,
  make('button', { type: 'button', onclick: () => go(isComputer) }, 'Again (R)'),
  make('button', { type: 'button', onclick: () => choose() }, 'Choices (Esc)'),
);
page.append(display, card, result);

const { game, view } = await openYard(canvas, defaultQuality('high'));
const resize = () =>
  game.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), devicePixelRatio || 1);
resize();
addEventListener('resize', resize);
showPictureSign(game);
view.load(YARD);

function show(next: typeof state): void {
  state = next;
  page.dataset.shows = next;
}

function say(text: string): void {
  words.textContent = text;
  wordsLeft = TUNING.words;
}

function reset(): void {
  arrived = isComputer ? TUNING.computer : choices.level;
  flight = light.createYardFlight(YARD, arrived);
  owed = 0;
  view.jump();
}

function go(byComputer: boolean): void {
  isComputer = byComputer;
  (document.activeElement as HTMLElement | null)?.blur();
  reset();
  say('');
  show('flying');
}

function choose(): void {
  isComputer = false;
  reset();
  say('');
  show('choices');
}

function heard(e: light.YardEvent): void {
  if (e.type === 'touch') view.jump();
  if (e.type === 'done') sinceEnd = 0;
  else say(eventText(e, YARD));
}

function steps(dt: number): void {
  owed += Math.min(dt, TUNING.mostPerFrame);
  let hasStepped = false;
  while (owed >= TUNING.step) {
    owed -= TUNING.step;
    hasStepped = true;
    controls.step();
    controls.read(held);
    if (state !== 'flying' || flight.isDone) continue;
    if (isComputer) light.gatePilot(flight, TUNING.computer, input);
    else {
      const pointing = { engine: 'rocket', invertPitch: choices.isInverted } as const;
      aim(held, { ...pointing, cameraRight: [1, 0, 0], cameraUp: [0, 1, 0] }, hands);
      Object.assign(input, { pitch: hands.pitch, yaw: hands.yaw, roll: hands.roll });
      input.thrust = held.thrust;
      input.reverse = held.boost ? 1 : 0;
    }
    light.stepYard(flight, input, heard);
  }
  if (!hasStepped) {
    controls.settle();
    controls.read(held);
  }
}

/** The ship as it stands, and on from there by the part of a step that is still owed. */
function moment(): YardMoment {
  const { ship, next } = flight;
  const { x, y, z, ux, uy, uz, hands: hull, thrust, reverse } = ship;
  const isMoving = state === 'flying' && !flight.isDone;
  const on = isMoving ? owed * light.LIGHT_TUNING.light : 0;
  return {
    ...{ x: x + ux * on, y: y + uy * on, z: z + uz * on, ux, uy, uz },
    ...{ nose: hull.nose, up: hull.up, next },
    ...{ thrust: isMoving ? thrust : 0, reverse: isMoving ? reverse : 0 },
  };
}

const write = (node: HTMLElement, text: string) => {
  if (node.textContent !== text) node.textContent = text;
};

function tell(): void {
  const { ship } = flight;
  const now = light.levelOf(ship);
  write(level, oneDecimal(now));
  write(speed, `${Math.floor(light.speedOf(ship))} of 600 cu/s`);
  write(yours.value, `${oneDecimal(ship.seconds)} s`);
  write(outside.value, `${oneDecimal(ship.outside)} s`);
  write(gates.value, `${gatesTaken(flight)} of ${YARD.gates.length}`);
  fill.style.transform = `scaleY(${Math.min(1, now / TUNING.scale).toFixed(3)})`;
}

function frame(dt: number, isDrawn = true): void {
  time += dt;
  steps(dt);
  for (const command of controls.commands()) {
    if (command === 'go') go(isComputer);
    else choose();
  }
  if (wordsLeft > 0) {
    wordsLeft -= dt;
    if (wordsLeft <= 0) words.textContent = '';
  }
  if (state === 'flying' && flight.isDone) {
    sinceEnd += dt;
    if (sinceEnd > TUNING.after) {
      line.textContent = resultLine(flight, arrived, isComputer ? 'computer' : 'hand');
      copy.textContent = 'Copy';
      show('over');
    }
  }
  if (!isDrawn) return;
  const [x, y] = controls.look();
  view.look(x, y);
  const info = { alpha: 1, dt, time };
  view.update(moment(), info);
  tell();
  signs.update(view.marks(), light.paceOf(flight.ship), state === 'flying');
  game.render(info);
}

show('choices');
let last: number | null = null;
const loop = (ms: number) => {
  const dt = last === null ? 0 : (ms - last) / 1000;
  last = ms;
  frame(dt > TUNING.longestFrame ? 0 : dt);
  requestAnimationFrame(loop);
};
// For checks without a graphics card: the page moves only when told to, `window.step(dt)`, and
// `window.step(dt, false)` flies on without a picture.
Object.assign(window, { step: frame });
if (location.hash === '#step') frame(0);
else requestAnimationFrame(loop);
