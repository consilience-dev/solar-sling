import type { momentum } from '@/sim';
import { CROSSINGS } from './clocks';
import { ladderText } from './depth';
import { fastChecks } from './fast';
import { nameOfSide } from './fly';
import { length, minus } from './maths';
import { type Check, quietText, type Report, type Row } from './report';
import { clockName, secs, together } from './runs';
import type { Clock } from './search';
import { surpriseChecks } from './surprise';
import type { Arrival, Place, Star } from './track';
import { clockChecks } from './two-clocks';
import { turnsOf, twoStarChecks } from './two-stars';

/** A report as text, and its map as a picture. Both come out the same, letter for letter, for the same report. */

type Point = momentum.FlightPickup;
type Axis = 'x' | 'y' | 'z';

const TUNING = {
  /** Pixels of the picture across, between its parts and above each. */
  width: 1200,
  gap: 24,
  head: 34,
  top: 112,
  /** The close views reach so many radii of the star to each side. */
  close: 3.2,
  /** Their share of the width. */
  side: 0.34,
  room: 220,
  colours: {
    back: '#0a0c1c',
    panel: '#11142b',
    text: '#eceffa',
    faint: '#a3abc8',
    rock: '#3a4270',
    star: '#dfe9ff',
    gas: '#1d2850',
    other: '#7d86a8',
    /** For the quickest route on each clock, and the steady pilot's. */
    best: ['#338ced', '#e76624', '#00a888'],
  },
  /** How far apart two names stand at least, px. */
  apart: 17,
};

const n = (x: number): string => (Math.round(x * 10) / 10).toString();
const plain = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

interface View {
  title: string;
  /** What goes right and what goes down, and whether down is up. */
  across: Axis;
  down: Axis;
  flips: boolean;
  from: Record<Axis, [number, number]>;
  /** The star that it looks at from near by, if it does. */
  star?: Star;
  x: number;
  y: number;
  width: number;
}

/** A route that has a colour and a name in the picture. */
interface Mark {
  letter: string;
  path: Point[];
  colour: string;
  text: string;
}

interface Paths {
  marked: Mark[];
  others: Point[][];
  obvious: Point[];
  line: Point[] | undefined;
}

/** The flight from the middle of the starts speaks for a steady pilot. */
const pathOf = ({ tried: { flights } }: Row): Point[] => flights[flights.length >> 1]!.path;

const LEGEND_ROW = 22;

function marksOf({ perfect, steady }: Report): Mark[] {
  const best = (rows: Row[], clock: Clock): Row | undefined =>
    rows.reduce<Row | undefined>(
      (a, b) => (a && a.both[clock] <= b.both[clock] ? a : b),
      undefined,
    );
  const [quick, young, calm] = [
    best(perfect, 'finish'),
    best(perfect, 'ship'),
    best(steady, 'finish'),
  ];
  const colours = TUNING.colours.best;
  const marks: Mark[] = [];
  const mark = (r: Row | undefined, says: string): void => {
    if (!r) return;
    const text = `${r.letter}, ${says}: ${r.name}`;
    marks.push({ letter: r.letter, path: pathOf(r), colour: colours[marks.length]!, text });
  };
  mark(quick, quick === young ? 'quickest on both clocks' : 'quickest on the finish clock');
  if (young !== quick) mark(young, "quickest on the ship's clock");
  mark(calm, "the steady pilot's quickest");
  return marks;
}

