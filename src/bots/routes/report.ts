import { momentum } from '@/sim';
import { CROSSINGS, crossingSeconds, FULL_CHARGE } from './clocks';
import { type Flown, fly, nameOfSide, STARTS } from './fly';
import { mean } from './maths';
import { routePilot, type Skill } from './pilot';
import { type Quiet, quietest } from './quiet';
import {
  alone,
  CLOCKS,
  type Clock,
  type Crew,
  type Effort,
  type Found,
  FULL,
  inBatches,
  isSameRoute,
  type Job,
  obviousPlans,
  routesOf,
  score,
  searchRoutes,
  secondsOn,
  type Tried,
} from './search';
import type { Place } from './track';

const TUNING = {
  /** The bars of FB4: N2, Z4, K3 and C4. */
  beatsObvious: 0.08,
  close: 0.03,
  closeRoutes: 3,
  slowing: 0.2,
  otherClock: 0.03,
  /** Staying to charge wins so many seconds on the ship's clock, and costs this share of the time on the other. */
  leaveSeconds: 2,
  leaveShare: 0.05,
  /** So little behind the best on the ship's clock is nearly the best, s, and so many climbs look for a quicker one. */
  flat: 0.3,
  flatClimbs: 4,
  quiet: 4,
  arrivals: 0.9,
  /** Less of the time than this is a hand that holds its speed, and no braking. */
  noBrakes: 0.02,
  /** Routes in a table, and how many of them are flown a little late and a little wide. */
  rows: 6,
  looseRoutes: 6,
  /** A pilot who leaves with less than this left as soon as the gate would open. */
  justOpen: 1.25,
  /** How the pilot on the computer's line flies: cu/s, s, cu. */
  line: { speed: 200, delay: 0.25, room: 150 },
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
  perfect: Row[];
  steady: Row[];
  /** The computer's line, when the map has one: a flight along it for the picture. */
  line: Flown | null;
  ghosts: { name: string; best: number; most: number; flying: number; ship: number }[];
  checks: Check[];
}

const percent = (share: number): string => `${(100 * share).toFixed(1)}%`;
/** For a bar, which is a round number. */
const bar = (share: number): string => `${Math.round(100 * share)}%`;
const secs = (s: number): string => `${s.toFixed(2)} s`;
const clockName: Record<Clock, string> = { finish: 'finish clock', ship: "ship's clock" };

export function describe({ shape }: Tried): string {
  const { side, height, speed, swept } = shape;
  const laps = Math.floor(swept / 360);
  const more = laps > 0 ? `, ${laps} ${laps === 1 ? 'lap' : 'laps'} first` : '';
  return `${nameOfSide(side)}, ${Math.max(0, height).toFixed(0)} cu up at ${speed.toFixed(0)} cu/s${more}`;
}

/** How far apart two ways past the star are, for a reader to judge whether they are one. */
function apart({ shape: a }: Tried, { shape: b }: Tried): string {
  const turn = Math.abs(a.side - b.side) % 360;
  const side = Math.min(turn, 360 - turn).toFixed(0);
  const speed = percent(Math.abs(a.speed - b.speed) / Math.max(a.speed, b.speed));
  return `They pass ${side} degrees, ${Math.abs(a.height - b.height).toFixed(0)} cu of height and ${speed} of speed apart`;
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
): Promise<Report> {
  const found = await searchRoutes(place, crew, effort, tell);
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
  const line = lineFlights(place);
  const ghosts = await flyGhosts(crew, found, effort);
  return {
    place,
    boosts: place.ship.startCharges,
    obvious: { perfect: rowOf('O', best.finish), steady: rowOf('O', steadyObvious!) },
    perfect,
    steady,
    line: line?.[(line.length - 1) / 2] ?? null,
    ghosts,
    checks: [
      ...(await notObvious(found, best, crew, effort)),
      neverQuiet(place, found),
      ...keepsSpeed(found, line),
      ...(await twoClocks(found, ghosts, crew, effort)),
    ],
  };
}

const check = (id: string, asks: string, isGood: boolean, says: string): Check => ({
  id,
  asks,
  verdict: isGood ? 'pass' : 'fail',
  says,
});

