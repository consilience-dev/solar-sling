import { ghosts } from '@/sim';
import type { Engine } from '../controls/input';
import { arrivalSeconds } from './crossing';
import type { Miss } from './lock';
import type { Turning } from './tune';

/** What one flight of the prototype leaves behind, for the card at the end and for pasting into the thread. */
export interface FlightReport {
  /** As the page calls it. */
  course: string;
  /** At a star: what was gathered, 1 being what opens the gate. */
  charge: number | null;
  /** What the gate asks for. */
  asks: number;
  outcome: 'arrived' | 'wrecked' | 'flying';
  seconds: number;
  /** Seconds to beat for a star. */
  par: number;
  hits: number;
  /** How often it went back to its last ring. Each has put seconds on the time. */
  returns: number;
  hull: number;
  hullOf: number;
  /** The ship cannot be wrecked on this course. */
  isSafe: boolean;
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
  /** The sling as the flight ended, and what it did. */
  sling: { pull: number; reach: number; slings: number; fuel: number };
  /** Rocks that a timed dodge burst. */
  rocksBroken: number;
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
  /** The page tries another rule, so its times stand apart from those of the race. */
  isTest?: boolean;
  picture: 'high' | 'medium';
  /** What flew most of it, and how the turning faded at the end. */
  device: 'keys' | 'pad';
  turning: Exclude<Turning, 'auto'>;
  frameMean: number;
  frameWorst: number;
  /** The sliders as the flight ended. */
  sliders: Record<string, number>;
}

const TUNING = {
  /** A recording ends here, so a longer flight can be neither watched nor a best, s. */
  longest: ghosts.LIMITS.steps / ghosts.UNITS.stepsPerSecond,
};

const OUTCOME = {
  arrived: 'arrived',
  wrecked: 'wrecked',
  flying: 'still flying',
} as const;
const ENGINE: Record<Engine, string> = { rocket: 'Rocket League pointing', drive: 'gravity drive' };

const TURNING = { tidy: 'quick', steady: 'steady', classic: 'Rocket League' } as const;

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

/** Which rings were flown past, and with which camera. */
const missText = (misses: readonly Miss[]): string =>
  misses.length === 0
    ? 'no ring flown past'
    : `flew past ${misses.map(({ ring, camera }) => `ring ${ring} (${camera} camera)`).join(', ')}`;

/** Why this time is not kept as a best, or nothing. */
export function uncounted(
  r: Pick<FlightReport, 'isPractice' | 'isTest' | 'stabiliser' | 'seconds'>,
): string {
  if (r.isTest)
    return 'Test page: the sling is another one, so there are no crew times and no medals.';
  if (r.isPractice) return 'Practice: the settings changed on the way, so the time does not count.';
  if (r.stabiliser) return 'The stabiliser was on, so the time does not count as a best.';
  if (r.seconds > TUNING.longest) return 'Over 5 minutes: this flight is not kept.';
  return '';
}

/** The sling and what it did, and what the moves took from the drift. */
const shipText = ({ sling, driftRemoved }: Readonly<FlightReport>): string =>
  `sling ${sling.pull} at ${sling.reach}, slings ${sling.slings} for ${one(sling.fuel)} fuel, drift removed ${driftRemoved.toFixed(0)}`;

/** In a system: the charge, and the time that counts, which goes on to the next star. */
const chargeText = (r: Readonly<FlightReport>, charge: number): string =>
  `charge ${(charge / r.asks).toFixed(2)}${r.outcome === 'arrived' ? `, next star at ${one(arrivalSeconds(r.seconds, charge, r.asks))} s` : ''}`;

/** One line a player can copy and paste. Everything in it is a count or a time, nothing about the person. */
export function reportLine(r: Readonly<FlightReport>): string {
  const sliders = Object.entries(r.sliders)
    .map(([name, value]) => `${name} ${Number(value.toFixed(2))}`)
    .join(', ');
  return [
    `Momentum prototype, ${r.course.replace(/^Course/, 'course')}${r.isPractice ? ', practice' : ''}: ${OUTCOME[r.outcome]} in ${one(r.seconds)} s, par ${one(r.par)} s`,
    `hits ${r.hits}, hull ${r.hull}/${r.hullOf}, ${r.charge === null ? `rings ${r.gates}/${r.gatesOf}` : chargeText(r, r.charge)}${r.bonus ? ` +${r.bonus}` : ''}, gone back for ${r.goneBackFor}, returns ${r.returns}, longest chain ${r.longestChain}`,
    `speed ${percent(r.entrySpeed)} to ${percent(r.endSpeed)} (top ${percent(r.topSpeed)})`,
    `fuel burned ${r.fuelBurned.toFixed(0)}, boosts ${r.boostsUsed}, empty tank ${one(r.emptySeconds)} s`,
    `dodges ${r.dodges}, stalls ${r.stalls}, rocks broken ${r.rocksBroken}, ${shipText(r)}`,
    `dodge back by belly skim ${r.flipResets}, gate ${r.gateResets}, distance ${r.distanceResets}, ` +
      `skims ${r.skims}, near misses ${r.nearMisses}, glides ${r.glides}, bounces ${r.bounces}, hints ${r.hints}`,
    `${pointingText(r.pointing)}, ${r.camera} camera, ${missText(r.misses)}`,
    `${r.device === 'pad' ? 'controller' : 'keys'}, ${TURNING[r.turning]} turning, stabiliser ${r.stabiliser ? 'on' : 'off'}`,
    `frames ${one(r.frameMean)} ms mean, ${r.frameWorst.toFixed(0)} ms worst, ${r.picture} picture`,
    sliders,
  ].join(' · ');
}