/** From above the ship's right is down the page when it flies to the right. */
export function drawMap(report: Report): string {
  const { place, perfect, obvious } = report;
  const { width, gap, head, close, side, room, colours } = TUNING;
  // One line for each road: the names of two would not fit beside one another.
  const marked = marksOf(report);
  const top = TUNING.top + LEGEND_ROW * Math.max(0, marked.length - 2);
  const { stars, track } = place;
  const axes = { x: 0, y: 1, z: 2 } as const;
  const range = (axis: Axis): [number, number] => {
    const all = [
      0,
      ...stars.flatMap(({ middle, radius }) =>
        [-radius, radius].map((r) => middle[axes[axis]] + r),
      ),
      track.destination[axis],
      ...perfect.slice(0, 3).flatMap((r) => r.tried.flights[0]!.path.map((p) => p[axis])),
    ];
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  const near = ({ middle, radius }: Star): Record<Axis, [number, number]> => {
    const span = (axis: Axis): [number, number] => [
      middle[axes[axis]] - close * radius,
      middle[axes[axis]] + close * radius,
    ];
    return { x: span('x'), y: span('y'), z: span('z') };
  };
  const wide = { x: range('x'), y: range('y'), z: range('z') };
  const whole = width - 2 * gap;
  const small = (whole - gap) * side;
  const high = (v: View): number =>
    ((v.from[v.down][1] - v.from[v.down][0]) * v.width) /
    (v.from[v.across][1] - v.from[v.across][0]);
  const above: View = {
    title: 'From above: the ship comes in from the left',
    across: 'z',
    down: 'x',
    flips: false,
    from: wide,
    x: gap,
    y: top + head,
    width: whole - gap - small,
  };
  const beside = { ...above, x: width - gap - small, width: small };
  const lower = above.y + small + gap + head;
  const [first, second] = stars as [Star, ...Star[]];
  // The side of one star, or a second star.
  const views: View[] = [
    above,
    {
      ...beside,
      from: near(first),
      star: first,
      title: `At ${first.name || 'the star'}, from above`,
    },
    second
      ? {
          ...beside,
          from: near(second),
          star: second,
          title: `At ${second.name}, from above`,
          y: lower,
        }
      : {
          ...beside,
          from: near(first),
          star: first,
          title: 'At the star, from the side',
          down: 'y',
          flips: true,
          y: lower,
        },
  ];
  const height = gap + Math.max(...views.map((v) => v.y + high(v)));
  const legend = marked.map(({ colour, text }, i) => {
    const y = 58 + LEGEND_ROW * i;
    return (
      `<rect x="${gap}" y="${y}" width="22" height="5" rx="2" fill="${colour}"/>` +
      `<text x="${gap + 30}" y="${y + 7}" fill="${colours.text}">${plain(text)}</text>`
    );
  });
  const others = perfect
    .filter((r) => !marked.some((m) => m.letter === r.letter))
    .map((r) => r.tried.flights[0]!.path);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${n(height)}" width="${width}" height="${n(height)}" font-family="system-ui, sans-serif" font-size="14">`,
    `<rect width="100%" height="100%" fill="${colours.back}"/>`,
    `<text x="${gap}" y="32" font-size="20" font-weight="600" fill="${colours.text}">Routes through ${plain(track.id)}, version ${track.version}</text>`,
    ...legend,
    `<text x="${gap}" y="${top - 6}" fill="${colours.faint}">Thin grey: other routes. Dashed white: the obvious way.${report.line ? " Dotted: the computer's line." : ''}</text>`,
    ...views.map((v, i) =>
      drawView(
        v,
        high(v),
        i,
        { marked, others, obvious: pathOf(obvious.perfect), line: report.line?.path },
        place,
      ),
    ),
    '</svg>',
    '',
  ].join('\n');
}

