import { momentum } from '@/sim';
import { clearRoads } from './clear';
import { CROSSINGS, crossingSeconds, FULL_CHARGE } from './clocks';
import { depthChecks, depthLadder, type Rung } from './depth';
import { type Flown, fly, nameOfSide, STARTS } from './fly';
import { mean } from './maths';
import { routePilot, type Skill } from './pilot';
import { type Quiet, watch } from './quiet';
import { bar, clockName, NO_GRAZE, percent, type Run, type Runs, secs } from './runs';
import {
  alone,
  CLOCKS,
  type Clock,
  type Crew,
  type Effort,
  type Found,
  FULL,
  flyGrid,
  inBatches,
  isSameOrMirror,
  isSameRoute,
  type Job,
  obviousPlans,
  routesOf,
  score,
  searchRoutes,
  type Tried,
} from './search';
import { surpriseChecks } from './surprise';
import type { Place } from './track';
import { clockChecks, FLAT } from './two-clocks';
import { isPastBoth, twoStarChecks } from './two-stars';

const TUNING = {
  /** The bars of FB4: Z4, Z16 and K3. Those of N2 and C4 are in `surprise.ts` and `two-clocks.ts`. */
  slowing: 0.2,
  quiet: 3,
  aside: { degrees: 30, seconds: 1 },
  /** Z17: the dive of the best line lasts so long, s. */
  dive: 3,
  arrivals: 0.9,
  /** On the computer's line a pilot at a steady thrust brakes for less of the time than this. */
  noBrakes: 0.1,
  /** Routes in a table, and how many of them are flown a little late and a little wide. */
  rows: 6,
  looseRoutes: 6,
  /** How the pilot on the computer's line flies: cu/s, s, cu. */
  line: { speed: 200, delay: 0.25, room: 150 },
  /** And somebody new, who follows the gas and the arrows. */
  newcomer: { speed: 220, delay: 0.5, room: 150 },
  /** Charges that each ghost tries to leave with. 0 is as the plan has it. */
  charges: [0, 1, 1.5, 2, 3, 4, 6, 8, 12, 16],
  /** More than this is more than the gate's mark. */
  aboveMark: 1.05,
  turns: [0, 1 / 3, 2 / 3],
};

/** The four ghosts of the game as hands: the share of the best speeds that they fly, how late and how far off. */
export const GHOSTS: Readonly<Record<string, Readonly<Skill>>> = {
  Cadet: { share: 0.6, delay: 0.25, aim: 3 },
  Pilot: { share: 0.8, delay: 0.15, aim: 2 },
  Ace: { share: 0.92, delay: 0.1, aim: 1 },
  Legend: { share: 1, delay: 0, aim: 0 },
};

export type Verdict = 'pass' | 'fail' | 'not measured';

export interface Check {
  id: string;
  /** The question, and what was measured. */
  asks: string;
  verdict: Verdict;
  says: string;
}

/** A route in a table. */
export interface Row {
  letter: string;
  name: string;
  tried: Tried;
  seconds: number;
  charge: number;
  aboard: number;
  both: Record<Clock, number>;
  hits: number;
  fuel: number;
  arrived: number;
}

export interface Report {
  place: Place;
  boosts: number;
  obvious: { perfect: Row; steady: Row };
  /** All that was found, for the checks of the two clocks. */
  runs: Runs;
  perfect: Row[];
  steady: Row[];
  /** The perfect pilot's best road close past both stars on each clock, and how far behind the best it is, s. None with one star. */
  twice: { clock: Clock; behind: number; row: Row }[];
  /** The best road of each clock, and its longest stretch with nothing to do. */
  best: { clock: Clock; row: Row; quiet: Quiet }[];
  /** What depth in the light is worth: the best leg of all, and outside each distance from the star. */
  rungs: Rung[];
  /** The computer's line, when the map has one: a flight along it for the picture. */
  line: Flown | null;
  ghosts: { name: string; best: number; most: number; flying: number; ship: number }[];
  checks: Check[];
}

