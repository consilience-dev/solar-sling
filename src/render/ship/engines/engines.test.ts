import { PointLight, Quaternion, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { Engines, STYLE_IDS, STYLES } from '.';
import { borrowGrain } from './grain';
import { Wake } from './wake';

const pair = () =>
  new Engines([
    { at: [-0.3, 0, 1], r: 0.1 },
    { at: [0.3, 0, 1], r: 0.1 },
  ]);
const DT = 1 / 60;
const ahead = new Quaternion();

/** Flies straight ahead at 100 cu/s, with the ship turned by `attitudeAt`. */
function fly(wake: Wake, engines: Engines, seconds: number, attitudeAt = (_t: number) => ahead) {
  const at = new Vector3();
  for (let t = 0; t < seconds; t += DT) {
    at.z -= 100 * DT;
    engines.update(t, 1, DT);
    wake.update(at, attitudeAt(t), DT);
  }
  return at;
}

test('the grain is spread evenly, so that a thread is as thin in every place', () => {
  const data = borrowGrain().image.data as Uint8Array;
  const low = data.filter((v) => v < 64).length / data.length;
  expect(low).toBeCloseTo(0.25, 1);
});

test('a boost flares up at once, reaches farther and dies away', () => {
  const engines = pair();
  const light = engines.object.children.find((o) => o instanceof PointLight)!;
  engines.update(1, 1, DT);
  const before = light.intensity;
  engines.boost();
  engines.update(1, 1, DT);
  expect(light.intensity).toBeGreaterThan(2 * before);
  for (let i = 0; i < 300; i++) engines.update(1, 1, DT);
  expect(engines.uniforms.uSurge.value).toBe(0);
  expect(light.intensity).toBeCloseTo(before, 3);
});

test('adrift it still flickers', () => {
  const engines = pair();
  const seen = Array.from({ length: 60 }, (_, i) => {
    engines.update(i * DT, 0, DT);
    return engines.uniforms.uFlare.value;
  });
  expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.2);
  expect(Math.min(...seen)).toBeGreaterThan(0.4);
});

test.each(STYLE_IDS)('%s can be put on in flight, and its trail goes out in time', (id) => {
  const engines = pair();
  const wake = new Wake(engines, 1);
  engines.setStyle(id);
  const at = fly(wake, engines, 1);
  expect(wake.strands.every((s) => s.length > 20)).toBe(true);
  // Adrift and at rest nothing is blown out any more. What is left is where the ship hangs.
  for (let t = 0; t < STYLES[id].wake.life + 1.5; t += DT) {
    engines.update(1 + t, 0, DT);
    wake.update(at, ahead, DT);
  }
  expect(wake.strands.every((s) => s.length <= 1)).toBe(true);
});

test('a ship that rolls braids its two strands', () => {
  const engines = pair();
  const wake = new Wake(engines, 1);
  const axis = new Vector3(0, 0, 1);
  const turn = new Quaternion();
  fly(wake, engines, 1, (t) => turn.setFromAxisAngle(axis, 2 * Math.PI * t));
  const sides = wake.strands[0]!.map(({ p }) => p.x);
  expect(Math.max(...sides)).toBeGreaterThan(0.25);
  expect(Math.min(...sides)).toBeLessThan(-0.25);
});

test('a ship that is put somewhere else draws no line across the sky', () => {
  const engines = pair();
  const wake = new Wake(engines, 1);
  const at = fly(wake, engines, 1);
  at.x += 5000;
  wake.update(at, ahead, DT);
  expect(wake.strands.every((s) => s.length === 1)).toBe(true);
});
