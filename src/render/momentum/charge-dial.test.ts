import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { map, momentum } from '@/sim';
import type { HoopStyle, Marks } from '../cruise/marks';
import { AheadRims } from './ahead';
import {
  ChargeDial,
  dialShown,
  dialWords,
  flowOf,
  flowWords,
  givenBy,
  slowed,
} from './charge-dial';
import { FlightHud } from './hud';
import type { Labels } from './labels';
import { createFlightPose, interpolateFlight } from './pose';

const star = { x: 0, y: 0, z: 0, radius: 240, light: { at: 300, rate: 1 } };
type System = Pick<momentum.FlightLeg, 'gates' | 'destination'>;
const system = { gates: [star], destination: {} } as unknown as System;
/** Its gate asks for 2.8 times as much. */
const dear = { gates: [star], destination: { asks: 2.8 } } as unknown as System;

type Outcome = momentum.FlightState['outcome'];

/** The rings and the words of one frame. */
function drawn(
  dial: ChargeDial,
  charge: number,
  light = 0.5,
  dt = 1 / 60,
  leg = system,
  outcome: Outcome = null,
  hold: momentum.FlightState['hold'] = null,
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
    { charge, light, outcome, hold, ...{ x: 0, y: 0, z: 0 } },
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
  expect(dialWords({ charge: 0.999, light: 0.3 }, 9)?.text).toBe('99%');
});

it('makes an event of the gate that opens, once', () => {
  const dial = new ChargeDial();
  drawn(dial, 0.99);
  expect(drawn(dial, 1.01).words).toEqual(['GATE OPEN']);
  const later = drawn(dial, 1.1, 0.5, 0.3);
  expect(later.hoops.length).toBeGreaterThan(1);
  expect(later.hoops[0]!.radius).toBeGreaterThan(10);
  // The arrival on the display says the rest.
  expect(drawn(dial, 1.5, 0.5, 2)).toEqual({ hoops: [], words: [] });
});

it('is no event on a page that is opened, or a flight that is watched, with the gate open already', () => {
  expect(drawn(new ChargeDial(), 1.4).words).toEqual([]);
  const rings = { gates: [] } as unknown as typeof system;
  expect(drawn(new ChargeDial(), 0.8, 0.5, 0.1, rings)).toEqual({ hoops: [], words: [] });
});

it('is gone once the flight has ended, when the result has the word', () => {
  const dial = new ChargeDial();
  drawn(dial, 0.99);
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
  expect(said({ gates: [], destination: {} } as unknown as System)).toEqual(['−6%']);
  expect(said(system)).toEqual([]);
});

/** A star that takes so much a second, and so much speed. */
const taking = (cost: number, slows?: number) =>
  ({ cost, slows }) as NonNullable<momentum.FlightState['hold']>;

it('shows in one colour at a time what a hold pays or costs, and nothing without a hold', () => {
  expect(flowOf({ charge: 0.5, light: 0.3, hold: null })).toBeNull();
  expect(flowWords({ light: 0.3, hold: null })).toBeNull();
  const flow = (charge: number, light: number, cost: number) =>
    flowOf({ charge, light, hold: taking(cost) })!;
  // It pays: that runs on ahead of the charge.
  const pays = flow(0.4, 0.3, 0.1);
  expect(pays.pays).toBe(true);
  expect(pays.piece.from).toBe(0.4);
  expect(pays.piece.fill).toBeGreaterThan(0.05);
  // It costs: a bite out of the end of the charge.
  const costs = flow(0.4, 0.1, 0.3);
  expect(costs.pays).toBe(false);
  expect(costs.piece.from + costs.piece.fill).toBeCloseTo(0.4, 9);
  expect(costs.piece.fill).toBeCloseTo(pays.piece.fill, 9);
  expect(flow(0.4, 0.3, 0.3).piece.fill).toBeCloseTo(0, 9);
  // The ring ends at a full charge and begins at none.
  expect(flow(0.9, 0.5, 0.2).piece.fill).toBeCloseTo(0.1, 9);
  expect(flow(0.05, 0, 0.4).piece).toEqual({ from: 0, fill: 0.05 });
});