export function describe({ shape }: Tried): string {
  const { star, other, isGap, side, height, speed, swept } = shape;
  const laps = Math.floor(swept / 360);
  const more = laps > 0 ? `, ${laps} ${laps === 1 ? 'lap' : 'laps'} first` : '';
  if (isGap)
    return `through the gap between the stars, ${height.toFixed(0)} cu from ${star} at ${speed.toFixed(0)} cu/s${more}`;
  const both = other === 'none' ? '' : ` and close past the other ${other} it`;
  const by = star ? `${star}${both}, ` : '';
  return `${by}${nameOfSide(side)}, ${Math.max(0, height).toFixed(0)} cu up at ${speed.toFixed(0)} cu/s${more}`;
}

function rowOf(letter: string, tried: Tried): Row {
  const home = tried.flights.filter((f) => f.arrived);
  const seconds = mean(home.map((f) => f.seconds));
  const aboard = mean(home.map((f) => crossingSeconds(f.charge, CROSSINGS[0])));
  return {
    letter,
    name: describe(tried),
    tried,
    seconds,
    charge: mean(home.map((f) => f.charge)),
    aboard,
    both: { finish: seconds, ship: seconds + aboard },
    hits: mean(tried.flights.map((f) => f.hits)),
    fuel: mean(home.map((f) => f.fuel)),
    arrived: home.length / tried.flights.length,
  };
}

/** The best few on either clock, each once, in the order of the finish clock. */
function table(routes: Record<Clock, Tried[]>, first: string): Row[] {
  const { rows } = TUNING;
  const chosen: Tried[] = [];
  for (const clock of CLOCKS)
    for (const t of routes[clock].slice(0, rows))
      if (!chosen.some((c) => isSameRoute(c.shape, t.shape) && score(clock, c) <= score(clock, t)))
        chosen.push(t);
  return chosen
    .sort((a, b) => score('finish', a) - score('finish', b))
    .map((t, i) => rowOf(`${first}${i + 1}`, t));
}

/** Flies everything and works out the checks. */
export async function makeReport(
  place: Place,
  crew: Crew = alone(place),
  effort: Effort = FULL,
  tell: (what: string) => void = () => {},
  grid?: readonly Tried[],
): Promise<Report> {
  const coarse = grid ?? (await flyGrid(place, crew, effort));
  const { found, all } = await hunt(
    await searchRoutes(place, crew, effort, tell, coarse),
    crew,
    effort,
  );
  const plans = obviousPlans(place).filter((_, i) => i % effort.sparse === 0);
  const tried = (await crew([{ kind: 'try', plans }])).flat();
  const clean = tried.filter((t) => t.flights[0]!.hits === 0 && t.flights[0]!.arrived);
  const usable = clean.length > 0 ? clean : tried;
  const best = Object.fromEntries(
    CLOCKS.map((c) => [c, usable.reduce((a, b) => (score(c, b) < score(c, a) ? b : a))]),
  ) as Record<Clock, Tried>;
  const [steadyObvious] = (
    await crew([{ kind: 'steady', plans: [best.finish.plan], starts: 'all' }])
  ).flat();

  const perfect = table(found.perfect, 'P');
  const steady = table(found.steady, 'S');
  // The best road past both stars, whether or not it is among the best.
  const twice = CLOCKS.flatMap((clock) => {
    const [first] = found.perfect[clock];
    const both = found.perfect[clock].find(isPastBoth);
    if (!first || !both) return [];
    return [{ clock, behind: score(clock, both) - score(clock, first), row: rowOf('B', both) }];
  });
  const first = CLOCKS.flatMap((clock) => {
    const [t] = found.perfect[clock];
    if (!t) return [];
    const { quiet } = watch(place, routePilot(place, t.plan), undefined, t.plan.mark);
    return [{ clock, row: rowOf('', t), quiet }];
  });
  const ladder = await depthLadder(place, crew, effort, [...coarse, ...all.perfect]);
  const { rungs } = ladder;
  const clear = await clearRoads(crew, effort, { perfect: ladder.all, steady: all.steady });
  const line = lineFlights(place);
  const ghosts = await flyGhosts(crew, found, effort);
  const free = {
    perfect: runsOf(CLOCKS.flatMap((c) => clear.perfect[c].slice(0, effort.climbs))),
    steady: runsOf(clear.steady),
  };
  const runs: Runs = {
    // A road that grazes nothing is open to every pilot, so what was found there counts here too.
    perfect: [...runsOf(all.perfect), ...free.perfect],
    steady: [...runsOf(all.steady), ...free.steady],
    obvious: runsOf(CLOCKS.map((c) => best[c])),
    clear: free,
  };
  return {
    place,
    runs,
    boosts: place.ship.startCharges,
    obvious: { perfect: rowOf('O', best.finish), steady: rowOf('O', steadyObvious!) },
    perfect,
    steady,
    twice,
    best: first,
    rungs,
    line: line?.[(line.length - 1) / 2] ?? null,
    ghosts,
    checks: [
      ...surpriseChecks(runs),
      ...(await stillWins(
        [
          ...CLOCKS.map((clock) => ({ clock, routes: found.perfect[clock] })),
          ...CLOCKS.map((clock) => ({ clock, routes: clear.perfect[clock], above: 0 })),
        ],
        crew,
        effort,
      )),
      ...alwaysBusy(place, found),
      ...pointsAhead(place, clear.perfect.finish, NO_GRAZE),
      ...keepsSpeed(found, line),
      ...clockChecks(runs),
      ...twoStarChecks(runs),
      ...depthChecks(rungs),
      ghostsCharge(ghosts),
    ],
  };
}

