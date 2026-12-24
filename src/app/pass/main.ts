import '@/ui/tokens.css';
import '@/ui/fonts';
import '../light/light.css';
import './pass.css';
import { defaultQuality } from '@/render/core/quality';
import type { Mark } from '@/render/light';
import { openPass, type PassMoment } from '@/render/light/hole';
import { light } from '@/sim';
import { type Commands, DEFAULT_KEYS } from '../controls/bindings';
import { aim, Controls, noHands, nothingHeld } from '../controls/input';
import { make } from '../light/dom';
import { showPictureSign } from '../proto/picture-sign';
import { endText, shareText } from './words';

/** A page to fly past a black hole near light speed, for the look of it. It runs on the ship's own clock. */

const TUNING = {
  /** Radius of the horizon, cu of 500 km. A hole of 170,000 Suns, so that a pass takes seconds and not minutes. */
  horizon: 1000,
  step: 1 / 120,
  /** A longer frame than this is a page that was out of sight: the flight waits for it, s. */
  longestFrame: 0.25,
  mostPerFrame: 0.1,
  scale: 5,
};
const LEVELS = [1, 2, 3, 5];
const TURNS = [
  ['Wide', 30],
  ['Close', 90],
  ['Right round it', 360],
] as const;

type Command = 'go' | 'choices';
const COMMANDS: Commands<Command> = {
  keys: { Enter: 'go', KeyR: 'go', Escape: 'choices' },
  pad: { 9: 'go', 8: 'choices' },
  shared: {},
};

const page = document.getElementById('page')!;
const host = document.getElementById('view')!;
const signs = document.getElementById('signs')!;
const canvas = make('canvas');
host.append(canvas);
const way = make('div', { className: 'sign way', title: 'Where you are going', hidden: true });
const nose = make('div', { className: 'sign nose', title: 'Your nose', hidden: true });
signs.append(way, nose);

const controls = new Controls<Command>(COMMANDS);
// This ship has no boost. What gives it elsewhere pushes back here, and on a controller that is the left trigger.
controls.keys = { ...DEFAULT_KEYS, boost: ['KeyX', 'ShiftLeft', 'ShiftRight'] };
const held = nothingHeld();
const hands = noHands();
const input: light.LightInput = { pitch: 0, yaw: 0, roll: 0, thrust: 0, reverse: 0 };

const choices = { level: 2, turn: 90, isInverted: false, hasGas: true, hasZoom: true };
let pass = light.createHolePass(TUNING.horizon, choices.level, choices.turn);
let state: 'choices' | 'flying' | 'over' = 'choices';
let owed = 0;
let time = 0;

const readout = (label: string, className = '') => {
  const value = make('b');
  return { value, box: make('p', { className }, make('span', {}, label), value) };
};
const yours = readout('Your clock', 'yours');
const outside = readout('Outside');
const near = readout('To the hole');
const turned = readout('Turned you');
const share = make('b', { className: 'level' });
const speed = make('span', { className: 'speed' });
const fill = make('i');
const display = make(
  'div',
  { className: 'display' },
  make('div', { className: 'clocks' }, yours.box, outside.box, near.box, turned.box),
  make(
    'div',
    { className: 'ship' },
    make(
      'div',
      { className: 'scale' },
      fill,
      ...Array.from({ length: TUNING.scale + 1 }, (_, i) => make('span', {}, `${i}`)),
    ),
    make('div', {}, make('span', { className: 'label' }, 'Of light speed'), share, speed),
  ),
);

const tick = (label: string, name: 'isInverted' | 'hasGas' | 'hasZoom', then?: () => void) => {
  const box = make('input', { type: 'checkbox', checked: choices[name] });
  box.onchange = () => {
    choices[name] = box.checked;
    then?.();
  };
  return make('label', { className: 'tick' }, box, make('span', {}, label));
};
const pick = (
  title: string,
  name: 'level' | 'turn',
  options: readonly (readonly [label: string, value: number])[],
) =>
  make(
    'fieldset',
    {},
    make('legend', {}, title),
    make(
      'div',
      { className: 'row' },
      ...options.map(([label, value]) => {
        const box = make('input', { type: 'radio', name, checked: value === choices[name] });
        box.onchange = () => {
          choices[name] = value;
          reset();
        };
        return make('label', {}, box, make('span', {}, label));
      }),
    ),
  );
