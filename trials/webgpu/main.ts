import { loadMars } from './fetching';
import type { Hand } from './flight';
import { Helpers } from './helpers';
import { Meter } from './meter';
import { Ui } from './ui';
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

/** Which keys are down, as what they mean for the ship. */
function listen(on: { tour(): void; hide(): void }): () => Hand {
  const down = new Set<string>();
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'KeyT') on.tour();
    if (e.code === 'KeyH') on.hide();
    down.add(e.code);
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => down.clear());
  const is = (...codes: string[]) => (codes.some((c) => down.has(c)) ? 1 : 0);
  return () => ({
    turn: is('ArrowRight', 'KeyD') - is('ArrowLeft', 'KeyA'),
    climb: is('ArrowUp') - is('ArrowDown'),
    push: is('KeyW') - is('KeyS'),
  });
}

/** The page as a person sees it. */
async function fly(world: World, ui: Ui): Promise<void> {
  const width = () => Math.max(2, innerWidth * Math.min(2, devicePixelRatio));
  const height = () => Math.max(2, innerHeight * Math.min(2, devicePixelRatio));
  const meter = new Meter(Meter.first(width(), height()));
  const fit = () => world.resize(width(), height(), meter.sharp);
  fit();
  addEventListener('resize', fit);
  await world.ready;
  world.flight.setRound(0);
  // The ground under the start, before anything is shown.
  for (let i = 0; i < 1200; i++) {
    world.step(0, null);
    world.feed(16);
    if (i > 5 && world.pieces.missing === 0) break;
    await later(16);
  }
  world.compute();
  world.render();
  await world.done();
  ui.begin({
    sharp: (share) => {
      meter.isAuto = share === null;
      meter.sharp = share ?? Meter.first(width(), height());
      fit();
    },
    herd: (count) => {
      world.herd.size = count;
    },
  });
  const hand = listen({
    tour: () => world.flight.setRound(world.flight.time),
    hide: () => ui.toggle(),
  });
  const card = (world.renderer.backend as unknown as { device: GPUDevice }).device.adapterInfo;
  const about = () =>
    `${[card?.vendor, card?.architecture, card?.description].filter(Boolean).join(' ') || 'unknown card'}, screen ${Math.round(width())} x ${Math.round(height())}, ${world.herd.size} animals`;
  let before = performance.now();
  let told = 0;
  let isTold = false;
  let wasByHand = false;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const ms = now - before;
    before = now;
    if (meter.frame(ms)) fit();
    const dt = Math.min(0.1, ms / 1000);
    world.step(dt, hand());
    world.feed();
    world.compute();
    world.render();
    if (world.flight.isByHand !== wasByHand) {
      wasByHand = world.flight.isByHand;
      ui.hand(wasByHand);
    }
    if (now - told > 250) {
      told = now;
      ui.show(meter, `${canvas.width} x ${canvas.height}`);
    }
    if (meter.isDone && !isTold) {
      isTold = true;
      ui.result(meter, about());
    }
  };
  requestAnimationFrame(frame);
}

async function go(): Promise<void> {
  const ui = new Ui(document.querySelector<HTMLElement>('#page')!);
  if (!query.has('still'))
    ui.say(
      'Loading Mars',
      'Fetching the measured heights of the canyon, about 21 MB. They come from NASA and the USGS.',
    );
  if (!navigator.gpu) {
    ui.say(
      'This browser has no WebGPU',
      'Please open this page in Chrome or Edge, or in Safari 26 or newer.',
    );
    throw new Error('no WebGPU here');
  }
  const renderer = await makeRenderer(canvas).catch((e: Error) => {
    ui.say(
      'WebGPU did not start',
      'The browser has it, but gave no graphics card. Try Chrome, and check that graphics acceleration is on in its settings.',
    );
    throw e;
  });
  const { spec, paint, colors } = await loadMars(() => {});
  const fail = (words: string) => {
    ui.say('Something stopped', words);
    console.error(words);
  };
  const helpers = new Helpers(spec, paint, fail);
  const world = new World(renderer, spec, colors, helpers);
  (window as unknown as { __world: unknown }).__world = world;
  if (!query.has('still')) {
    const { device } = renderer.backend as unknown as { device: GPUDevice };
    device.lost.then(({ message }) => fail(`The graphics card gave up: ${message}`));
    ui.say(
      'Building the canyon',
      'Rock, sand and the ground under the ship. This takes some seconds.',
    );
    await fly(world, ui);
    return;
  }
  const t0 = performance.now();
  const url = await still(world);
  const out = { url, ms: performance.now() - t0, pieces: world.pieces.show.length };
  (window as unknown as { __out: unknown }).__out = out;
}
go().catch((e: Error) => {
  (window as unknown as { __out: unknown }).__out = { error: String(e?.stack ?? e) };
});