const check = (id: string, asks: string, isGood: boolean, says: string): Check => ({
  id,
  asks,
  verdict: isGood ? 'pass' : 'fail',
  says,
});

/** N2d: the best way through forgives a pilot who is a little late and a little wide. Weak evidence: every other
 * route gets one short climb only. */
async function stillWins(
  contests: { clock: Clock; routes: Tried[]; above?: number }[],
  crew: Crew,
  effort: Effort,
): Promise<Check[]> {
  const checks: Check[] = [];
  for (const { clock, routes, above } of contests) {
    const top = routes.slice(0, TUNING.looseRoutes);
    if (top.length === 0) continue;
    const jobs = top.map(
      ({ plan }, i): Job => ({
        kind: 'climb',
        plan,
        clock,
        tries: effort.steadyTries,
        seed: i,
        who: 'loose',
        isBound: true,
        above,
      }),
    );
    const loose = (await crew(jobs)).flat();
    const flown = loose
      .map((t, i) => ({ i, seconds: score(clock, t) }))
      .sort((a, b) => a.seconds - b.seconds);
    const own = flown.find((f) => f.i === 0)!.seconds;
    const winner = flown[0]!;
    const first = top[winner.i]!;
    const isLost = loose[0]!.flights.some((f) => !f.arrived);
    const on = `on the ${clockName[clock]}${above === undefined ? '' : `, ${NO_GRAZE}`}`;
    checks.push(
      check(
        'N2d',
        `Does the best route, or its mirror image, still win when it is flown a little late and a little wide, ${on}?`,
        isSameOrMirror(top[0]!.shape, first.shape),
        winner.i === 0
          ? `${secs(own)}, and the next best ${flown[1] ? secs(flown[1].seconds) : 'is far behind'}`
          : `it ${isLost ? 'does not always arrive' : `takes ${secs(own)}`}, and ${describe(first)} takes ${secs(winner.seconds)}`,
      ),
    );
  }
  return checks;
}

export function quietText({ from, to, heights, isBefore }: Quiet): string {
  const where = isBefore ? 'on the way in' : 'once past the star';
  const [a, b] = heights.map((h) => h.toFixed(0));
  return `${secs(to - from)}, ${where}, from ${secs(from)} to ${secs(to)}, ${a} to ${b} cu from the star`;
}

