import { mean } from './maths';
import { routePilot } from './pilot';
import { watch } from './quiet';
import { type Check, describe } from './report';
import { bar, clockName, NO_GRAZE, percent, secs } from './runs';
import { CLOCKS, type Clock, type Found, STEADY, type Tried } from './search';
import type { Place } from './track';

/** Bars of FB4 on how a good road feels: it points ahead once it is past its star, and it keeps its speed. */
const TUNING = {
  /** Z16: how far the nose may be off the way in a burn after the light, and how long, degrees and s. */
  aside: { degrees: 30, seconds: 1 },
  /** K3b: a road brakes for less of its time than this. */
  braking: 0.2,
  /** The best routes that are also printed. */
  rows: 3,
};

/** Roads that a check looks at together. */
interface Roads {
  /** For the question: 'the perfect pilot's best road on the finish clock'. */
  whose: string;
  isHeld: boolean;
  isSteady: boolean;
  roads: readonly Tried[];
}

const clocks = (routes: Record<Clock, Tried[]>, who: string, isHeld: boolean): Roads[] =>
  CLOCKS.map((clock) => ({
    whose: `the ${who} pilot's best road on the ${clockName[clock]}`,
    isHeld,
    isSteady: who === 'steady',
    roads: routes[clock].slice(0, 1),
  }));

/**
 * Z16 and K3b. They are held on the perfect pilot's best road of each clock. For the steady pilot's best roads and the three
 * best routes on the finish clock they are there to read.
 */
export function mannersChecks(place: Place, found: Found, clear: readonly Tried[]): Check[] {
  const three = (roads: readonly Tried[], where = ''): Roads => ({
    whose: `each of the ${TUNING.rows} best routes on the finish clock${where}`,
    isHeld: false,
    isSteady: false,
    roads: roads.slice(0, TUNING.rows),
  });
  const all = [
    ...clocks(found.perfect, 'perfect', true),
    ...clocks(found.steady, 'steady', false),
    three(found.perfect.finish),
  ];
  return [
    ...[...all, three(clear, `, ${NO_GRAZE},`)].map((r) => pointsAhead(place, r)),
    ...all.map(keepsSpeed),
  ];
}

function pointsAhead(place: Place, { whose, isHeld, isSteady, roads }: Roads): Check {
  const { seconds, degrees } = TUNING.aside;
  const seen = roads.map((t) => {
    // For the steady pilot it is the flight from the middle of the starts.
    const pilot = routePilot(place, t.plan, isSteady ? STEADY : undefined);
    const { aside, star } = watch(place, pilot, degrees, t.plan.mark);
    return { name: describe(t), from: star ? `, from where it leaves ${star}` : '', ...aside };
  });
  return {
    id: 'Z16',
    asks: `After the bright light, does ${whose} never burn for more than ${seconds} s with the nose more than ${degrees} degrees off the way that the ship flies?`,
    isHeld,
    verdict: seen.length > 0 && seen.every((w) => w.seconds <= seconds) ? 'pass' : 'fail',
    says:
      seen
        .map(
          (w) => `${w.name}: ${secs(w.seconds)}${w.from}, and ${w.most.toFixed(0)} degrees at most`,
        )
        .join('. ') || 'none arrives',
  };
}

function keepsSpeed({ whose, isHeld, roads }: Roads): Check {
  const seen = roads.map((t) => ({
    name: describe(t),
    braking: mean(t.flights.map((f) => f.braking)),
    slowing: mean(t.flights.map((f) => f.slowing)),
  }));
  return {
    id: 'K3b',
    asks: `Does ${whose} brake for less than ${bar(TUNING.braking)} of the time?`,
    isHeld,
    verdict: seen.length > 0 && seen.every((f) => f.braking < TUNING.braking) ? 'pass' : 'fail',
    says:
      seen
        .map(
          (f) =>
            `${f.name}: ${percent(f.braking)}. Its speed falls for ${percent(f.slowing)}, also by the star's pull on the way out, the sling's line, gas and hits`,
        )
        .join('. ') || 'none arrives',
  };
}