function drawView(
  v: View,
  high: number,
  index: number,
  { marked, others, obvious, line }: Paths,
  { stars, track }: Place,
): string {
  const { colours, apart } = TUNING;
  const [x0, x1] = v.from[v.across];
  const [y0, y1] = v.from[v.down];
  const scale = v.width / (x1 - x0);
  const at = (p: Point): [number, number] => [
    v.x + (p[v.across] - x0) * scale,
    v.y + (v.flips ? y1 - p[v.down] : p[v.down] - y0) * scale,
  ];
  const ball = (p: Point, radius: number, style: string): string => {
    const [x, y] = at(p);
    return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(radius * scale)}" ${style}/>`;
  };
  const way = (path: readonly Point[], style: string): string =>
    `<polyline points="${path.map((p) => at(p).map(n).join(',')).join(' ')}" fill="none" stroke-linejoin="round" ${style}/>`;
  const gas = (track.mist ?? []).flatMap(({ tube, disc }) => {
    const style = `stroke="${colours.gas}" stroke-linecap="round" stroke-width="${n(2 * (tube?.radius ?? 0) * scale)}"`;
    if (tube) return [way(tube.line, style)];
    // Seen from above a tilted disc is nearly round, and from the side it is left out.
    return disc && v.down === 'x' ? [ball(disc, disc.outer, `fill="${colours.gas}"`)] : [];
  });
  const rocks = track.rocks
    .filter((r) => r.shove === undefined)
    .map((r) => ball(r, r.radius, `fill="${colours.rock}"`));
  const walls = (track.surfaces ?? [])
    .filter((s) => Math.abs(s.y - stars[0]!.middle[1]) < s.width / 2)
    .map((s) => {
      const [a, b] = [-1, 1].map((k) => ({
        x: s.x + (s.along[0] * s.length * k) / 2,
        y: s.y + (s.along[1] * s.length * k) / 2,
        z: s.z + (s.along[2] * s.length * k) / 2,
      }));
      return way([a!, b!], `stroke="${colours.other}" stroke-width="3"`);
    });
  const routes = [
    ...others.map((path) => way(path, `stroke="${colours.other}" stroke-width="1"`)),
    ...marked.map(({ path, colour }) => way(path, `stroke="${colour}" stroke-width="2.5"`)),
  ];
  // The letters stand in the close views, beside where each passes nearest to the star.
  const taken: [number, number][] = [];
  const names = marked.flatMap(({ path, letter }) => {
    const over = ({ middle, radius }: Star, { x, y, z }: Point): number =>
      length(minus([x, y, z], middle)) - radius;
    const nearest = (star: Star): Point =>
      path.reduce((a, b) => (over(star, b) < over(star, a) ? b : a));
    // In the view of the star that it goes nearest to.
    const [own] = [...stars].sort((a, b) => over(a, nearest(a)) - over(b, nearest(b)));
    if (!own || v.star !== own) return [];
    const [x, y] = at(nearest(own));
    let down = y;
    while (taken.some(([a, b]) => Math.abs(a - x) < 2 * apart && Math.abs(b - down) < apart))
      down += apart;
    taken.push([x, down]);
    return [
      `<circle cx="${n(x)}" cy="${n(y)}" r="4.5" fill="${colours.text}" stroke="${colours.back}" stroke-width="2"/>` +
        `<text x="${n(x + 10)}" y="${n(down + 5)}" font-weight="600" fill="${colours.text}" stroke="${colours.back}" stroke-width="4" paint-order="stroke">${letter}</text>`,
    ];
  });
  const gate = track.destination;
  const [gx, gy] = at(gate);
  const [sx, sy] = at({ x: 0, y: 0, z: 0 });
  const label = (x: number, y: number, text: string): string =>
    `<text x="${n(x)}" y="${n(y)}" fill="${colours.text}" text-anchor="middle">${text}</text>`;
  const ends =
    index === 0
      ? [
          ball(gate, gate.radius, `fill="none" stroke="${colours.text}" stroke-width="2"`),
          label(gx, gy - gate.radius * scale - 8, 'Gate'),
          `<circle cx="${n(sx)}" cy="${n(sy)}" r="4" fill="${colours.text}"/>`,
          label(sx, sy - 12, 'Start'),
        ]
      : [];
  return [
    `<text x="${n(v.x)}" y="${n(v.y - 12)}" fill="${colours.text}" font-weight="600">${v.title}</text>`,
    `<clipPath id="view${index}"><rect x="${n(v.x)}" y="${n(v.y)}" width="${n(v.width)}" height="${n(high)}" rx="6"/></clipPath>`,
    `<g clip-path="url(#view${index})">`,
    `<rect x="${n(v.x)}" y="${n(v.y)}" width="${n(v.width)}" height="${n(high)}" fill="${colours.panel}"/>`,
    ...gas,
    ...rocks,
    ...walls,
    ...stars.map(({ middle: [x, y, z], radius }) =>
      ball({ x, y, z }, radius, `fill="${colours.star}"`),
    ),
    ...(line
      ? [
          way(
            line,
            `stroke="${colours.faint}" stroke-width="2" stroke-dasharray="1 7" stroke-linecap="round"`,
          ),
        ]
      : []),
    way(obvious, `stroke="${colours.text}" stroke-width="1.8" stroke-dasharray="8 6"`),
    ...routes,
    ...ends,
    ...names,
    '</g>',
  ].join('\n');
}