/** Z4, Z16 and Z17: always something to do, a long dive, and after a good pass the ship points where it flies. */
function alwaysBusy(place: Place, found: Found): Check[] {
  const { quiet, aside } = TUNING;
  const [line, newcomer] = [linePilotOf(place), linePilotOf(place, TUNING.newcomer)];
  const best = found.perfect.finish.slice(0, 3).map((t) => ({
    name: describe(t),
    ...watch(place, routePilot(place, t.plan), aside.degrees, t.plan.mark),
  }));
  const roads = [
    { name: "the computer's line", pilot: line },
    { name: "the newcomer's road", pilot: newcomer },
  ].flatMap(({ name, pilot }) =>
    pilot ? [{ name, ...watch(place, pilot(), aside.degrees) }] : [],
  );
  const all = [...roads, ...best];
  const dives = CLOCKS.flatMap((clock) => {
    const [t] = found.perfect[clock];
    if (!t) return [];
    const { dive } = watch(place, routePilot(place, t.plan), aside.degrees, t.plan.mark);
    return [{ dive, says: `${secs(dive)} on the ${clockName[clock]}'s, ${describe(t)}` }];
  });
  const stretches = all.map((w) => `${w.name}: ${quietText(w.quiet)}`);
  return [
    check(
      'Z4',
      `Is there never more than ${quiet} s with nothing to do, on the computer's line, the newcomer's road and the three best routes?`,
      all.length > 0 && all.every((w) => w.quiet.to - w.quiet.from <= quiet),
      stretches.join('. '),
    ),
    ...pointsAhead(place, found.perfect.finish),
    check(
      'Z17',
      `Does the dive last ${TUNING.dive} s or more on the best line of each clock, from the arrival to where the ship leaves the bright line?`,
      dives.length > 0 && dives.every((d) => d.dive >= TUNING.dive),
      dives.map((d) => d.says).join('. '),
    ),
  ];
}

/** Z16 of the three best of these routes. */
function pointsAhead(place: Place, routes: readonly Tried[], on?: string): Check[] {
  const { seconds, degrees } = TUNING.aside;
  const best = routes.slice(0, 3).map((t) => {
    const { aside, star } = watch(place, routePilot(place, t.plan), degrees, t.plan.mark);
    return { name: describe(t), from: star ? `, from where it leaves ${star}` : '', ...aside };
  });
  return [
    check(
      'Z16',
      `Once the three best routes${on ? `, ${on},` : ''} have left the bright light, do they never burn for more than ${seconds} s with the nose more than ${degrees} degrees off the way that the ship flies?`,
      best.length > 0 && best.every((w) => w.seconds <= seconds),
      best
        .map(
          (w) => `${w.name}: ${secs(w.seconds)}${w.from}, and ${w.most.toFixed(0)} degrees at most`,
        )
        .join('. '),
    ),
  ];
}

/** Somebody who only follows the computer's line. Null when the map has none. */
function linePilotOf(
  { track: { guide } }: Place,
  { speed, delay, room } = TUNING.line,
): (() => momentum.Pilot) | null {
  if (!guide) return null;
  const stops = guide.map(({ x, y, z }) => ({ x, y, z, speed }));
  return () => momentum.linePilot({ stops, delay, room });
}

/** Flights along the computer's line, from every start. */
function lineFlights(place: Place): Flown[] | null {
  const pilot = linePilotOf(place);
  return pilot && STARTS.map(({ aside }) => fly(place, pilot(), { aside }));
}

/** K3: braking is a choice that pays, and never a toll. */
function keepsSpeed(found: Found, line: Flown[] | null): Check[] {
  const T = TUNING;
  const asks = `Does a pilot who never stalls, and brakes for less than ${bar(T.noBrakes)} of the time, reach the open gate on the computer's line?`;
  const there = line?.filter((f) => f.arrived) ?? [];
  const first: Check = line
    ? check(
        'K3a',
        asks,
        there.length >= T.arrivals * line.length &&
          line.every((f) => f.stalls === 0 && f.braking < T.noBrakes),
        `${there.length} of ${line.length} flights arrive, in ${secs(mean(there.map((f) => f.seconds)))} on average with ${mean(line.map((f) => f.hits)).toFixed(1)} hits, and brake for ${percent(Math.max(...line.map((f) => f.braking)))} of it at most`,
      )
    : { id: 'K3a', asks, verdict: 'not measured', says: 'the map has no computer’s line' };
  const best = found.perfect.finish.slice(0, 3).map((t) => t.flights[0]!);
  return [
    first,
    check(
      'K3b',
      `Do the three best routes each brake for less than ${bar(T.slowing)} of the time?`,
      best.length > 0 && best.every((f) => f.braking < T.slowing),
      `they brake for ${best.map((f) => percent(f.braking)).join(', ')} of it. Their speed falls for ${best.map((f) => percent(f.slowing)).join(', ')} of it, also by the star's pull on the way out, the sling's line, gas and hits`,
    ),
  ];
}

