// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { Controls, nothingHeld } from './input';

const key = (type: 'keydown' | 'keyup', code: string, more: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent(type, { code, ...more }));
const made = () => new Controls<'mute'>({ keys: { KeyM: 'mute' }, pad: {}, shared: {} } as never);

it('lets go of a letter whose key-up a Mac kept to itself because Cmd was held', () => {
  const controls = made();
  key('keydown', 'KeyD');
  controls.step();
  expect(controls.read(nothingHeld()).x).toBe(1);
  key('keydown', 'MetaLeft', { key: 'Meta', metaKey: true });
  // Here D is let go, and nothing is heard of it.
  key('keyup', 'MetaLeft', { key: 'Meta' });
  controls.step();
  controls.step();
  expect(controls.read(nothingHeld()).x).toBe(0);
});

it('does not take a command on the keyboard for a change from the controller to the keys', () => {
  const controls = made();
  controls.device = 'pad';
  key('keydown', 'KeyM');
  expect(controls.device).toBe('pad');
  expect(controls.commands()).toEqual(['mute']);
  key('keydown', 'KeyW');
  expect(controls.device).toBe('keys');
});