const HEAD =
  "| | Way past the star | Flying | Charge | Crossing aboard | Finish clock | Ship's clock | Hits | Fuel left | Arrives |\n|---|---|---|---|---|---|---|---|---|---|";

/** Where the pilot set the mark to arrive at, seen from the ship as it comes in: so far beside the star's middle. */
function markText({ tried }: Row, arrival: Arrival | undefined): string {
  const { mark } = tried.plan;
  if (!mark || !arrival) return '';
  const [right, up] = mark.map((share) => Math.round(share * arrival.radius)) as [number, number];
  return `, arrives ${Math.abs(right)} cu ${right < 0 ? 'left' : 'right'} and ${Math.abs(up)} cu ${up < 0 ? 'down' : 'up'}`;
}

const rowText = (r: Row, arrival: Arrival | undefined, name = r.name): string =>
  `| ${r.letter} | ${name}${markText(r, arrival)} | ${r.seconds.toFixed(2)} s | ${r.charge.toFixed(2)} | ${r.aboard.toFixed(2)} s | ${r.both.finish.toFixed(2)} s | ${r.both.ship.toFixed(2)} s | ${r.hits.toFixed(1)} | ${r.fuel.toFixed(0)} | ${Math.round(100 * r.arrived)}% |`;

const twiceText = ({ clock, behind, row }: Report['twice'][number]): string =>
  `the best road close past both stars on the ${clockName[clock]}, ${behind > 0 ? `${secs(behind)} behind` : 'and the best of all'}: ${row.name}`;

const bestText = ({ clock, row, quiet }: Report['best'][number]): string => {
  const { shape } = row.tried;
  const turns = shape.past.length > 0 ? ` It turns ${turnsOf(shape)}.` : '';
  return `- The ${clockName[clock]}: ${secs(row.both[clock])}, ${row.name}. Nothing to do for ${quietText(quiet)}.${turns}`;
};

const waysOf = (rows: Row[]): string =>
  ['in front', 'over', 'behind', 'under']
    .filter((side) => rows.some((r) => nameOfSide(r.tried.shape.side) === side))
    .join(', ');

/** What is not held is marked, for a fail there asks nothing of the map. */
const verdictText = ({ verdict, isHeld }: Check): string =>
  `${verdict.toUpperCase()}${isHeld === false ? ', not held' : ''}`;

const checkText = (c: Check): string => `| ${c.id} | ${verdictText(c)} | ${c.asks} | ${c.says} |`;

