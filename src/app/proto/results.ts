import type { Engine } from '../controls/input';
import type { Miss } from './lock';

/** What one flight of the prototype leaves behind, for the card at the end and for pasting into the thread. */
export interface FlightReport {
  seed: number;
  outcome: 'arrived' | 'towed' | 'wrecked' | 'flying';
  seconds: number;
  /** Seconds to beat for a star. */
  par: number;
  hits: number;
  hull: number;
  hullOf: number;
  gates: number;
  gatesOf: number;
  bonus: number;
  /** Rings taken after the ship had left them behind. */
  goneBackFor: number;
  fuelBurned: number;
  boostsUsed: number;
  /** Seconds flown without fuel. */
  emptySeconds: number;
  longestChain: number;
  dodges: number;
  stalls: number;
  /** Drift that dodges and stalls took away, cu/s. */
  driftRemoved: number;
  /** What brought the dodge back: belly skims, gates, distance. And close passes that did not. */
  flipResets: number;
  gateResets: number;
  distanceResets: number;
  nearMisses: number;
  skims: number;
  /** Landings on a hull that the field took up, and those that it threw back. */
  glides: number;
  bounces: number;
  stabiliser: boolean;
  /** How often the page pointed out the dodge. */
  hints: number;
  /** Speeds as shares of light speed. */
  entrySpeed: number;
  endSpeed: number;
  topSpeed: number;
  /** Seconds flown with each way of pointing. */
  pointing: Record<Engine, number>;
  camera: 'ring' | 'free';
  misses: readonly Miss[];
  /** A slider was moved or the device changed on the way, so the flight had more than one set of rules. */
  isPractice: boolean;
  picture: 'high' | 'medium';
  /** What flew most of it, and how the turning faded at the end. */
  device: 'keys' | 'pad';
  turning: 'tidy' | 'classic';
  frameMean: number;
  frameWorst: number;
  /** The sliders as the flight ended. */
  sliders: Record<string, number>;
}

const OUTCOME = {
  arrived: 'arrived',
  towed: 'towed to the gate',
  wrecked: 'wrecked',
  flying: 'still flying',
} as const;
const ENGINE: Record<Engine, string> = { rocket: 'Rocket League pointing', drive: 'gravity drive' };

const percent = (share: number): string => {
  const p = share * 100;
  return `${p >= 99 ? p.toFixed(2) : p.toFixed(0)}%`;
};
const one = (v: number): string => v.toFixed(1);

/** The way of pointing that was used, with the seconds of each when both were. */
export function pointingText(pointing: Record<Engine, number>): string {
  const used = (['rocket', 'drive'] as const).filter((e) => pointing[e] >= 0.5);
  if (used.length === 2) return used.map((e) => `${ENGINE[e]} ${one(pointing[e])} s`).join(', ');
  return ENGINE[used[0] ?? 'rocket'];
}

const rings = (count: number): string => (count === 1 ? '1 ring' : `${count} rings`);

/** An arrival beside the best one before it. More rings are better than less time. */
export interface AgainstBest {
  isBest: boolean;
  missed: number;
  before: { seconds: number; missed: number } | null;
}

/** How an arrival compares with the time to beat and with the best one before it, in words. */
export function timeText(seconds: number, par: number, best?: Readonly<AgainstBest>): string {
  const off = Math.abs(seconds - par);
  const against = seconds <= par ? `${one(off)} s under par` : `${one(off)} s over par`;
  const before = best?.before;
  if (!best || !before) return `${against}.`;
  if (!best.isBest) {
    const without = before.missed > 0 ? `, with ${rings(before.missed)} missed` : '';
    return `${against}. Your best here is ${one(before.seconds)} s${without}.`;
  }
  const more = before.missed - best.missed;
  const by = more > 0 ? rings(more) : `${one(before.seconds - seconds)} s`;
  return `${against}. Your best here, by ${by}.`;
}

/** Which rings were flown past, and with which camera. */
const missText = (misses: readonly Miss[]): string =>
  misses.length === 0
    ? 'no ring flown past'
    : `flew past ${misses.map(({ ring, camera }) => `ring ${ring} (${camera} camera)`).join(', ')}`;

/** Why this time is not kept as a best, or nothing. */
export function uncounted(r: Pick<FlightReport, 'isPractice' | 'stabiliser'>): string {
  if (r.isPractice) return 'Practice: the settings changed on the way, so the time does not count.';
  if (r.stabiliser) return 'The stabiliser was on, so the time does not count as a best.';
  return '';
}

/** One line a player can copy and paste. Everything in it is a count or a time, nothing about the person. */
export function reportLine(r: Readonly<FlightReport>): string {
  const sliders = Object.entries(r.sliders)
    .map(([name, value]) => `${name} ${Number(value.toFixed(2))}`)
    .join(', ');
  return [
    `Momentum prototype, course ${r.seed}${r.isPractice ? ', practice' : ''}: ${OUTCOME[r.outcome]} in ${one(r.seconds)} s, par ${one(r.par)} s`,
    `hits ${r.hits}, hull ${r.hull}/${r.hullOf}, rings ${r.gates}/${r.gatesOf}${r.bonus ? ` +${r.bonus}` : ''}, gone back for ${r.goneBackFor}, longest chain ${r.longestChain}`,
    `speed ${percent(r.entrySpeed)} to ${percent(r.endSpeed)} (top ${percent(r.topSpeed)})`,
    `fuel burned ${r.fuelBurned.toFixed(0)}, boosts ${r.boostsUsed}, empty tank ${one(r.emptySeconds)} s`,
    `dodges ${r.dodges}, stalls ${r.stalls}, drift removed ${r.driftRemoved.toFixed(0)}`,
    `dodge back by belly skim ${r.flipResets}, gate ${r.gateResets}, distance ${r.distanceResets}, ` +
      `skims ${r.skims}, near misses ${r.nearMisses}, glides ${r.glides}, bounces ${r.bounces}, hints ${r.hints}`,
    `${pointingText(r.pointing)}, ${r.camera} camera, ${missText(r.misses)}`,
    `${r.device === 'pad' ? 'controller' : 'keys'}, ${r.turning === 'classic' ? 'Rocket League' : 'quick'} turning, stabiliser ${r.stabiliser ? 'on' : 'off'}`,
    `frames ${one(r.frameMean)} ms mean, ${r.frameWorst.toFixed(0)} ms worst, ${r.picture} picture`,
    sliders,
  ].join(' · ');
}