const card = make(
  'section',
  { className: 'card' },
  make('h1', {}, 'Right by a black hole, near light speed'),
  make(
    'p',
    {},
    'Take your hands off and the hole alone turns you. Or steer and push. The faster you go, the less your engine can turn you.',
  ),
  pick(
    'How fast, as a share of light speed',
    'level',
    LEVELS.map((level) => [shareText(level), level] as const),
  ),
  pick('How close', 'turn', TURNS),
  make('button', { type: 'button', className: 'go', onclick: () => go() }, 'Go'),
  tick('Glowing gas round the hole', 'hasGas', () => view.setGas(choices.hasGas)),
  tick('Zoom in with speed', 'hasZoom', () => view.setZoom(choices.hasZoom)),
  tick('W lifts the nose', 'isInverted'),
  make(
    'dl',
    {},
    ...[
      ['Push, push back', 'Space and X, or the triggers'],
      ['Turn, roll', 'W A S D, Q and E, or left stick and bumpers'],
      ['Again, choices', 'R and Esc, or Start and Back'],
    ].flatMap(([what, how]) => [make('dt', {}, what!), make('dd', {}, how!)]),
  ),
  make('h2', {}, 'What is true here'),
  make(
    'p',
    { className: 'note' },
    'The way of your ship, the way of the light, both clocks and the shape of what you see follow Einstein, for a hole that does not spin. The hole looks small until you are beside it, because speed crowds all you see toward your nose. Brightness is evened out, and so are the colours of the gas in part. Real gas round most holes is thinner and dimmer. Your ship is drawn far too large, and its engine is far too strong. This hole weighs 170,000 Suns, so a pass takes seconds.',
  ),
);
const line = make('p', { className: 'line' });
const result = make(
  'section',
  { className: 'result' },
  line,
  make('button', { type: 'button', onclick: () => go() }, 'Again (R)'),
  make('button', { type: 'button', onclick: () => choose() }, 'Choices (Esc)'),
);
page.append(display, card, result);

const { game, view } = await openPass(canvas, defaultQuality('high'));
const resize = () =>
  game.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), devicePixelRatio || 1);
resize();
addEventListener('resize', resize);
showPictureSign(game);
view.load(TUNING.horizon);

function show(next: typeof state): void {
  state = next;
  page.dataset.shows = next;
}

function reset(): void {
  pass = light.createHolePass(TUNING.horizon, choices.level, choices.turn);
  owed = 0;
  view.jump();
}

function go(): void {
  (document.activeElement as HTMLElement | null)?.blur();
  reset();
  show('flying');
}

function choose(): void {
  reset();
  show('choices');
}

function steps(dt: number): void {
  owed += Math.min(dt, TUNING.mostPerFrame);
  let hasStepped = false;
  while (owed >= TUNING.step) {
    owed -= TUNING.step;
    hasStepped = true;
    controls.step();
    controls.read(held);
    if (state !== 'flying' || pass.end) continue;
    const pointing = { engine: 'rocket', invertPitch: choices.isInverted } as const;
    aim(held, { ...pointing, cameraRight: [1, 0, 0], cameraUp: [0, 1, 0] }, hands);
    Object.assign(input, { pitch: hands.pitch, yaw: hands.yaw, roll: hands.roll });
    input.thrust = held.thrust;
    input.reverse = held.boost ? 1 : 0;
    light.stepHolePass(pass, input);
  }
  if (!hasStepped) {
    controls.settle();
    controls.read(held);
  }
}

const beside: light.LocalSpeed = { ux: 0, uy: 0, uz: 0 };

/** The ship as it stands, and on from there by the part of a step that is still owed. */
function moment(): PassMoment {
  const { ship, horizon } = pass;
  const isMoving = state === 'flying' && !pass.end;
  const on = isMoving ? owed * light.LIGHT_TUNING.light : 0;
  light.localSpeed(ship, horizon, beside);
  return {
    ...{ x: ship.x + ship.ux * on, y: ship.y + ship.uy * on, z: ship.z + ship.uz * on },
    ...beside,
    ...{ nose: ship.hands.nose, up: ship.hands.up, outside: ship.outside },
    ...{ thrust: isMoving ? ship.thrust : 0, reverse: isMoving ? ship.reverse : 0 },
  };
}

const write = (node: HTMLElement, text: string) => {
  if (node.textContent !== text) node.textContent = text;
};

function tell(): void {
  const { ship, horizon } = pass;
  const level = light.levelBeside(ship, horizon);
  write(share, shareText(level));
  write(speed, `Level ${level.toFixed(1)}`);
  write(yours.value, `${ship.seconds.toFixed(1)} s`);
  write(outside.value, `${ship.outside.toFixed(1)} s`);
  write(near.value, `${(Math.hypot(ship.x, ship.y, ship.z) / horizon).toFixed(1)} radii`);
  write(turned.value, `${Math.abs(Math.round(pass.turned))}°`);
  fill.style.transform = `scaleY(${Math.min(1, level / TUNING.scale).toFixed(3)})`;
}

function put(sign: HTMLElement, { x, y, isAhead }: Mark): void {
  sign.hidden = state !== 'flying' || !isAhead;
  const { clientWidth, clientHeight } = signs;
  sign.style.transform = `translate(${(x * clientWidth).toFixed(1)}px, ${(y * clientHeight).toFixed(1)}px)`;
}

function frame(dt: number, isDrawn = true): void {
  time += dt;
  steps(dt);
  for (const command of controls.commands()) {
    if (command === 'go') go();
    else choose();
  }
  if (state === 'flying' && pass.end) {
    line.textContent = endText(pass);
    show('over');
  }
  if (!isDrawn) return;
  const [x, y] = controls.look();
  view.look(x, y);
  const info = { alpha: 1, dt, time };
  view.update(moment(), info);
  tell();
  const marks = view.marks();
  put(way, marks.way);
  put(nose, marks.nose);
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
