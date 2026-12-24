import { type ApproachNow, type ApproachPlan, createApproachDisplay } from './index';

/** A white dwarf with a road of gas, much as the Lighthouse is. */
const PLAN: ApproachPlan = {
  chart: {
    name: 'The next star',
    star: { x: 0.0, y: 0.0, radius: 0.36 },
    light: 0.46,
    gate: { x: 3.16, y: 1.24, radius: 0.24 },
    rocks: [
      { x: 1.16, y: 0.7, radius: 0.32 },
      { x: -2.16, y: 0.4, radius: 0.4 },
    ],
    roads: [
      {
        line: [
          { x: -1.1, y: -0.4 },
          { x: -0.98, y: -0.36 },
        ],
        radius: 0.22,
      },
      {
        line: [
          { x: 0.7, y: 0.26 },
          { x: 2.8, y: 1.1 },
        ],
        radius: 0.34,
      },
    ],
    discs: [{ x: 0.0, y: 0.0, long: 1.32, short: 0.1, turned: 20 }],
    flows: [
      { x: 0.09, y: -0.25, turn: 200, isFar: false },
      { x: -0.09, y: 0.46, turn: 20, isFar: true },
      { x: 0.86, y: 0.32, turn: 21, isFar: false },
    ],
    sides: [
      { x: -0.94, y: -0.34, text: 'with the gas' },
      { x: 0.94, y: 0.34, text: 'against the gas' },
      { x: -0.34, y: 0.94, text: 'clear space' },
      { x: 0.34, y: -0.94, text: 'clear space' },
    ],
  },
  own: { right: -0.55, up: -0.2 },
  others: [{ name: 'Last time', color: '#9fe8ff' }],
  keys: ['W', 'A', 'S', 'D'],
  back: 'B',
};
const NOW: ApproachNow = { mark: { right: -0.55, up: -0.2 }, isLocked: false, others: [null] };

const show = (now: Partial<ApproachNow>) => (mount: HTMLElement) => {
  const display = createApproachDisplay(mount);
  display.start(PLAN);
  display.update({ ...NOW, ...now });
};

export const APPROACH_PREVIEWS: Record<string, (mount: HTMLElement) => void> = {
  'approach-own': show({}),
  'approach-moved': show({ mark: { right: 0, up: -1 }, others: [{ right: 0.71, up: 0.71 }] }),
  'approach-right': show({ mark: { right: 1, up: 0 } }),
  'approach-locked': show({ mark: { right: 0, up: -1 }, isLocked: true }),
};
