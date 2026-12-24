import { pow, smoothstep } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import { groundOf } from './ground';
import { airOf, blanket, deepGas, holdsAir, isLockedAt, LAWS, pullOf, warmthAt } from './laws';
import type { Air, PlanetBody, Sun, World, WorldKind } from './types';

const TUNING = {
  /** Shares of gas from which a planet has no ground to reach, and is a giant. */
  gas: { deep: 0.005, giant: 0.5 },
  /** A giant warmer than this glows by itself, K. */
  hotGiant: 1000,
  /** Rock melts, K. */
  melts: 1250,
  /** Water is a sea between these, K, at the mean of a planet. */
  sea: [262, 345] as const,
  /** This share of the mass of water covers all the land. The Earth has 0.00023, and seven tenths of it are under it. */
  drowns: 0.0012,
  /** From this share on, a cold world is ice and not rock. */
  icy: 0.03,
  /** Thick air of carbon dioxide from this, bar, hides the ground. */
  cloudy: 20,
  /** Life needs time, thousand million years. That it comes about so often is a guess that nobody can check. */
  life: { after: 1, often: 0.6 },
};

/** What a planet is, from its numbers and its star. */
export function worldOf(body: PlanetBody, sun: Sun): World {
  const seed = body.seed ?? 1;
  const rng = makeRng(derive(seed, 'world'));
  const pull = pullOf(body);
  const warmth = warmthAt(sun);
  const holds = holdsAir(body, sun);
  const isLocked = body.kind === 'planet' && isLockedAt(sun);
  const base = {
    ...{ seed, radius: body.radius * 1000, pull, warmth, holds, isLocked },
    ...{ sea: 0, ice: 0, hasLife: false, ground: null, gas: null },
  };
  const { water = 0, gas: light = 0 } = body;
  if (light >= TUNING.gas.deep) {
    const gas = deepGas(body, sun);
    const isGiant = light >= TUNING.gas.giant;
    const kind = !isGiant ? 'smallGas' : warmth > TUNING.hotGiant ? 'hotGiant' : 'giant';
    const air = airOf('hydrogen', 1, gas.kelvin, pull);
    return { ...base, kind, kelvin: gas.kelvin, air, gas };
  }

  const { air, kelvin } = breathe(body, warmth, holds, pull, rng.range(-1, 1));
  const canFlow = kelvin > TUNING.sea[0] && kelvin < TUNING.sea[1] && (air?.bar ?? 0) > 0.05;
  const wet = Math.min(1, Math.sqrt(water / TUNING.drowns) * 1.62);
  const isSunk = water > TUNING.drowns;
  // One that always turns the same side to its star has its ice on the other.
  const cold = isLocked ? 0.45 : smoothstep(312, 262, kelvin);
  let kind: WorldKind;
  if (kelvin > TUNING.melts) kind = 'lava';
  else if (air && air.bar > TUNING.cloudy) kind = 'cloudy';
  else if (canFlow && isSunk) kind = 'ocean';
  else if (canFlow && water > 1e-5) kind = 'temperate';
  else if (water > TUNING.icy && kelvin < TUNING.sea[0]) kind = 'icy';
  else kind = air ? 'desert' : 'bare';
  const isWet = kind === 'temperate' || kind === 'ocean';
  const hasLife =
    kind === 'temperate' &&
    sun.age > TUNING.life.after &&
    (body.type === 'earth' || rng.chance(TUNING.life.often));
  const world: World = {
    ...{ ...base, kind, kelvin, air, hasLife },
    sea: isWet ? (isSunk ? 1 : wet) : 0,
    ice: kind === 'icy' ? 1 : isWet ? 0.35 * cold : kind === 'desert' && kelvin < 230 ? 0.03 : 0,
  };
  return { ...world, ground: groundOf(world, body) };
}

/** The air that a planet kept, and how warm it is under it. `luck` from -1 to 1 is what its numbers do not tell. */
function breathe(
  body: PlanetBody,
  warmth: number,
  holds: number,
  pull: number,
  luck: number,
): { air: Air | null; kelvin: number } {
  const { thin, thick } = LAWS;
  if (body.bar === undefined && holds < thin) return { air: null, kelvin: warmth };
  // Where water stays a liquid, rain washes carbon dioxide into the rock. Where it boils off, all of it stays in the air.
  const isWashed = (body.water ?? 0) > 1e-5 && warmth > 215 && warmth < 285;
  const of = isWashed || warmth < 120 ? 'nitrogen' : 'carbonDioxide';
  const isThin = holds < thick;
  const usual = isThin ? 0.01 : of === 'nitrogen' ? 1 : warmth > 285 ? 60 : 0.5;
  const bar = body.bar ?? usual * pow(10, 0.5 * luck);
  const kelvin = warmth + blanket(of, bar, warmth) * (warmth < 120 ? 0.3 : 1);
  return { air: airOf(of, bar, kelvin, pull), kelvin };
}