/** N2: the best way through is not the obvious one. */
async function notObvious(
  found: Found,
  obvious: Record<Clock, Tried>,
  crew: Crew,
  effort: Effort,
): Promise<Check[]> {
  const T = TUNING;
  const checks: Check[] = [];
  const top = Object.fromEntries(
    CLOCKS.map((c) => [c, found.perfect[c].slice(0, T.looseRoutes)]),
  ) as Record<Clock, Tried[]>;
  const jobs = CLOCKS.flatMap((clock) =>
    top[clock].map(
      ({ plan }, i): Job => ({
        kind: 'climb',
        plan,
        clock,
        tries: effort.steadyTries,
        seed: i,
        who: 'loose',
        isBound: true,
      }),
    ),
  );
  const loose = (await crew(jobs)).flat();
  for (const clock of CLOCKS) {
    const on = `on the ${clockName[clock]}`;
    const [first] = found.perfect[clock];
    if (!first) {
      checks.push(check('N2', `Is there a way through at all, ${on}?`, false, 'none was found'));
      continue;
    }
    const least = score(clock, first);
    const plain = score(clock, obvious[clock]);
    const gain = 1 - least / plain;
    checks.push(
      check(
        'N2a',
        `Does the best route beat the obvious one by ${bar(T.beatsObvious)}, ${on}?`,
        gain >= T.beatsObvious,
        `${secs(least)} against ${secs(plain)}, ${percent(gain)} quicker`,
      ),
    );
    const near = found.perfect[clock].filter((t) => score(clock, t) <= least * (1 + T.close));
    const next = found.perfect[clock][T.closeRoutes - 1];
    checks.push(
      check(
        'N2b',
        `Are there ${T.closeRoutes} routes within ${bar(T.close)} of the best, ${on}?`,
        near.length >= T.closeRoutes,
        `${near.length} found${next ? `, and the third best is ${percent(score(clock, next) / least - 1)} behind the best` : ''}`,
      ),
    );
    const [calm] = found.steady[clock];
    checks.push(
      check(
        'N2c',
        `Is the steady pilot's best route another one than the perfect pilot's, ${on}?`,
        calm !== undefined && !isSameRoute(calm.shape, first.shape),
        calm
          ? `perfect: ${describe(first)}. Steady: ${describe(calm)}. ${apart(first, calm)}`
          : 'the steady pilot never arrives',
      ),
    );
    const from = clock === 'finish' ? 0 : top.finish.length;
    const flown = loose
      .slice(from, from + top[clock].length)
      .map((t, i) => ({ i, seconds: score(clock, t) }))
      .sort((a, b) => a.seconds - b.seconds);
    const own = flown.find((f) => f.i === 0)!.seconds;
    const winner = flown[0]!;
    const isLost = loose[from]!.flights.some((f) => !f.arrived);
    checks.push(
      check(
        'N2d',
        `Does the best route still win when it is flown a little late and a little wide, ${on}?`,
        winner.i === 0,
        winner.i === 0
          ? `${secs(own)}, and the next best ${flown[1] ? secs(flown[1].seconds) : 'is far behind'}`
          : `it ${isLost ? 'does not always arrive' : `takes ${secs(own)}`}, and ${describe(top[clock][winner.i]!)} takes ${secs(winner.seconds)}`,
      ),
    );
  }
  return checks;
}

/** Z4, the four-second rule: always something to do, on the computer's line and on the three best routes. */
function neverQuiet(place: Place, found: Found): Check {
  const line = linePilotOf(place);
  const flights: [string, Quiet][] = found.perfect.finish
    .slice(0, 3)
    .map((t) => [describe(t), quietest(place, routePilot(place, t.plan))]);
  if (line) flights.unshift(["the computer's line", quietest(place, line())]);
  const says = flights.map(([name, { from, to, heights, isBefore }]) => {
    const where = isBefore ? 'on the way in' : 'once past the star';
    const [a, b] = heights.map((h) => h.toFixed(0));
    return `${name}: ${secs(to - from)}, ${where}, from ${secs(from)} to ${secs(to)}, ${a} to ${b} cu from the star`;
  });
  return check(
    'Z4',
    `Is there never more than ${TUNING.quiet} s with nothing to do, on the computer's line and the three best routes?`,
    flights.length > 0 && flights.every(([, q]) => q.to - q.from <= TUNING.quiet),
    says.join('. '),
  );
}

