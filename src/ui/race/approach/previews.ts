import { type ApproachNow, type ApproachPlan, createApproachDisplay } from './index';

/** A white dwarf with a road of gas, much as the Lighthouse is. */
const PLAN: ApproachPlan = {
  chart: {
    name: 'The next star',
    star: { x: 0, y: 0, radius: 0.58 },
    light: 0.75,
    gate: { x: 5.13, y: 2.02, radius: 0.39 },
    rocks: [
      { x: 1.88, y: 1.14, radius: 0.52 },
      { x: -3.51, y: 0.65, radius: 0.65 },
    ],
    roads: [
      {
        line: [
          { x: -1.79, y: -0.65 },
          { x: -1.59, y: -0.58 },
        ],
        radius: 0.36,
      },
      {
        line: [
          { x: 1.14, y: 0.42 },
          { x: 4.55, y: 1.79 },
        ],
        radius: 0.55,
      },
    ],
    discs: [{ x: 0, y: 0, long: 2.15, short: 0.16, turned: 20 }],
    flows: [
      { x: 0.15, y: -0.4, turn: 200, isFar: false },
      { x: -0.15, y: 0.75, turn: 20, isFar: true },
      { x: 1.4, y: 0.52, turn: 21, isFar: false },
    ],
  },
  own: { right: -0.8, up: -0.3 },
  others: [{ name: 'Last time', color: '#9fe8ff' }],
  keys: ['W', 'A', 'S', 'D'],
};
const NOW: ApproachNow = { mark: { right: -0.8, up: -0.3 }, isLocked: false, others: [null] };

const show = (now: Partial<ApproachNow>) => (mount: HTMLElement) => {
  const display = createApproachDisplay(mount);
  display.start(PLAN);
  display.update({ ...NOW, ...now });
};

export const APPROACH_PREVIEWS: Record<string, (mount: HTMLElement) => void> = {
  'approach-own': show({}),
  'approach-moved': show({ mark: { right: 0.5, up: -0.62 }, others: [{ right: 0.1, up: 0.7 }] }),
  'approach-locked': show({ mark: { right: 0.5, up: -0.62 }, isLocked: true }),
};
