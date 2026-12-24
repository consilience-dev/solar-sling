import { type ApproachNow, type ApproachPlan, createApproachDisplay } from './index';

/** A white dwarf with a road of gas, much as the Lighthouse is. */
const PLAN: ApproachPlan = {
  chart: {
    name: 'The next star',
    stars: [{ x: 0, y: 0, radius: 0.36, light: 0.46 }],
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
    flows: [{ x: 0.86, y: 0.32, turn: 21 }],
    sides: [
      { x: -0.93, y: -0.37, text: 'short turn' },
      { x: 0.93, y: 0.37, text: 'long turn' },
    ],
  },
  canPick: true,
  own: { right: -0.55, up: -0.2 },
  others: [{ name: 'Last time', color: '#9fe8ff' }],
  keys: ['W', 'A', 'S', 'D'],
  back: 'B',
};
/** Two stars, and a gate close to the computer's own mark. */
const TWO: ApproachPlan = {
  ...PLAN,
  chart: {
    name: 'The Pair',
    stars: [
      { x: -2.75, y: 0, radius: 0.38, light: 1.05 },
      { x: 0.01, y: 0, radius: 0.88, light: 1.05 },
    ],
    gate: { x: -0.84, y: 0.08, radius: 0.2 },
    rocks: [
      { x: -3.16, y: -0.53, radius: 0.24 },
      { x: -1.79, y: 0.78, radius: 0.21 },
      { x: -1.48, y: 1.0, radius: 0.18 },
      { x: 0.47, y: -0.68, radius: 0.2 },
      { x: 0.54, y: -0.48, radius: 0.24 },
      { x: 0.62, y: -0.26, radius: 0.22 },
      { x: 0.68, y: -0.05, radius: 0.16 },
      { x: -3.62, y: 0.79, radius: 0.14 },
      { x: -3.49, y: 0.83, radius: 0.17 },
      { x: -3.35, y: 0.86, radius: 0.15 },
      { x: -3.22, y: 0.89, radius: 0.11 },
    ],
    roads: [
      {
        line: [
          { x: -1, y: -0.06 },
          { x: -1.01, y: 0 },
          { x: -1.04, y: 0.17 },
          { x: -1.06, y: 0.35 },
          { x: -1.02, y: 0.29 },
          { x: -0.94, y: 0.16 },
          { x: -0.86, y: 0.08 },
        ],
        radius: 0.15,
      },
      {
        line: [
          { x: -0.86, y: 0 },
          { x: -1.42, y: 0 },
          { x: -2.05, y: 0 },
          { x: -2.49, y: 0 },
        ],
        radius: 0.16,
      },
      {
        line: [
          { x: -0.77, y: 0.08 },
          { x: -0.81, y: 0.08 },
        ],
        radius: 0.27,
      },
    ],
    flows: [
      { x: -1.0, y: 0, turn: 180 },
      { x: -1.28, y: 0, turn: 180 },
      { x: -1.58, y: 0, turn: 180 },
      { x: -1.89, y: 0, turn: 180 },
      { x: -2.16, y: 0, turn: 180 },
      { x: -2.38, y: 0, turn: 180 },
    ],
    sides: [],
  },
  own: { right: -1, up: -0.06 },
};
const NOW: ApproachNow = { mark: { right: -0.55, up: -0.2 }, isLocked: false, others: [null] };

const show =
  (now: Partial<ApproachNow>, plan = PLAN) =>
  (mount: HTMLElement) => {
    const display = createApproachDisplay(mount);
    display.start(plan);
    display.update({ ...NOW, ...now });
  };

export const APPROACH_PREVIEWS: Record<string, (mount: HTMLElement) => void> = {
  'approach-own': show({}),
  'approach-moved': show({ mark: { right: 0, up: -1 }, others: [{ right: 0.71, up: 0.71 }] }),
  'approach-right': show({ mark: { right: 1, up: 0 } }),
  'approach-two': show({ mark: TWO.own }, TWO),
  'approach-two-moved': show({ mark: { right: 0.6, up: 0.8 } }, TWO),
  'approach-two-given': show({ mark: TWO.own }, { ...TWO, canPick: false }),
  'approach-locked': show({ mark: { right: 0, up: -1 }, isLocked: true }),
};
