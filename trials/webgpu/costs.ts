import { PARTS, type Part, type World } from './world';

/** What a frame costs, and each part of it: frames one after the other, without waiting for the screen. */
export const COSTS = {
  /** Places on the round, s, with what lies there. */
  spots: [
    { name: 'dust', at: 15.5 },
    { name: 'herd', at: 31 },
  ],
  high: { name: 'orbit', at: 150 },
  /** Seconds flown before a spot, so that the dust has parted, and seconds that one thing is timed. */
  before: 1.2,
  each: 0.7,
  /** Frames between two waits for the graphics card. */
  batch: 4,
  sharp: 0.5,
  /** ms that a frame may take, of the 16.7 of a screen. The rest is for later: a laptop without a fan gets slower. */
  room: 12.5,
};

export interface Cost {
  /** ms for a frame, and what of it the computer's own part took. */
  frame: number;
  own: number;
}
export interface Spot {
  name: string;
  half: Cost;
  full: Cost;
  /** ms that a frame gets shorter by without a part. Parts share work, so they do not add up to the whole. */
  parts: Partial<Record<Part, number>>;
}

const ms = (x: number) => (x < 9.95 ? x.toFixed(1) : x.toFixed(0));

/** The lines for the result. `late` are the same spots after the flight. */
export function told(early: readonly Spot[], late: readonly Spot[]): string[] {
  const lines = early.map(({ name, half, full, parts }) => {
    const list = Object.entries(parts).map(([part, x]) => `${part} ${ms(Math.max(0, x))}`);
    const tail = list.length > 0 ? `; ${list.join(', ')}` : '';
    return `Cost at ${name}: ${ms(half.frame)} ms at 50% sharp, ${ms(full.frame)} at 100%, processor ${ms(half.own)}${tail}`;
  });
  if (late.length > 0)
    lines.push(
      `Same after the flight: ${late.map((s) => `${s.name} ${ms(s.half.frame)} and ${ms(s.full.frame)} ms`).join(', ')}`,
    );
  return lines;
}

/** The sharpness at which the dearest place just fits into a frame, or `least`. Its cost goes with the number of dots. */
export function steady(list: readonly Spot[], least: number): number {
  const all = list.map(({ half, full }) => {
    const perAll = Math.max(0.01, (full.frame - half.frame) / (1 - COSTS.sharp ** 2));
    const rest = full.frame - perAll;
    return Math.sqrt(Math.max(0, (COSTS.room - rest) / perAll));
  });
  return Math.max(least, Math.min(1, ...all));
}

const later = (wait: number) => new Promise((done) => setTimeout(done, wait));

/** Times the spots. `fit` sets the sharpness. With `isShort` only whole frames are timed. */
export async function costs(
  world: World,
  fit: (sharp: number) => void,
  isShort: boolean,
  scale = 1,
): Promise<Spot[]> {
  const { spots, high, before, each, sharp } = COSTS;
  const batch = scale < 1 ? 1 : COSTS.batch;
  const frame = (dt: number) => {
    world.step(dt, null);
    world.feed();
    world.compute();
    world.render();
  };
  const time = async (): Promise<Cost> => {
    // One batch goes by uncounted: a change may need new pictures or programs.
    frame(0);
    await world.done();
    let [frames, own] = [0, 0];
    const start = performance.now();
    do {
      const from = performance.now();
      for (let i = 0; i < batch; i++) frame(0);
      own += performance.now() - from;
      frames += batch;
      await world.done();
    } while (performance.now() - start < each * 1000 * scale);
    return { frame: (performance.now() - start) / frames, own: own / frames };
  };
  const out: Spot[] = [];
  for (const { name, at } of [...spots, high]) {
    fit(sharp);
    const steps = Math.max(1, Math.round(before * scale * 60));
    world.flight.setRound(at - steps / 60);
    for (let i = 0; i < steps; i++) {
      frame(1 / 60);
      if (i % batch === 0) await world.done();
    }
    // The ground has to be whole, or there would be less of it to draw.
    for (let i = 0; i < 600 && world.pieces.missing > 0; i++) {
      world.step(0, null);
      world.feed(16);
      await later(16);
    }
    const half = await time();
    const parts: Spot['parts'] = {};
    if (!isShort && name !== high.name)
      for (const part of PARTS) {
        world.off.add(part);
        parts[part] = half.frame - (await time()).frame;
        world.off.delete(part);
      }
    fit(1);
    out.push({ name, half, full: await time(), parts });
  }
  return out;
}