/** Somebody who only follows the computer's line. Null when the map has none. */
function linePilotOf({ track: { guide } }: Place): (() => momentum.Pilot) | null {
  if (!guide) return null;
  const { speed, delay, room } = TUNING.line;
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
  const asks =
    "Does a pilot who never stalls or brakes reach the open gate on the computer's line?";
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

/** The steady pilot's best plan for the ship's clock, made quicker as long as it stays nearly the best there. */
async function nearlyBest(best: Tried, crew: Crew, effort: Effort): Promise<Row[]> {
  const { flat, flatClimbs } = TUNING;
  const climbs = Array.from(
    { length: flatClimbs },
    (_, i): Job => ({
      kind: 'climb',
      plan: best.plan,
      clock: 'finish',
      tries: effort.steadyTries,
      seed: effort.seed + i,
      who: 'steady',
      isBound: false,
      within: score('ship', best) + flat,
    }),
  );
  const plans = (await crew(climbs)).flat().map((t) => t.plan);
  const flown = await crew(
    inBatches(plans, (some) => ({ kind: 'steady', plans: some, starts: 'all' })),
  );
  return flown
    .flat()
    .map((t) => rowOf('', t))
    .filter((r) => r.arrived === 1);
}

/** C4: the two clocks ask for different flights. */
export async function twoClocks(
  found: Found,
  ghosts: Report['ghosts'],
  crew: Crew,
  effort: Effort,
): Promise<Check[]> {
  const T = TUNING;
  const checks: Check[] = [];
  const [quick] = found.perfect.finish;
  const [young] = found.perfect.ship;
  if (quick && young) {
    const [a, b] = [quick.flights[0]!, young.flights[0]!];
    const slower = b.seconds / a.seconds - 1;
    const older = CROSSINGS.map((ly) => secondsOn('ship', a, ly) / secondsOn('ship', b, ly) - 1);
    const isOther = !isSameRoute(quick.shape, young.shape);
    const isApart = Math.min(slower, ...older) >= T.otherClock;
    checks.push(
      check(
        'C4a',
        `Do the two clocks have different best routes, each ${bar(T.otherClock)} worse on the other clock?`,
        isOther && isApart,
        `finish: ${describe(quick)}. Ship: ${describe(young)}${isOther ? '' : ', which is the same route'}. The ship's best is ${percent(slower)} slower on the finish clock. The finish clock's best is ${older.map((o, i) => `${percent(o)} (${CROSSINGS[i]} light-years)`).join(', ')} slower on the ship's`,
      ),
    );
  }
  const steady = found.steady.finish.concat(found.steady.ship);
  const rows = steady.map((t) => rowOf('', t)).filter((r) => r.arrived === 1);
  const soon = rows
    .filter((r) => r.charge < T.justOpen)
    .sort((x, y) => x.both.finish - y.both.finish)[0];
  const long = rows.sort((x, y) => x.both.ship - y.both.ship)[0];
  const asks = `Does staying to charge win the steady pilot ${T.leaveSeconds} s on the ship's clock, and cost ${bar(T.leaveShare)} on the finish clock, against leaving as the gate opens?`;
  if (soon && long) {
    const costs = long.both.finish - soon.both.finish;
    const wins = soon.both.ship - long.both.ship;
    const share = costs / soon.both.finish;
    const rate =
      costs > 0 ? `, or ${((long.charge - soon.charge) / costs).toFixed(2)} a second` : '';
    const flat = [...rows, ...(await nearlyBest(long.tried, crew, effort))]
      .filter((r) => r.both.ship <= long.both.ship + T.flat)
      .reduce((x, y) => (y.both.finish < x.both.finish ? y : x));
    checks.push(
      check(
        'C4b',
        asks,
        wins >= T.leaveSeconds && share >= T.leaveShare,
        `leaving with ${long.charge.toFixed(2)} (${long.name}) instead of ${soon.charge.toFixed(2)} (${soon.name}) wins ${secs(wins)} on the ship's clock, ${percent(wins / long.both.ship)}, and costs ${secs(costs)} on the finish clock, ${percent(share)}. The charge gained between the two is ${(long.charge - soon.charge).toFixed(2)}${rate}. The quickest run within ${T.flat} s of the best on the ship's clock leaves with ${flat.charge.toFixed(2)} (${flat.name}): ${secs(flat.both.finish)} and ${secs(flat.both.ship)}, against ${secs(long.both.finish)} and ${secs(long.both.ship)}`,
      ),
    );
  } else checks.push(check('C4b', asks, false, 'no steady route leaves as soon as the gate opens'));
  const isBetween = ghosts.map((g) => g.best > T.aboveMark && g.best < g.most);
  checks.push(
    check(
      'C4c',
      "For each of the four ghosts, is the best charge on the ship's clock above 1 and below the most it can gather?",
      ghosts.length === Object.keys(GHOSTS).length && isBetween.every(Boolean),
      ghosts.map((g) => `${g.name} ${g.best.toFixed(1)} of ${g.most.toFixed(1)}`).join(', '),
    ),
  );
  return checks;
}
