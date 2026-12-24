import { type CrossingNow, type CrossingPlan, createCrossingDisplay } from './index';

/** 4.2 light-years at the gate's mark, by the sums of the crossing. */
export const PLAN: CrossingPlan = {
  lightYears: 4.2,
  topLevel: 24.57,
  fullLevel: 28.57,
  sections: {
    burn: { seconds: 5.68, years: 0.131 },
    coast: { seconds: 10, years: 3.938 },
    brake: { seconds: 5.68, years: 0.131 },
  },
  withTwice: 16.48,
  ghost: null,
};
const GHOST = { name: 'Pilot', color: '#6fb7ff', topLevel: 26.57, isOwn: false };

const NOW: CrossingNow = {
  part: 'burn',
  isTurning: false,
  level: 14.7,
  yearsOutside: 0.000132,
  secondsLeft: 17.9,
  clock: 17.1,
};
const RACE: Partial<CrossingPlan> = {
  coastShown: 2,
  racers: [
    { name: 'Legend', isYou: false, gate: 13.8, arrival: 31.3 },
    { name: 'You', isYou: true, gate: 15.2, arrival: 30.4 },
    { name: 'Ace', isYou: false, gate: 14.9, arrival: 32.8 },
    { name: 'Pilot', isYou: false, gate: 17.6, arrival: 35.1 },
  ],
};

type Display = ReturnType<typeof createCrossingDisplay>;
const cross =
  (now: Partial<CrossingNow>, plan: Partial<CrossingPlan> = {}) =>
  (d: Display) => {
    d.start({ ...PLAN, ...plan });
    d.update({ ...NOW, ...now });
  };

export const CROSSING_PREVIEWS: Record<string, (d: Display) => void> = {
  'crossing-leave': cross({ level: 0.4, yearsOutside: 1e-8, secondsLeft: 21.2 }),
  'crossing-burn': cross({}, { ghost: GHOST }),
  'crossing-coast': cross(
    { part: 'coast', level: 24.57, yearsOutside: 2.1, secondsLeft: 10.7 },
    { ghost: { ...GHOST, name: 'Last time', topLevel: 24.9, isOwn: true } },
  ),
  'crossing-cruise': cross(
    { part: 'coast', isTurning: true, level: 24.57, yearsOutside: 2.6, secondsLeft: 9.4 },
    RACE,
  ),
  'crossing-brake': cross({ part: 'brake', level: 9.3, yearsOutside: 4.2, secondsLeft: 2.1 }),
  'crossing-far': cross(
    { part: 'coast', level: 37.62, yearsOutside: 4210, secondsLeft: 9.8 },
    { lightYears: 9000, topLevel: 37.62, fullLevel: 39.62, ghost: { ...GHOST, name: 'Legend' } },
  ),
  'crossing-card': (d) => {
    cross({ part: 'arrived', level: 0, yearsOutside: 4.2, secondsLeft: 0 })(d);
    d.card(true);
  },
};

export function showCrossingPreview(mount: HTMLElement, name: string): void {
  CROSSING_PREVIEWS[name]?.(createCrossingDisplay(mount));
}
