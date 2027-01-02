import { Vector3 } from 'three';
import { derive, makeRng } from '@/core/prng';
import type { Ball, Jet, Spray } from './bursts';
import { APART, WHEN } from './script';

/**
 * The end of the Titan in the newer film, as it would be in empty space. There is no air, so there is no rolling fire
 * and no wave: a hard flash, gas that thins out and is gone in a second or two, sparks that fly straight on, and air
 * from the open decks that freezes as it leaves. Where the older film has its own last blast, this has nothing of it.
 */
const TUNING = {
  /** Gas that burns while it flies apart: how many puffs, how fast, how large at the end, how long, how bright. */
  gas: { many: 11, speed: [9, 30], size: [9, 17], life: [0.45, 1], bright: 3.2, along: 3.2 },
  /** White-hot drops, and larger bits that are slower. */
  sparks: { many: 1500, speed: [20, 170], life: [0.3, 1.5], size: 0.03, rays: 22 },
  bits: { many: 420, speed: [8, 60], life: [0.8, 4], size: 0.06, rays: 18 },
  /** Frozen air. */
  ice: { many: 2400, speed: [3, 26], life: [5, 12], size: 0.022, during: 1.4 },
  /** Air and a little fire out of the torn ends: seconds after the break, how long it lasts, and how far it reaches. */
  vents: [
    { at: [0, 0.2, -6.6], way: [0.1, 0.25, 1], piece: 0, from: 0.15, life: 3.4, long: 8, hot: 0 },
    { at: [0.5, 0.5, -6.4], way: [0.5, 0.5, 1], piece: 0, from: 0.3, life: 1.1, long: 4, hot: 1 },
    {
      at: [-0.3, 0.1, -4.6],
      way: [-0.2, 0.1, -1],
      piece: 1,
      from: 0.2,
      life: 4.6,
      long: 9,
      hot: 0,
    },
    { at: [0.6, 0.5, -4.4], way: [0.5, 0.6, -1], piece: 1, from: 0.4, life: 1.4, long: 4, hot: 1 },
    { at: [3.4, 0, 1], way: [-1, 0.2, 0.1], piece: 4, from: 0.3, life: 2.8, long: 5, hot: 0 },
  ],
  vent: { mouth: [0.7, 0.5], spread: [0.55, 0.9], dense: [1.1, 2.2] },
  /** What the piece of wreckage strikes out of his ship. */
  struck: { sparks: 420, speed: [2, 26], life: [0.15, 1.1], size: 0.006, bits: 90, slow: [1, 7] },
} as const;

/** The film's time at which it breaks. It is long before the older film's last blast, so that nothing of that one shows. */
export const BROKE = WHEN.blast - 10;
/**
 * A piece of the Titan strikes his ship: how long after the break, and where. It came from the break and never slowed,
 * which gives its speed.
 */
export const STRUCK = {
  after: 2.6,
  at: new Vector3(42, 7, -14),
} as const;
export const PIECE_GO = STRUCK.at.clone().sub(APART.at).divideScalar(STRUCK.after);

type Three = readonly [x: number, y: number, z: number];
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
export function apart(): { jets: Jet[]; balls: Ball[]; sprays: Spray[] } {
  const rng = makeRng(derive(0, 'attack-apart'));
  const { gas, sparks, bits, ice, vents, vent, struck } = TUNING;
  const any = () => v(rng.normal(), rng.normal(), rng.normal()).normalize();
  const balls = Array.from({ length: gas.many }, (): Ball => {
    const way = any();
    return {
      at: APART.at
        .clone()
        .add(v(0, 0, rng.normal() * gas.along))
        .addScaledVector(way, 1),
      go: way.multiplyScalar(rng.range(...gas.speed)),
      ...{ from: BROKE + rng.float() * 0.06, life: rng.range(...gas.life), piece: -1 },
      ...{ size: rng.range(...gas.size), turn: rng.float() * 6.3, bright: gas.bright },
      ...{ style: 'both', isTorn: true },
    };
  });
  const jets = vents.map(
    (o): Jet => ({
      ...{
        at: v(...(o.at as Three)),
        way: v(...(o.way as Three)).normalize(),
        from: BROKE + o.from,
        life: o.life,
      },
      ...{ long: o.long, mouth: vent.mouth[o.hot], spread: vent.spread[o.hot], hot: o.hot },
      ...{ dense: vent.dense[o.hot], piece: o.piece, seed: rng.float() * 50 },
    }),
  );
  const round = { at: APART.at, way: v(0, 1, 0), from: BROKE, during: 0.04, wide: 2, piece: -1 };
  const blow = {
    ...{ at: STRUCK.at, way: PIECE_GO.clone().normalize(), from: BROKE + STRUCK.after },
    ...{ during: 0.02, wide: 1.1, piece: -1, hot: 1, size: struck.size },
  };
  const sprays: Spray[] = [
    { ...round, ...sparks, hot: 1 },
    { ...round, ...bits, hot: 1 },
    { ...round, ...ice, hot: 0 },
    { ...blow, many: struck.sparks, speed: struck.speed, life: struck.life },
    { ...blow, many: struck.bits, speed: struck.slow, life: [1, 3], size: struck.size * 2, hot: 0 },
  ];
  return { jets, balls, sprays };
}