/** For each ghost, the charge that is best on the ship's clock. */
async function flyGhosts(
  crew: Crew,
  found: Found,
  { ghostPlans }: Effort,
): Promise<Report['ghosts']> {
  const T = TUNING;
  const from = [found.steady.ship, found.steady.finish, found.perfect.ship, found.perfect.finish];
  const plans = from
    .flatMap((routes) => routes.slice(0, ghostPlans))
    .flatMap(({ plan }) => T.charges.map((charge) => (charge === 0 ? plan : { ...plan, charge })));
  const names = Object.keys(GHOSTS);
  const jobs = names.flatMap((name) =>
    plans.map(
      (plan): Job => ({
        kind: 'skills',
        plans: [plan],
        skills: T.turns.map((turn) => ({ ...GHOSTS[name]!, turn })),
      }),
    ),
  );
  const all = (await crew(jobs)).flat();
  return names.flatMap((name, i) => {
    const mine = all.slice(i * plans.length, (i + 1) * plans.length);
    const [best] = routesOf(mine, 'ship');
    if (!best) return [];
    const row = rowOf(name, best);
    const home = mine.flatMap((t) => t.flights.filter((f) => f.arrived));
    return [
      {
        name,
        best: row.charge,
        most: Math.min(FULL_CHARGE, Math.max(...home.map((f) => f.charge))),
        flying: row.seconds,
        ship: row.both.ship,
      },
    ];
  });
}

/**
 * Goes on from what a search found with two hunts: for runs that are nearly the best on both clocks, and for the best
 * that the steady pilot can do on the perfect pilot's routes.
 */
async function hunt(
  found: Found,
  crew: Crew,
  effort: Effort,
): Promise<{ found: Found; all: Record<keyof Found, Tried[]> }> {
  const jobs = (who: 'perfect' | 'steady'): Job[] => {
    const [best] = found[who].ship;
    if (!best) return [];
    return both(found[who]).map(
      ({ plan }, i): Job => ({
        kind: 'climb',
        plan,
        clock: 'finish',
        tries: who === 'steady' ? effort.steadyTries : effort.finalTries,
        seed: effort.seed + i,
        who,
        isBound: false,
        within: score('ship', best) + FLAT,
      }),
    );
  };
  const copies = CLOCKS.flatMap((clock) =>
    found.perfect[clock].slice(0, 1).map(
      ({ plan }, i): Job => ({
        kind: 'climb',
        plan,
        clock,
        tries: effort.steadyTries,
        seed: effort.seed + i,
        who: 'steady',
        isBound: true,
      }),
    ),
  );
  const [sharp, calm] = [jobs('perfect'), [...jobs('steady'), ...copies]];
  const hunted = (await crew([...sharp, ...calm])).flat();
  const plans = hunted.slice(sharp.length).map((t) => t.plan);
  const firm = await crew(
    inBatches(plans, (some) => ({ kind: 'steady', plans: some, starts: 'all' })),
  );
  const all = {
    perfect: [...both(found.perfect), ...hunted.slice(0, sharp.length)],
    steady: [...both(found.steady), ...firm.flat()],
  };
  const routes = (of: Tried[]) => ({ finish: routesOf(of, 'finish'), ship: routesOf(of, 'ship') });
  return { found: { perfect: routes(all.perfect), steady: routes(all.steady) }, all };
}

const both = ({ finish, ship }: Record<Clock, Tried[]>): Tried[] => [
  ...new Set([...finish, ...ship]),
];

const runsOf = (all: Tried[]): Run[] =>
  all
    .map((t) => rowOf('', t))
    .filter((r) => r.arrived === 1)
    .map(({ name, charge, both: { finish, ship }, tried: { shape } }) => ({
      name,
      charge,
      finish,
      ship,
      shape,
    }));

function ghostsCharge(ghosts: Report['ghosts']): Check {
  const isBetween = ghosts.map((g) => g.best > TUNING.aboveMark && g.best < g.most);
  return check(
    'C4c',
    "For each of the four ghosts, is the best charge on the ship's clock above 1 and below the most it can gather?",
    ghosts.length === Object.keys(GHOSTS).length && isBetween.every(Boolean),
    ghosts.map((g) => `${g.name} ${g.best.toFixed(1)} of ${g.most.toFixed(1)}`).join(', '),
  );
}
