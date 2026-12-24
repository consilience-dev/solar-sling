import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { momentum } from '@/sim';
import type { HoopStyle, Marks } from '../cruise/marks';
import { AheadRims } from './ahead';
import { ChargeDial, dialShown, dialWords } from './charge-dial';
import { FlightHud } from './hud';
import type { Labels } from './labels';
import { createFlightPose, interpolateFlight } from './pose';

const star = { x: 0, y: 0, z: 0, radius: 240, light: { at: 300, rate: 1 } };
const system = { gates: [star] } as unknown as Pick<momentum.FlightLeg, 'gates'>;

type Outcome = momentum.FlightState['outcome'];

/** The rings and the words of one frame. */
function drawn(
  dial: ChargeDial,
  charge: number,
  light = 0.5,
  dt = 1 / 60,
  leg = system,
  outcome: Outcome = null,
) {
  const hoops: { radius: number; fill: number }[] = [];
  const words: string[] = [];
  const marks = {
    hoop: (...a: [...number[], HoopStyle]) =>
      hoops.push({ radius: a[3] as number, fill: (a.at(-1) as HoopStyle).fill ?? 1 }),
  } as unknown as Marks;
  const labels = { add: (text: string) => words.push(text) } as unknown as Labels;
  dial.draw(
    leg,
    { charge, light, outcome },
    new Vector3(),
    new PerspectiveCamera(),
    dt,
    marks,
    labels,
  );
  return { hoops, words };
}

it('fills round the ship with the charge while there is light, and from half a charge on also in the dark', () => {
  expect(dialShown({ charge: 0.2, light: 0.01 })).toBe(0);
  expect(dialShown({ charge: 0.2, light: 0.3 })).toBe(1);
  expect(dialShown({ charge: 0.84, light: 0 })).toBe(1);
  expect(dialShown({ charge: 1, light: 0.3 })).toBe(0);
  const { hoops, words } = drawn(new ChargeDial(), 0.84);
  expect(hoops.map(({ fill }) => fill)).toEqual([1, 0.84]);
  expect(words).toEqual(['84%']);
  expect(dialWords({ charge: 0.999, light: 0.3 }, 9, null)?.text).toBe('99%');
});

it('makes an event of the gate that opens, once, and then says what more light is worth', () => {
  const dial = new ChargeDial();
  drawn(dial, 0.99);
  dial.saves = 0.9;
  expect(drawn(dial, 1.01).words).toEqual(['GATE OPEN']);
  const later = drawn(dial, 1.1, 0.5, 0.3);
  expect(later.hoops.length).toBeGreaterThan(1);
  expect(later.hoops[0]!.radius).toBeGreaterThan(10);
  // A second that gains less than itself is no reason to stay.
  expect(drawn(dial, 1.5, 0.5, 2)).toEqual({ hoops: [], words: [] });
  dial.saves = 1.3;
  expect(drawn(dial, 1.5).words).toEqual(['+1 S HERE: −1.3 S']);
  dial.saves = 1;
  expect(drawn(dial, 2).words).toEqual([]);
});

it('says at once to stay where a second gains more than a second, and to go when it no longer does', () => {
  const dial = new ChargeDial();
  dial.saves = null;
  drawn(dial, 0.99);
  dial.saves = 1.1;
  const { hoops, words } = drawn(dial, 1.01);
  expect(words).toEqual(['+1 S HERE: −1.1 S']);
  // The rings still say that the gate has opened.
  expect(hoops.length).toBeGreaterThan(0);
  dial.saves = 1;
  expect(drawn(dial, 1.1).words).toEqual(['GATE OPEN']);
});

it('is no event on a page that is opened, or a flight that is watched, with the gate open already', () => {
  expect(drawn(new ChargeDial(), 1.4).words).toEqual([]);
  const rings = { gates: [] } as unknown as typeof system;
  expect(drawn(new ChargeDial(), 0.8, 0.5, 0.1, rings)).toEqual({ hoops: [], words: [] });
});

it('is gone once the flight has ended, when the result has the word', () => {
  const dial = new ChargeDial();
  dial.saves = 1.2;
  expect(drawn(dial, 1.2).words).toHaveLength(1);
  for (const charge of [1.2, 0.84])
    expect(drawn(dial, charge, 0.5, 1 / 60, system, 'arrived')).toEqual({ hoops: [], words: [] });
});

it('leaves out the light speed that a hit takes in a system, where the next crossing is no longer for it', () => {
  const said = (leg: typeof system): string[] => {
    const words: string[] = [];
    const quiet = new Proxy({}, { get: () => () => {} }) as Marks;
    const add = (text: string) => words.push(text);
    const labels = new Proxy({ add }, { get: (o, k) => (k === 'add' ? o.add : () => {}) });
    const course = { ...momentum.makeLeg(3), ...leg };
    const s = momentum.createFlight(course, 0.8);
    const hud = new FlightHud(quiet, quiet, labels as unknown as Labels);
    hud.handle([], s, 1 / 60, course);
    s.w = 0.7;
    hud.handle([{ type: 'hit', x: 0, y: 0, z: 0 } as momentum.FlightEvent], s, 1 / 60, course);
    const pose = interpolateFlight(s, s, 1, createFlightPose());
    hud.draw(course, s, pose, new PerspectiveCamera(), 0, 0, new AheadRims());
    return words.filter((word) => word.startsWith('−'));
  };
  expect(said({ gates: [] })).toEqual(['−6%']);
  expect(said(system)).toEqual([]);
});
