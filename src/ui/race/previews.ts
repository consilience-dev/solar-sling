import { createRaceDisplay, type FlightData, type ResultData, type Rival } from './index';

const FLIGHT: FlightData = {
  speed: 184,
  rings: { taken: 3, of: 6 },
  seconds: 27.46,
  fuel: 0.62,
  isReserve: false,
  hull: 3,
  hullOf: 4,
  hits: 1,
  lightShare: 0.78,
};

const SYSTEM = { rings: { taken: 0, of: 1 }, hullOf: 0, lightShare: 0.02 };

const rival = (name: string, color: string, seconds: number, missed = 0): Rival => ({
  id: name.toLowerCase(),
  name,
  color,
  seconds,
  missed,
  gap: 48.3 - seconds,
  isBeaten: 48.3 < seconds,
  canWatch: true,
});
const RESULT: ResultData = {
  outcome: 'arrived',
  seconds: 48.3,
  rings: { taken: 6, of: 6 },
  hits: 1,
  isSafe: false,
  par: { seconds: 46.9, hits: null },
  medal: { name: 'Pilot', tone: 'silver' },
  best: { seconds: 50.1, missed: 0 },
  isBest: true,
  against: 'pilot',
  rivals: [
    rival('Ace', '#ff9a4d', 41.8),
    rival('Pilot', '#6fb7ff', 49.6),
    rival('Cadet', '#8df0a8', 61.2),
    rival('Your best', '#ffffff', 50.1),
  ],
  start: { share: 0.66, yearsPerYear: 0.88 },
  end: { share: 0.85, yearsPerYear: 1.61 },
  tip: 'Turn the nose to ring 4 before you take ring 3: the Ace gains 2.1 s there.',
  uncounted: '',
  report: 'Course 7: arrived in 48.3 s, rings 6/6, hits 1, speed 66% to 85%',
};

type Display = ReturnType<typeof createRaceDisplay>;
const fly =
  (extra: Partial<FlightData> = {}, more: (d: Display) => void = () => {}) =>
  (d: Display) => {
    d.update({ ...FLIGHT, ...extra });
    more(d);
  };
const land =
  (extra: Partial<ResultData> = {}) =>
  (d: Display) => {
    d.update(FLIGHT);
    d.result({ ...RESULT, ...extra }, { again: 'R', next: 'N' });
  };

/** The race's display has no store, so its previews draw straight into the page. */
export const RACE_PREVIEWS: Record<string, (d: Display) => void> = {
  'race-flight': fly({}, (d) => {
    d.notice({ kind: 'ring', gap: { name: 'Pilot', color: '#6fb7ff', seconds: -0.42 } });
  }),
  'race-start': fly({ rings: { taken: 0, of: 6 }, seconds: 0, fuel: 1, hull: 4 }, (d) => {
    d.keys([
      { keys: ['W', 'S'], does: 'nose down and up' },
      { keys: ['A', 'D'], does: 'nose left and right' },
      { keys: ['Q', 'E'], does: 'roll' },
      { keys: ['Shift'], does: 'thrust along the nose, burns fuel' },
      { keys: ['Left mouse'], does: 'boost: one hard kick' },
      { keys: ['Space'], does: 'dodge a held way, or stall' },
    ]);
  }),
  'race-trouble': fly(
    {
      speed: 1240,
      hull: 1,
      fuel: 0,
      isReserve: true,
      seconds: 83.21,
      lightShare: 0.9953,
    },
    (d) => {
      d.notice({ kind: 'hit' });
      d.notice({ kind: 'empty' });
      d.prompt(['Too fast for this ring. ', { key: 'Space' }, ' to stall']);
    },
  ),
  'race-back': fly({ seconds: 27.5 }, (d) => {
    d.update({ ...FLIGHT, seconds: 30.5, added: 3 });
    d.prompt(['Lost the ring? Hold ', { key: 'B' }, ' to go back to the last one.']);
  }),
  'race-charge': fly(
    {
      ...SYSTEM,
      charge: { level: 0.62, light: 0.08, isFolded: false },
      crossing: { seconds: null, rate: null, arrival: 27.3 },
    },
    (d) => d.prompt(['Fly close to the star to charge. Then the gate opens']),
  ),
  'race-folded': fly(
    {
      ...SYSTEM,
      charge: { level: 0.62, light: 0, isFolded: true },
      crossing: { seconds: null, rate: null },
    },
    (d) => d.notice({ kind: 'hit' }),
  ),
  'race-charged': fly(
    {
      ...SYSTEM,
      charge: { level: 2.3, light: 0.5, isFolded: false },
      crossing: { seconds: 11.2, rate: 1.6, arrival: 32.6 },
    },
    (d) => {
      d.notice({
        kind: 'split',
        name: 'Gate open',
        gap: { name: 'Pilot', color: '#b48cff', seconds: -0.4 },
      });
      d.notice({
        kind: 'split',
        name: 'Charge ×2',
        saved: 4.9,
        gap: { name: 'Pilot', color: '#b48cff', seconds: 0.3 },
      });
    },
  ),
  'race-free': fly({ rings: null, seconds: null }, (d) =>
    d.notice({ kind: 'camera', name: 'Free camera' }),
  ),
  'race-result': land(),
  'race-result-missed': land({
    rings: { taken: 4, of: 6 },
    medal: null,
    isBest: false,
    rivals: RESULT.rivals.map((r) => ({ ...r, gap: r.gap - 3.7, isBeaten: false })),
    tip: 'A stall before ring 4 leaves you time to turn for ring 5.',
  }),
  'race-result-system': land({
    seconds: 32.6,
    rings: { taken: 1, of: 1 },
    hits: 1,
    returns: 2,
    isSafe: true,
    par: { seconds: 44, hits: 1 },
    system: {
      charge: 2.34,
      gate: 21.4,
      splits: [
        { name: 'Quarter charge', seconds: 10.2, gap: -0.2 },
        { name: 'Half charge', seconds: 10.9, gap: -0.1 },
        { name: 'Three quarters', seconds: 11.5, gap: 0.1 },
        { name: 'Gate open', seconds: 12.2, gap: 0.3 },
        { name: 'Charge ×2', seconds: 14.8, gap: null },
        { name: 'Through the gate', seconds: 21.4, gap: 0.8 },
      ],
    },
  }),
  'race-result-safe': land({ hits: 5, isSafe: true, par: { seconds: 51, hits: 1 } }),
  'race-result-wrecked': land({
    outcome: 'wrecked',
    seconds: 61.4,
    rings: { taken: 2, of: 6 },
    medal: null,
    isBest: false,
    best: null,
    rivals: [],
    tip: 'A stall stops you before a rock. Four hits end the flight.',
  }),
};

export function showRacePreview(mount: HTMLElement, name: string): void {
  const display = createRaceDisplay(mount, { again() {}, next() {}, watch() {} });
  RACE_PREVIEWS[name]?.(display);
}
