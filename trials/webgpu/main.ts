import { loadMars } from './fetching';
import { Helpers } from './helpers';
import { makeRenderer, World } from './world';

const query = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#picture')!;
const later = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** One picture for a check without a graphics card: everything is waited for, and `run` seconds go by before it. */
async function still(world: World): Promise<string> {
  const at = Number(query.get('t') ?? 0);
  const run = Number(query.get('run') ?? 0);
  world.resize(Number(query.get('w') ?? 960), Number(query.get('h') ?? 540), 1);
  await world.ready;
  world.flight.setRound(at - run);
  world.flight.stand = query.get('stand')?.split(',').map(Number) ?? null;
  for (let i = 0; i < 4000; i++) {
    world.step(0, null);
    world.feed(64);
    if (world.pieces.missing === 0 && i > 3) break;
    await later(30);
  }
  const steps = Math.round(run * 30);
  for (let i = 0; i < steps; i++) {
    world.step(1 / 30, null);
    world.feed(64);
    world.compute();
    if (i % 4 === 3) await world.done();
  }
  for (let i = 0; i < 4000 && world.pieces.missing > 0; i++) {
    world.step(0, null);
    world.feed(64);
    await later(30);
  }
  world.time += 5;
  world.step(1e-3, null);
  world.compute();
  world.render();
  await world.done();
  world.render();
  return canvas.toDataURL('image/png');
}

async function go(): Promise<void> {
  const { spec, paint, colors } = await loadMars(() => {});
  const renderer = await makeRenderer(canvas);
  const helpers = new Helpers(spec, paint, (words) => console.error(words));
  const world = new World(renderer, spec, colors, helpers);
  (window as unknown as { __world: unknown }).__world = world;
  if (query.has('still')) {
    const t0 = performance.now();
    const url = await still(world);
    const out = { url, ms: performance.now() - t0, pieces: world.pieces.show.length };
    (window as unknown as { __out: unknown }).__out = out;
  }
}
go().catch((e: Error) => {
  (window as unknown as { __out: unknown }).__out = { error: String(e?.stack ?? e) };
});
