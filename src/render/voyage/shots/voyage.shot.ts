import type { FrameInfo } from '@/contracts';
import { ground, voyage } from '@/sim';
import { defaultQuality } from '../../core/quality';
import type { ShotContext, ShotDef } from '../../shots/types';
import { OwnTiles, openVoyage, sunOf } from '..';

/** Pieces that one frame may build, and frames for all the ground to come in and lie still. */
const PIECES = 1000;
const FRAMES = 40;
/** Budget of the flight view, docs/plan/02-tech-architecture.md section 6, and room for the ground. */
const MAX_DRAW_CALLS = 420;

/** A star that nobody drew, with a living world and a giant. */
const MADE = '1-1597';

interface Take {
  body: string;
  height: number;
  /** Degrees below level that the nose points. */
  down?: number;
  /** m/s straight on. */
  speed?: number;
  look?: [number, number];
  /** Longitude and latitude. Without it, the body's own place to land. */
  place?: [number, number];
}

/** Without the measured maps, which are files of the page: the ground here is what the rules make up by themselves. */
async function shoot(shot: ShotContext, take: Take): Promise<void> {
  voyage.openSystem(MADE);
  const { game, view } = await openVoyage(shot.canvas, defaultQuality('high'), shot.renderer);
  game.resize(shot.width, shot.height, 1);
  const planets = voyage.SYSTEMS.flatMap(({ bodies }) =>
    bodies.flatMap((body) => {
      const world = ground.groundFor(body);
      if (!world) return [];
      const { files: _, paint, ...spec } = world;
      return { ...{ body: body.id, paint, sun: sunOf(body) }, spec: { ...spec, maps: [] } };
    }),
  );
  const own = new Map(planets.map((p) => [p.body, new ground.Ground(p.spec)]));
  const grounds = (id: string) => own.get(id);
  view.load({ tiles: new OwnTiles(planets, PIECES), maps: {}, grounds });
  const state = voyage.createVoyage(take.body, grounds, take.height, take.place);
  const lean = Math.tan(((take.down ?? 0) * Math.PI) / 180);
  state.nose = voyage.unitOf(state.nose.map((x, i) => x - lean * state.up[i]!) as voyage.Vec);
  state.v = state.nose.map((x) => x * (take.speed ?? 0)) as voyage.Vec;
  view.look(...(take.look ?? [0, 0]));
  let frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
  for (let i = 0; i < FRAMES; i++) {
    frame = { alpha: 1, dt: 1 / 60, time: i / 10 };
    view.update(state, frame, null);
    if (i > 8 && view.status.waiting === 0 && !take.look) break;
  }
  view.update(state, { ...frame, time: frame.time + 1 }, null);
  game.render(frame);
  const { drawCalls } = game.stats();
  if (drawCalls > MAX_DRAW_CALLS) throw new Error(`${drawCalls} draw calls`);
}

const take = (id: string, t: Take): ShotDef => ({
  id: `voyage-${id}`,
  expect: { maxClipped: 0.08 },
  setup: (shot) => shoot(shot, t),
});

/** Each world whole, for the inventory of assets, from as many of its radii above the ground. */
const BALL = { radii: 1.6, down: 86, aside: 40, latitude: 12 };
/** Where it is day, a little aside, so that its shape shows. */
const sunny = (body: string): [number, number] => {
  const [x, , z] = sunOf(voyage.findBody(body).body);
  return [(Math.atan2(x, z) * 180) / Math.PI + BALL.aside, BALL.latitude];
};
/** One of each kind of world that the generator makes, by its place in the made system. */
const KINDS = { bare: '0', smallGas: '2', desert: '3', living: '4', giant: '5', icy: '5-0' };
const kinds = Object.entries(KINDS).map(([kind, place]): ShotDef => {
  const id = `${MADE}-${place}`;
  return {
    ...take(`kind-${kind}`, { body: id, height: 0 }),
    setup: (shot) => {
      voyage.openSystem(MADE);
      const { radius } = voyage.findBody(id).body;
      const height = BALL.radii * radius;
      return shoot(shot, { ...{ body: id, height, down: BALL.down }, place: sunny(id) });
    },
  };
});
const balls = voyage.SYSTEMS.flatMap((system) => system.bodies).map((body) =>
  take(`world-${body.id}`, {
    ...{ body: body.id, height: BALL.radii * body.radius, down: BALL.down },
    ...(body.kind !== 'star' && { place: sunny(body.id) }),
  }),
);

export default [
  ...balls,
  ...kinds,
  take('proxima-low', { body: 'proxima-b', height: 2500, down: 8 }),
  take('proxima-air', { body: 'proxima-b', height: 90_000, down: 25 }),
  take('proxima-ball', { body: 'proxima-b', height: 9e6, down: 70 }),
  take('moon', { body: 'moon', height: 60_000, down: 15 }),
  take('jupiter', { body: 'jupiter', height: 9e7, down: 60 }),
  take('jupiter-clouds', { body: 'jupiter', height: 45_000, down: 14, place: [-60, 20] }),
  take('jupiter-inside', { body: 'jupiter', height: -60_000, place: [-60, 20] }),
  take('saturn', { body: 'saturn', height: 2.6e8, down: 80, place: [-20, 12] }),
  take('europa', { body: 'europa', height: 40_000, down: 25, place: [-150, 10] }),
  take('living-low', { body: `${MADE}-4`, height: 1200, down: 10 }),
  take('fast', { body: 'mars', height: 3e8, speed: 5e8 }),
] satisfies ShotDef[];