/** The report in Markdown. `picture` is the file of its map. */
export function writeReport(report: Report, picture: string, rules: number): string {
  const { place, perfect, steady, twice, best, rungs, obvious, checks, boosts } = report;
  const { id, version, arrival } = place.track;
  const held = checks.filter((c) => c.isHeld !== false);
  const missed = held.filter((c) => c.verdict === 'fail');
  const about = (names: string[]): Check[] =>
    checks.filter((c) => names.some((k) => c.id.startsWith(k)));
  const table = (all: Check[]): string =>
    `| | | Question | Measured |\n|---|---|---|---|\n${all.map(checkText).join('\n')}`;
  return `# Route report: ${id}, version ${version}

Flown with flight rules version ${rules}, the ship with the sling and no keel, ${boosts === 0 ? 'without boosts' : `and its ${boosts} boosts`}. Written by \`npm run route-report\`, which gives the same report every time.

**${missed.length === 0 ? 'Every check that is held passes.' : `${missed.length} of the ${held.length} checks that are held fail: ${[...new Set(missed.map((c) => c.id))].join(', ')}.`}** The searching pilot went past the star these ways: ${waysOf(perfect)}.

![The map with the routes](${picture})

## 1. The routes

The perfect pilot, one flight each. The crossing is ${CROSSINGS[0]} light-years. "In front" is the inside of the bend from the start to the gate, and "behind" is round the far side of the star.${arrival ? ` A pilot chooses where to arrive, ${arrival.least ? `${arrival.least} to ${arrival.radius} cu` : `up to ${arrival.radius} cu`} from the line through the star's middle, and the table says where as the incoming ship sees it. The obvious way starts where the map does.` : ''}

${HEAD}
${perfect.map((r) => rowText(r, arrival)).join('\n')}
${[...twice.map((t) => rowText(t.row, arrival, twiceText(t))), rowText(obvious.perfect, arrival, `the obvious way: ${obvious.perfect.name}`)].join('\n')}

The best road of each clock, the longest stretch with nothing to do on it${best.some((b) => b.row.tried.shape.past.length > 0) ? ', and how far it turns near each star' : ''}:

${best.map(bestText).join('\n')}

The steady pilot, a quarter of a second late and three degrees off, the mean of 25 flights from up to 40 cu beside the start.

${HEAD}
${steady.map((r) => rowText(r, arrival)).join('\n')}
${rowText(obvious.steady, arrival, 'the obvious way')}

## 2. Is the best way obvious?

${table(about(['N2', 'Z18']))}

## 3. Is there always something to do, and does a pilot keep the speed?

A pilot has nothing to do while the nose holds its course, with no sling and no brake, no light that counts, and nothing within 300 cu.

${table(about(['Z4', 'Z16', 'Z17', 'K3']))}

## 4. Do the two clocks ask for different flights?

These are judged on every run found, after a hunt for runs that are nearly the best on both clocks.

${table(about(['C4', 'C5', 'Z13', 'Z24']))}

What it is worth to fly deep into the light: the best leg, which is the ship's clock with a crossing of ${CROSSINGS[0]} light-years, for a ship that never comes nearer to the middle of the star than so many of its radii, and grazes no other.

${ladderText(rungs)}

Each ghost at its best on the ship's clock:

| Ghost | Charge | Most it gathered | Flying | Ship's clock |
|---|---|---|---|---|
${report.ghosts.map((g) => `| ${g.name} | ${g.best.toFixed(2)} | ${g.most.toFixed(2)} | ${g.flying.toFixed(2)} s | ${g.ship.toFixed(2)} s |`).join('\n')}

## 5. How to read this

- The search is not exhaustive. It can miss a quicker way, and it never invents one: every flight here was flown by the game's own flight model with the ship's own controls. Run it with another \`--seed\` to see how sure a close call is.
- Two flights are one route when they pass the star within 40 degrees of each other, at nearly the same height and speed, and go round it nearly as far.
- The obvious way goes straight to the star at the best speed for it, round the near side at the entry speed until charged, and flat out to the gate.
`;
}

/** Whether each check passes in most of several searches of one map, for a page of its own. */
export function writeRuling(reports: readonly Report[], seeds: readonly number[]): string {
  const [{ place, checks }] = reports as [Report];
  const row = (c: Check, passes: string): string =>
    `| ${c.id} | ${verdictText(c)} | ${passes} | ${c.asks} | ${c.says} |`;
  // One missed run can turn a fail into a pass, so these look at what all the searches found.
  const runs = together(reports.map((r) => r.runs));
  const once = [
    ...surpriseChecks(runs),
    ...clockChecks(runs),
    ...twoStarChecks(runs),
    ...fastChecks(runs),
  ];
  const rows = checks
    .filter(({ id }) => once.every((c) => c.id !== id))
    .map(({ id, asks, isHeld }) => {
      const all = reports.map((r) => r.checks.find((c) => c.asks === asks));
      const passes = all.filter((c) => c?.verdict === 'pass').length;
      const isMeasured = all.some((c) => c && c.verdict !== 'not measured');
      const verdict = isMeasured ? (2 * passes > all.length ? 'pass' : 'fail') : 'not measured';
      const says = all.map((c) => c?.says ?? 'no answer').join(' // ');
      return row({ id, asks, isHeld, verdict, says }, `${passes} of ${all.length}`);
    });
  return `# Ruling on ${place.track.id}, version ${place.track.version}

${reports.length} searches with other dice (seeds ${seeds.join(', ')}). A check passes when it passes in more than half of them. ${[...new Set(once.map((c) => c.id))].join(', ')} are judged once, on the runs of all searches together.

| | | Passes | Question | Measured, one search after the other |
|---|---|---|---|---|
${[...rows, ...once.map((c) => row(c, 'all runs'))].join('\n')}
`;
}
