/** Helpers shared by the transit tests. Not part of the public API. */
import type {
  BalanceConfig,
  BodySpec,
  GameEvent,
  GameEventType,
  ShipStats,
  SystemSpec,
  TransitInput,
  TransitState,
} from '@/contracts';
import { DEFAULT_BALANCE, ShipMode } from '@/contracts';
import { cos, sin, sinh } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import { writeBodies } from './bodies';
import { fxEmpty } from './fixtures';
import { create, type SimState } from './state';
import { step } from './step';

/**
 * The default balance with the numbers pinned that the recorded flights depend on, so that the golden
 * values change with the rules but not when someone tunes the game.
 */
const COLLECT = { comboWindow: 1.2, comboStep: 0.25, comboMax: 3, scoopSpinRef: 3 };
const WIND_KEEP: [number, number, number, number] = [1, 0.6, 0.3, 0];
const PINNED = {
  start: { fuel: 60, snacks: 5, scrap: 0, exotic: 0, boost: 1, hull: 4 },
  hunger: { transitRationsPerSecond: 0.002, starveMode: 'death' as const },
  transit: {
    steerFuelPerSecond: 12,
    reelAuto: 0.3,
    reelK: 0.5,
    windK: 0.6,
    windKeep: WIND_KEEP,
    ...COLLECT,
  },
  ship: { maxTetherAngle: 3 * Math.PI, boostDw: 0.12, oberthCap: 2 },
};
export const BALANCE: BalanceConfig = {
  ...DEFAULT_BALANCE,
  run: { ...DEFAULT_BALANCE.run, startW: 0.6, start: PINNED.start },
  hunger: { ...DEFAULT_BALANCE.hunger, ...PINNED.hunger },
  transit: { ...DEFAULT_BALANCE.transit, ...PINNED.transit },
  ship: { ...DEFAULT_BALANCE.ship, ...PINNED.ship },
};
/** Ship stats for tests that need a plain circle: the line neither reels in nor pays out. */
export const LOCKED = { reelMul: 0 };
export const COAST: TransitInput = { anchor: false, steer: 0, boost: false };
export const HOLD: TransitInput = { anchor: true, steer: 0, boost: false };
export const BOOST: TransitInput = { anchor: false, steer: 0, boost: true };

export function launch(
  spec: SystemSpec,
  lane = 1,
  stats: Partial<ShipStats> = {},
  w = BALANCE.run.startW,
): SimState {
  const ship = { ...BALANCE.ship, ...stats };
  const res = { ...BALANCE.run.start, hull: ship.maxHull };
  return create(spec, { lane, w }, ship, res, BALANCE) as SimState;
}

/** Puts the ship somewhere in free flight. Bearing 0 is +y, PI / 2 is +x. */
export function place(s: SimState, x: number, y: number, bearing: number, w: number): SimState {
  s.x = x;
  s.y = y;
  s.w = w;
  s.bearing = bearing;
  s.px = sinh(w) * sin(bearing);
  s.py = sinh(w) * cos(bearing);
  s.mode = ShipMode.Free;
  writeBodies(s.spec, s.t, s._bodies);
  return s;
}

const MARKER: BodySpec = {
  ...fxEmpty.bodies[0]!,
  name: 'Marker',
  kind: 'station',
  radius: 1,
  collide: 'none',
  damage: 0,
  anchor: null,
  heat: null,
  visual: { type: 'station', style: 'beacon', seed: 1 },
};

/** Empty space around one harmless body at the origin, plus whatever the test needs. */
export function arena(
  marker: Partial<BodySpec> = {},
  rest: Partial<SystemSpec> = {},
  others: BodySpec[] = [],
): SystemSpec {
  const bodies = [{ ...MARKER, ...marker }, ...others].map((b, id) => ({ ...b, id }));
  return { ...fxEmpty, bodies, ...rest };
}

export interface Logged {
  tick: number;
  event: GameEvent;
}

/** Runs until the stage ends or `ticks` have passed. `control` may be one input or a function of the state. */
export function fly(
  s: TransitState,
  ticks: number,
  control: TransitInput | ((s: TransitState) => TransitInput) = COAST,
): Logged[] {
  const log: Logged[] = [];
  for (let i = 0; i < ticks && s.outcome === null; i++) {
    step(s, typeof control === 'function' ? control(s) : control);
    for (const event of s.events) log.push({ tick: s.tick, event });
  }
  return log;
}

export const only = <T extends GameEventType>(log: Logged[], type: T) =>
  log.filter((l): l is { tick: number; event: Extract<GameEvent, { type: T }> } => {
    return l.event.type === type;
  });

/** Seeded button mashing: a new random input every few ticks. */
export function masher(seed: number, anchorChance = 0.6): () => TransitInput {
  const rng = makeRng(seed);
  const input: TransitInput = { anchor: false, steer: 0, boost: false };
  let left = 0;
  return () => {
    if (left-- <= 0) {
      left = rng.chance(0.2) ? rng.int(200, 900) : rng.int(3, 80);
      input.anchor = rng.chance(anchorChance);
      input.steer = rng.chance(0.5) ? 0 : rng.range(-1, 1);
      input.boost = rng.chance(0.2);
    }
    return input;
  };
}

/** Input tape: the anchor is held from `press` up to but not including `release`, both in ticks. */
export const swingTape =
  (swings: ReadonlyArray<readonly [press: number, release: number]>) =>
  (s: TransitState): TransitInput => {
    const next = s.tick + 1;
    return swings.some(([press, release]) => next >= press && next < release) ? HOLD : COAST;
  };
