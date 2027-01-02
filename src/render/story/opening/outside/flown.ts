import type { Burn, Flight, Push, Turn } from './heavy';
import { heavy } from './heavy';

/**
 * The ways of the three small ships. Second 0 is when the nose of the second one touches the field in the hangar's
 * mouth. Inside, the hangar's own shots show the same way: gently pushed up to 7 metres a second, and straight out.
 */
const TUNING = {
  /** Where the middle of a ship is as its nose touches the field, and how high it goes out. */
  touch: { drop: -5.43, ray: -5.55, y: -0.615 },
  /** The push in the hall: units a second squared, seconds before and after the touch. */
  lift: { hard: 0.25, before: 1.88, after: 0.92 },
  /** What a main engine gives: 3 metres a second squared. */
  main: 0.3,
} as const;
const { touch, lift, main } = TUNING;
type Three = readonly [number, number, number];
const SIDE: Three = [-1, 0, 0];

/** Out of the hall, and then what it does on its own. */
function leaves(
  x: number,
  z: number,
  after: number,
  to: number,
  then: { turns: readonly Turn[]; burns: readonly Burn[]; pushes?: readonly Push[] },
): Flight {
  const inside = (lift.hard * lift.before ** 2) / 2;
  const [from, until] = [after - lift.before, after + lift.after];
  return {
    ...{ from, to, at: [x + inside, touch.y, z], go: [0, 0, 0], nose: SIDE },
    ...then,
    pushes: [{ from, to: until, by: [-lift.hard, 0, 0] }, ...(then.pushes ?? [])],
  };
}
/** The seconds at which the noses touch the field. */
export const TOUCH = { one: -1.17, two: 0, his: 2.33 } as const;
export const OUT = {
  one: heavy(
    leaves(touch.drop, 1.75, TOUCH.one, 16, {
      turns: [{ from: 2.6, takes: 4.2, nose: [-0.2, 0.02, -1], leans: 0.12 }],
      burns: [{ from: 7, to: 30, hard: main }],
    }),
  ),
  two: heavy(
    leaves(touch.drop, 4.4, TOUCH.two, 16, {
      turns: [{ from: 3.7, takes: 4.4, nose: [-0.34, -0.04, -1], leans: 0.16 }],
      burns: [{ from: 8.3, to: 30, hard: main }],
      // Down a little, so that it passes under him.
      pushes: [{ from: 2.5, to: 3.4, by: [0, -0.12, 0] }],
    }),
  ),
  // The two others go ahead to the people. He turns further, up and back over the Titan.
  his: heavy(
    leaves(touch.ray, 3.15, TOUCH.his, 19, {
      turns: [{ from: 6.2, takes: 4.6, nose: [0.42, 0.55, -0.72], leans: -0.2 }],
      burns: [{ from: 11.1, to: 30, hard: main }],
    }),
  ),
} as const;
/** The places in the field where they go through. */
export const PASSES = [
  [TOUCH.one, 1.75],
  [TOUCH.two, 4.4],
  [TOUCH.his, 3.15],
].map(([at, z]) => ({ at: at!, z: z!, y: touch.y }));

/**
 * Slowly along the open wound, close over the torn metal: he brakes, and the thrusters push him aside round what stands
 * in the way. To stop each push he needs another one.
 */
export const ALONG = heavy({
  ...{ from: 0, to: 9, at: [0.5, 3.15, -10.4], go: [-0.04, -0.03, 1.25], nose: [0, -0.03, 1] },
  pushes: [
    { from: 0.3, to: 3.2, by: [0, 0, -0.07] },
    { from: 1.5, to: 2.7, by: [0.25, 0.02, 0] },
    { from: 4.2, to: 5.4, by: [-0.16, 0.07, 0] },
  ],
  turns: [
    { from: 1.1, takes: 1.9, nose: [0.3, -0.02, 1], leans: 0.22 },
    { from: 3.6, takes: 2, nose: [0.02, 0.05, 1], leans: -0.05 },
  ],
});