it('writes it beside the charge, and goes on for a second one', () => {
  const at = (charge: number, light: number, cost: number, slows?: number) =>
    drawn(new ChargeDial(), charge, light, 1 / 60, system, null, taking(cost, slows));
  expect(at(0.4, 0.31, 0.14).words).toEqual(['40%', '+30', '-15']);
  // A price too small to round to anything is no news.
  expect(at(0.4, 0.31, 0.01).words).toEqual(['40%', '+30']);
  expect(at(1.4, 0.31, 0.14).words).toEqual(['+30', '-15']);
  expect(at(1.4, 0.31, 0.14).hoops[1]!.fill).toBeCloseTo(0.4, 9);
  expect(flowWords({ light: 0.2, hold: taking(0.4) })!.net).toBe('-20 A SECOND');
});

it('bites into the charge while the ship truly loses speed in a hold, and is silent while the engine makes up for it', () => {
  const at = (losing: number) => {
    const dial = new ChargeDial();
    dial.losing = losing;
    return drawn(dial, 0.4, 0.5, 1 / 60, system, null, taking(0, 49));
  };
  expect(at(0).words).toEqual(['40%', '+50']);
  // Getting faster, or a little slower, is no news either.
  expect(at(-60)).toEqual(at(0));
  expect(at(6)).toEqual(at(0));
  expect(at(49).words).toEqual(['40%', '+50', '-50 SPEED']);
  expect(at(49).hoops.length).toBe(at(0).hoops.length + 1);
  const bite = slowed({ charge: 0.4, hold: taking(0, 49) }, 48);
  expect(bite.fill).toBeCloseTo(0.1, 9);
  expect(bite.from + bite.fill).toBeCloseTo(0.4, 9);
  // It cannot take more than there is, and a hold that costs charge has no such bite.
  expect(slowed({ charge: 0.02, hold: taking(0, 49) }, 48)).toEqual({ from: 0, fill: 0.02 });
  expect(slowed({ charge: 0.4, hold: taking(0.1) }, 48).fill).toBe(0);
});

it('says beside a fed star whether its rings shine on the ship, or behind its limb only the star', () => {
  const w = map.fedStar({
    ...{ x: 0, y: 0, z: 0, normal: [0, 1, 0], radius: 240, mass: 8.5e6, tesla: 10, spin: 30 },
    ...{ rim: 490, outer: 3600, slim: 40, middle: 2e-3, haze: 1e-10 },
  });
  const beside = (over: number) => givenBy('+20', w, { x: w.x + w.radius + over, y: w.y, z: w.z });
  expect(beside(100).gives).toBe('+20 RINGS');
  expect(beside(30).gives).toBe('+20 STAR');
  expect(beside(100).color).not.toBe(beside(30).color);
  expect(givenBy('+20', undefined, { x: 0, y: 0, z: 0 }).gives).toBe('+20');
});

it('keeps the unit of the charge at a gate that asks for more, and says how much of how much there is', () => {
  const dial = new ChargeDial();
  const shut = drawn(dial, 1.4, 0.5, 1 / 60, dear);
  expect(shut.words).toEqual(['1.4 OF 2.8']);
  expect(shut.hoops.at(-1)!.fill).toBeCloseTo(0.5);
  expect(drawn(dial, 2.79, 0.5, 1 / 60, dear).words).toEqual(['2.7 OF 2.8']);
  expect(drawn(dial, 2.81, 0.5, 1 / 60, dear).words).toEqual(['GATE OPEN']);
  const hold = { cost: 0 } as NonNullable<momentum.FlightState['hold']>;
  expect(flowWords({ light: 3.87, hold, asks: 7.3 })!.gives).toBe('+3.9');
  expect(flowOf({ charge: 1.4, light: 1, hold, asks: 2.8 })!.piece.fill).toBeCloseTo(0.6 / 2.8);
});
