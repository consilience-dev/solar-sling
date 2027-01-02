import { Vector3 } from 'three';
import { derive, makeRng } from '@/core/prng';
import type { Ball, Jet, Spray } from './bursts';
import { cutPoint, TANK, WHEN } from './script';

/**
 * The end of the Titan in the newer film. The enemy's great beam comes a last time, burns along the open wound toward
 * the stern, and rooms go up one after another. Then all of its fuel and air goes at once, in the great fire of the older
 * film, and the ship is in pieces: see shatter.ts. Its gas reaches his ship first, then a piece of the wreck.
 */
const TUNING = {
  /** The beam: seconds before the break that it lands and that it ends, and from where to where along the cut it goes. */
  beam: { from: -3.1, to: 0.15, cut: [0.86, 0.12], ease: 1.25 },
  /** What it throws out of the wound: at how many places, and how much at each. */
  spit: { places: 20, many: 300, speed: [6, 46], life: [0.3, 1.7], size: 0.013 },
  drops: { many: 70, speed: [2, 14], life: [0.8, 3.5], size: 0.02 },
  /** Rooms that go up before the end: where, seconds before the break, and how large. Each is nearer in time than the last. */
  rooms: [
    { at: [1.9, 1.3, -3.2], from: -2.3, size: 4 },
    { at: [-4.9, 0.3, -2.5], from: -1.75, size: 4.5 },
    { at: [4.6, 0.6, 1.5], from: -1.35, size: 5.5 },
    { at: [0.2, 1.5, -11], from: -1.05, size: 5 },
    { at: [-4.6, 0.5, 6.4], from: -0.8, size: 6 },
    { at: [4.3, 0.7, 8.2], from: -0.55, size: 7 },
    { at: [0.4, 1.3, 1.2], from: -0.4, size: 7.5 },
    { at: [-1, 1.2, 12.6], from: -0.22, size: 8.5 },
    { at: [1.2, 0.9, 9.8], from: -0.1, size: 10 },
  ],
  room: {
    balls: 4,
    life: [0.7, 1.3],
    bright: 1.7,
    speed: 3.5,
    sparks: 260,
    fast: [5, 40],
    size: 0.014,
  },
  /** Of the older blast's sparks, the share that is taken, and how large they are against those. */
  sparks: { share: 0.6, size: 0.55, until: 2 },
  /** Gas and hot dust that goes over his ship: how far before it it shows, seconds after the break, and for how long. */
  gas: {
    before: 16,
    from: 0.9,
    during: 0.9,
    many: 900,
    speed: [14, 34],
    life: [0.7, 1.6],
    size: 0.008,
  },
  /**
   * What most of the ship is then: dust, so fine that it is seen as a haze of light. It comes from places all along the
   * ship, and nothing stops it. Most of it is slow.
   */
  dust: {
    from: [-16, 16],
    places: 9,
    many: 3600,
    rays: 16,
    speed: [0.05, 3.6],
    life: [30, 40],
    size: 0.015,
  },
  /** What the piece of wreckage strikes out of his ship. */
  struck: { sparks: 420, speed: [2, 26], life: [0.15, 1.1], size: 0.006, bits: 90, slow: [1, 7] },
} as const;

/** The film's time at which it breaks. It is long before the older film's last blast, so that nothing of that one shows. */
export const BROKE = WHEN.blast - 10;
/**
 * A piece of the Titan strikes his ship: how long after the break, and where. It came from the break and never slowed,
 * which gives its speed.
 */
export const STRUCK = { after: 2.7, at: new Vector3(42, 7, -14) } as const;
export const PIECE_GO = STRUCK.at.clone().sub(TANK).divideScalar(STRUCK.after);
/** When the gas reaches his ship. */
export const GAS_COMES = TUNING.gas.from + 0.4;

/** The beam so long after the break: where it ends, where it was just before, and how bright it is. None: it is not there. */
export function lastBeam(since: number): { end: Vector3; was: Vector3; on: number } | undefined {
  const { from, to, cut, ease } = TUNING.beam;
  if (since < from || since > to) return undefined;
  const along = (s: number) => {
    const k = Math.min(1, Math.max(0, (s - from) / (to - from))) ** ease;
    return cutPoint(cut[0] + (cut[1] - cut[0]) * k);
  };
  const on = Math.min(1, (since - from) * 14) * Math.min(1, (to - since) * 9);
  return { end: along(since), was: along(since - 0.9), on };
}

