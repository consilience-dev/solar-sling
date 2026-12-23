// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { Hud, type HudState } from './hud';

const STATE: HudState = {
  w: 2.7,
  promise: null,
  stage: null,
  hull: 4,
  maxHull: 4,
  starMarks: [],
  stars: 0,
  showStars: true,
  showHull: true,
  boost: null,
  ship: { x: 0.5, y: 0.5 },
  nextStop: 'Home',
  time: null,
};
const setUp = (w = STATE.w) => {
  const hud = new Hud(document.createElement('div'));
  hud.reset(w);
  const show = (s: Partial<HudState>, dt = 1 / 60) => hud.update({ ...STATE, w, ...s }, dt);
  const next = () => hud.ladder.querySelector('.high')!.textContent;
  return { hud, show, next };
};

it('never says that a mark comes next which the number above has passed', () => {
  // A hit takes the ship from 99.1% to 98.9%: the number runs down to it.
  const { hud, show, next } = setUp();
  show({});
  expect(next()).toBe('Next: 99.9%');
  show({ w: 2.6 });
  expect(hud.number.textContent).toMatch(/^99\.\d\d%$/);
  expect(next()).toBe('Next: 99.9%');
  for (let i = 0; i < 90; i++) show({ w: 2.6 });
  expect(hud.number.textContent).toMatch(/^98/);
  expect(next()).toBe('Next: 99%');
});

it('moves on to the next stretch while a hold promises it', () => {
  const { show, next } = setUp(1.3);
  show({});
  expect(next()).toBe('Next: 90%');
  show({ promise: 1.6, stage: 'gold' });
  expect(next()).toBe('Next: 99%');
});

it('shows the boost charges as pips once there is boost', () => {
  const { hud, show } = setUp();
  show({});
  expect(hud.boostBox.hidden).toBe(true);
  show({ boost: { charges: 1, most: 3 } });
  expect(hud.boostBox.hidden).toBe(false);
  expect(hud.boostBox.querySelectorAll('.pip').length).toBe(3);
  expect(hud.boostBox.querySelectorAll('.pip.on').length).toBe(1);
});
