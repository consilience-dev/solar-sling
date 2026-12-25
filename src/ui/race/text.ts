import type { FlightData, LightSpeed, Notice, ResultData, Rival } from './model';

const MINUS = '−';

/** Whole percent up to 98, then as many nines as it takes, and never 100. */
export function percent(share: number): string {
  const p = 100 * Math.max(0, share);
  if (p < 98.5) return `${Math.round(p)}%`;
  let digits = 0;
  // Two figures of what is missing: 0.5 stays 99.5, 0.05 stays 99.95.
  for (let left = 100 - p; left < 1 && digits < 8; left *= 10) digits++;
  const scale = 10 ** digits;
  return `${Number((Math.floor(p * scale + 1e-6) / scale).toFixed(digits))}%`;
}

export const lightText = (share: number): string => `${percent(share)} of light speed`;

/** Two decimals under 10, one under 100, whole numbers above. */
export function yearsText(years: number): string {
  if (years < 9.995) return years.toFixed(2);
  return years < 99.95 ? years.toFixed(1) : years.toFixed(0);
}

const rangeText = (from: string, to: string): string => (from === to ? from : `${from} to ${to}`);

/** From the start of the race to its end. What reads the same at both is said once. */
export const lightRange = (from: LightSpeed, to: LightSpeed): string[] => [
  `${rangeText(percent(from.share), percent(to.share))} of light speed`,
  `${rangeText(yearsText(from.yearsPerYear), yearsText(to.yearsPerYear))} light-years per ship year`,
];

/** The clock during the flight: tenths, and minutes only once there is one. */
export function clockText(seconds: number): string {
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const minutes = Math.floor(tenths / 600);
  const rest = ((tenths % 600) / 10).toFixed(1);
  return minutes > 0 ? `${minutes}:${rest.padStart(4, '0')}` : rest;
}

/**
 * Below the mark of a gate that asks for 1 the share of it, and above it how many times that. Where a gate asks for more the
 * unit stays the same, so there it says how much of what.
 */
export function chargeText(level: number, asks = 1): string {
  if (level < asks && asks !== 1)
    return `${(Math.floor(level * 10 + 1e-9) / 10).toFixed(1)} of ${asks.toFixed(1)}`;
  if (level < 1) return `${Math.floor(100 * Math.max(0, level) + 1e-9)}%`;
  return `×${(Math.floor(level * 10 + 1e-9) / 10).toFixed(1)}`;
}

/** What holding on to a star uses up of the charge, a second. */
export function takesText(share: number): string {
  return share > 0 ? `star takes ${Math.max(1, Math.round(100 * share))}%/s` : '';
}

export function gapText(seconds: number): string {
  const size = Math.abs(seconds).toFixed(1);
  if (size === '0.0') return '0.0 s';
  return `${seconds < 0 ? MINUS : '+'}${size} s`;
}

/** The crossing ahead, in words. */
export interface CrossingText {
  what: string;
  seconds: string;
  /** What the light saves now. Empty in the dark. */
  rate: string;
  /** Whether a second in this light saves more than a second of the crossing. */
  tone: string;
  /** Two with the same key read the same. */
  key: string;
}

/** Less than this reads as nothing, s. */
const LEAST_SAVED = 0.1;

function rateText(rate: number | null): string {
  if (rate === null) return '';
  if (rate < LEAST_SAVED) return 'More light saves nothing now';
  return `Each second in this light saves ${rate.toFixed(1)} s`;
}

export function crossingText({
  seconds,
  rate,
}: Readonly<NonNullable<FlightData['crossing']>>): CrossingText {
  const isShut = seconds === null;
  const what = isShut ? 'The gate to the next star is shut' : 'Crossing to the next star:';
  const text = {
    what,
    seconds: isShut ? '' : `${seconds.toFixed(1)} s`,
    rate: rateText(rate),
    tone: rate === null ? '' : rate > 1 ? 'pays' : 'costs',
  };
  return { ...text, key: Object.values(text).join() };
}

/** What a system's time is made of. The two parts add up to it as they are written, to the tenth. */
export function partsText({ seconds }: Pick<ResultData, 'seconds'>, gate: number): string {
  const tenths = (s: number): number => Math.floor(s * 10 + 1e-6);
  const crossing = (tenths(seconds) - tenths(gate)) / 10;
  return `gate ${clockText(gate)} + crossing ${clockText(crossing)} s`;
}