type Three = readonly [x: number, y: number, z: number];
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** `older`: what the older film's blast is made of. Its great fire is taken from there. */
export function apart(older: { balls: readonly Ball[]; sprays: readonly Spray[] }): {
  jets: Jet[];
  balls: Ball[];
  sprays: Spray[];
} {
  const rng = makeRng(derive(0, 'attack-apart'));
  const { beam, spit, drops, rooms, room, sparks, gas, dust, struck } = TUNING;
  const any = () => v(rng.normal(), rng.normal(), rng.normal()).normalize();
  const moved = BROKE - WHEN.blast;
  const isBlast = (b: { from: number }) =>
    b.from >= WHEN.blast && b.from < WHEN.blast + sparks.until;
  const balls: Ball[] = older.balls
    .filter((b) => isBlast(b) && b.style !== 'real')
    .map((b) => ({ ...b, from: b.from + moved, style: 'both', piece: -1 }));
  const sprays: Spray[] = older.sprays
    .filter((s) => isBlast(s) && s.hot > 0)
    .map((s) => ({
      ...{ ...s, from: s.from + moved, piece: -1 },
      ...{ many: Math.round(s.many * sparks.share), size: s.size * sparks.size },
    }));
  const jets: Jet[] = [];
  const jet = (j: Omit<Jet, 'piece' | 'seed'>) =>
    jets.push({ ...j, way: j.way.clone().normalize(), piece: -1, seed: rng.float() * 50 });

  const long = beam.to - beam.from;
  for (let i = 0; i < spit.places; i++) {
    const since = beam.from + ((i + 0.5) / spit.places) * long;
    const now = lastBeam(since);
    if (!now) continue;
    const way = v(rng.normal() * 0.35, 1, rng.normal() * 0.35 - 0.2);
    const [from, during] = [BROKE + since - long / spit.places / 2, long / spit.places];
    const one = { at: now.end, way, from, during, piece: -1, hot: 1 };
    sprays.push({ ...one, ...spit, wide: 0.75 }, { ...one, ...drops, wide: 1 });
    jet({
      ...{ at: now.end, way, from, life: rng.range(0.5, 0.9), long: rng.range(5, 10), hot: 1 },
      ...{ mouth: 0.35, spread: 0.5, dense: 2 },
    });
  }
  for (const { at: place, from: early, size } of rooms) {
    const [at, from] = [v(...(place as Three)), BROKE + early];
    const out = at
      .clone()
      .setZ(0)
      .add(v(0, 0.6, 0))
      .normalize();
    for (let i = 0; i < room.balls; i++) {
      const go = out
        .clone()
        .multiplyScalar(room.speed)
        .addScaledVector(any(), room.speed * 0.6);
      balls.push({
        ...{ at: at.clone().addScaledVector(any(), size * 0.08), go, from: from + i * 0.05 },
        ...{ life: rng.range(...room.life), size: size * rng.range(0.6, 1.1), skip: 0.1 },
        ...{ turn: rng.float() * 6.3, bright: room.bright, style: 'both', piece: -1 },
      });
    }
    sprays.push({
      ...{ at, way: out, from, during: 0.05, many: room.sparks, wide: 1.1, piece: -1 },
      ...{ speed: room.fast, life: [0.3, 1.6], size: room.size, hot: 1 },
    });
  }
  for (let i = 0; i < dust.places; i++) {
    const z = dust.from[0] + ((i + 0.5) / dust.places) * (dust.from[1] - dust.from[0]);
    sprays.push({
      ...{ at: v((i % 3) * 4 - 4, 0, z), way: v(0, 1, 0), from: BROKE, during: 0.05, wide: 2 },
      ...{ many: dust.many, speed: dust.speed, life: dust.life, size: dust.size },
      ...{ hot: 0, piece: -1, rays: dust.rays },
    });
  }
  const way = PIECE_GO.clone().normalize();
  sprays.push({
    ...{ at: STRUCK.at.clone().addScaledVector(way, -gas.before), way, from: BROKE + gas.from },
    ...{ during: gas.during, many: gas.many, wide: 0.32, piece: -1, hot: 1 },
    ...{ speed: gas.speed, life: gas.life, size: gas.size },
  });
  const blow = {
    at: STRUCK.at,
    way,
    from: BROKE + STRUCK.after,
    during: 0.02,
    wide: 1.1,
    piece: -1,
  };
  sprays.push(
    {
      ...blow,
      many: struck.sparks,
      speed: struck.speed,
      life: struck.life,
      size: struck.size,
      hot: 1,
    },
    { ...blow, many: struck.bits, speed: struck.slow, life: [1, 3], size: struck.size * 2, hot: 0 },
  );
  return { jets, balls, sprays };
}
