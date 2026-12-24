import { type ApproachNow, type ApproachPlan, createApproachDisplay } from './index';

/** A white dwarf with a road of gas, much as the Lighthouse is. */
const PLAN: ApproachPlan = {
  chart: {
    name: 'The next star',
    star: { x: 0, y: 0, radius: 0.18 },
    light: 0.23,
    gate: { x: 1.58, y: 0.62, radius: 0.12 },
    rocks: [
      { x: 0.58, y: 0.35, radius: 0.16 },
      { x: -1.08, y: 0.2, radius: 0.2 },
    ],
    roads: [
      {
        line: [
          { x: -0.55, y: -0.2 },
          { x: -0.49, y: -0.18 },
        ],
        radius: 0.11,
      },
      {
        line: [
          { x: 0.35, y: 0.13 },
          { x: 1.4, y: 0.55 },
        ],
        radius: 0.17,
      },
    ],
    discs: [{ x: 0, y: 0, long: 0.66, short: 0.05, turned: 20 }],
  },
  others: [{ name: 'Last time', color: '#9fe8ff' }],
  keys: ['W', 'A', 'S', 'D'],
};
const NOW: ApproachNow = { mark: { right: -0.55, up: -0.2 }, isLocked: false, others: [null] };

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