/** Its colour. A gap that reads as nothing has none. */
export function gapTone(seconds: number): string {
  if (gapText(seconds) === '0.0 s') return '';
  return seconds > 0 ? 'race-behind' : 'race-ahead';
}

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export const hitsText = (hits: number): string => (hits === 0 ? 'No hits' : count(hits, 'hit'));

/** What going back has just cost, beside the clock. */
export const addedText = (seconds: number): string => `+${Number(seconds.toFixed(1))} s`;

export const returnsText = (returns: number): string => count(returns, 'return');

const NOTICES: Record<Exclude<Notice['kind'], 'camera' | 'note' | 'split'>, string> = {
  ring: 'Ring',
  missed: 'Ring missed',
  hit: 'Hit',
  charge: 'Dodge is back',
  empty: 'Tank empty: reserve thrust',
  gasIn: 'In the gas',
  gasOut: 'Out of the gas',
};

export function noticeText(notice: Notice): string {
  if (notice.kind === 'note') return notice.text;
  if (notice.kind === 'split') return notice.name;
  return notice.kind === 'camera' ? notice.name : NOTICES[notice.kind];
}

const TITLES: Record<ResultData['outcome'], string> = {
  arrived: 'You arrived',
  wrecked: 'Wrecked',
};

/** Where a ship cannot be wrecked, its hits are the first thing that the result says. */
export function titleOf({ outcome, isSafe, hits, returns = 0 }: ResultData): string {
  if (outcome === 'wrecked' || !isSafe) return TITLES[outcome];
  if (hits === 0) return returns === 0 ? 'A clean flight' : TITLES.arrived;
  return `You arrived with ${count(hits, 'hit')}`;
}

/** The par, and whether this flight beat it. Every ring counts, and on some courses the hits. */
export function parText({ outcome, par, seconds, rings, hits }: ResultData): string {
  if (!par) return '';
  const time = `Par ${clockText(par.seconds)} s`;
  if (outcome === 'wrecked' || rings.taken < rings.of || seconds > par.seconds) return time;
  if (par.hits !== null && hits > par.hits)
    return `${time}: beaten only with ${count(par.hits, 'hit')} or none`;
  return `${time}: beaten`;
}

/** A ghost is called "the Pilot", the pilot's own flights go by their name alone. */
const called = (name: string): string =>
  /^your /i.test(name) ? name.toLowerCase() : `the ${name}`;

/** The result in one sentence. Missed rings come before any time, because they count before it. */
export function headline(result: ResultData): string {
  const { outcome, rings } = result;
  const missed = rings.of - rings.taken;
  if (outcome === 'wrecked')
    return `The hull gave out after ${rings.taken} of ${count(rings.of, 'ring')}.`;
  const rival = result.rivals.find((r) => r.id === result.against);
  if (missed > 0) {
    const lost = `you missed ${count(missed, 'ring')}`;
    if (!rival || rival.gap >= 0) return `${lost[0]!.toUpperCase()}${lost.slice(1)}.`;
    return `You arrived ${Math.abs(rival.gap).toFixed(1)} s before ${called(rival.name)}, but ${lost}.`;
  }
  if (!rival) return result.system ? 'You are through the gate.' : 'Every ring, a full time.';
  const by = `by ${Math.abs(rival.gap).toFixed(1)} s`;
  if (!rival.isBeaten)
    return `${result.system ? '' : 'Every ring. '}${called(rival.name).replace(/^./, (c) => c.toUpperCase())} was faster ${by}.`;
  // A flight with more missed rings is beaten whatever its time.
  return rival.gap < 0
    ? `You beat ${called(rival.name)} ${by}.`
    : `You beat ${called(rival.name)}: it missed ${count(rival.missed, 'ring')}.`;
}

/** The column beside a rival's time. */
export const rivalNote = ({ missed }: Rival): string => (missed > 0 ? `missed ${missed}` : '');

export function bestText({ best, isBest, seconds, uncounted, rings }: ResultData): string {
  if (uncounted) return uncounted;
  if (isBest) {
    if (!best) return 'Your first time here.';
    const off = best.seconds - seconds;
    if (best.missed > rings.of - rings.taken) return 'Your best yet: more rings than before.';
    return `Your best yet, by ${off.toFixed(1)} s.`;
  }
  if (!best) return '';
  const missed = best.missed > 0 ? `, ${count(best.missed, 'ring')} missed` : '';
  return `Your best is ${clockText(best.seconds)} s${missed}.`;
}
