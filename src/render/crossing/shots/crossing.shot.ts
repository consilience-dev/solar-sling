import { Vector3 } from 'three';
import type { FrameInfo, QualityTier } from '@/contracts';
import { defaultQuality } from '../../core/quality';
import { SHAPES } from '../../ship/study/shapes';
import type { ShotContext, ShotDef } from '../../shots/types';
import { type CrossingLook, openCrossing } from '..';
import { type SampleCrossing, sampleCrossing } from '../sample';

const STEP = 1 / 60;
/** Frames before the picture: camera and flip settle, and the sky is painted strip by strip. */
const LEAD = 70;
/** The budget of the flight view. */
const MAX_DRAW_CALLS = 60;
/** A ship of the look studies is made of more materials than the saucer, and draws its surroundings for its metal. */
const HULL_DRAW_CALLS = 30;

interface Take extends Partial<SampleCrossing> {
  /** Seconds aboard at the picture. */
  when: (c: ReturnType<typeof sampleCrossing>) => number;
  look?: [number, number];
  /** Fly all of it first, and fail if anything has to be made ready on the way. */
  whole?: boolean;
  /** The next system has other axes than this one. */
  isTurned?: boolean;
  /** Another view than the canopy's. */
  view?: CrossingLook;
  /** A ship of the look studies in place of today's. */
  hull?: string;
  /** `high` without it. */
  tier?: QualityTier;
}
const K = 1 / 3;
/** The flight before the picture is drawn this many times smaller. */
const FLOWN = 4;
/** On the way up, and on the way down. */
const up = (level: number) => () => level * Math.LN2 * K;
const down = (level: number) => (c: { total: number }) => c.total - level * Math.LN2 * K;

type Opened = Awaited<ReturnType<typeof openCrossing>>;

/** The frames a pilot would notice are those in which a shader is compiled or stars are sent to the graphics card. */
function fly(
  { game, view, paintAll }: Opened,
  crossing: ReturnType<typeof sampleCrossing>,
  { renderer }: ShotContext,
): void {
  const made = () => `${renderer.info.programs?.length} ${renderer.info.memory.geometries}`;
  let known = '';
  // Every part of it, a few pictures each. The first ones build what the picture's own chain needs.
  const { burn, total } = crossing;
  const moments = [-0.2, -0.1, 0.1, 0.4, 0.8, 1.4, 2.2, burn, total / 2 - 0.1, total / 2 + 0.1];
  moments.push(total - burn + 0.1, total - 2, total - 1, total - 0.5, total - 0.2, total + 0.1);
  moments.forEach((seconds, i) => {
    const frame: FrameInfo = { alpha: 1, dt: STEP, time: 10 + seconds };
    view.update(crossing.at(seconds), frame);
    game.render(frame);
    // The sky's painters bring shaders of their own, which are compiled beside the first frames.
    if (i === 0) paintAll();
    if (i === 1) known = made();
    else if (i > 1 && made() !== known)
      throw new Error(`At ${seconds} s something new was made: ${known} became ${made()}`);
  });
  view.jump();
}

async function shoot(shot: ShotContext, take: Take): Promise<void> {
  const { ly = 4.2, short = 4 } = take;
  const opened = await openCrossing(
    shot.canvas,
    defaultQuality(take.tier ?? 'high'),
    shot.renderer,
  );
  const { game, view } = opened;
  game.resize(shot.width, shot.height, 1);
  const crossing = sampleCrossing({ ly, short });
  view.setLook(take.view ?? 'sky');
  if (take.hull) view.setHull(SHAPES[take.hull]!);
  const arrival = { course: new Vector3(0.6, 0, 0.8), up: new Vector3(0, 1, 0) };
  await view.load({ distance: ly, ...(take.isTurned && { arrival }) });
  view.look(...(take.look ?? [0, 0]));
  if (take.whole) {
    // What has to be made does not depend on the size, and small pictures are drawn sooner.
    game.resize(shot.width / FLOWN, shot.height / FLOWN, 1);
    fly(opened, crossing, shot);
    game.resize(shot.width, shot.height, 1);
  }
  const end = take.when(crossing);
  let frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
  for (let i = LEAD; i >= 0; i--) {
    const seconds = end - i * STEP;
    frame = { alpha: 1, dt: i === LEAD ? 0 : STEP, time: 10 + seconds };
    view.update(crossing.at(seconds), frame);
  }
  game.render(frame);
  const { drawCalls } = game.stats();
  if (drawCalls > MAX_DRAW_CALLS + (take.hull ? HULL_DRAW_CALLS : 0))
    throw new Error(`${drawCalls} draw calls`);
}

const crossing = (id: string, take: Take): ShotDef => ({
  id: `crossing-${id}`,
  expect: { maxClipped: 0.08 },
  setup: (shot) => shoot(shot, take),
});

export default [
  ...[0, 1, 2, 4, 6, 7, 8, 10, 11, 12, 14, 20, 24].map((l) =>
    crossing(`up-${String(l).padStart(2, '0')}`, { when: l === 0 ? () => -0.05 : up(l) }),
  ),
  crossing('up-top', { when: (c) => c.burn - 0.05 }),
  crossing('coast-before', { when: (c) => c.total / 2 - 2 }),
  crossing('coast-flip', { when: (c) => c.total / 2 }),
  crossing('coast-after', { when: (c) => c.total / 2 + 2 }),
  ...[14, 11, 7, 4, 2, 1].map((l) =>
    crossing(`down-${String(l).padStart(2, '0')}`, { when: down(l) }),
  ),
  crossing('arrival', { when: (c) => c.total + 0.4, whole: true }),
  crossing('arrival-1000', { ly: 1000, when: (c) => c.total + 0.4, whole: true }),
  ...[3, 5, 6, 8, 10, 14].map((l) =>
    crossing(`dot-${String(l).padStart(2, '0')}`, { when: up(l), view: 'dot' }),
  ),
  crossing('dot-coast', { when: (c) => c.total / 2 - 2, view: 'dot' }),
  crossing('dot-down-05', { when: down(5), view: 'dot' }),
  crossing('dot-arrival', { when: (c) => c.total + 0.4, whole: true, view: 'dot' }),
  ...[0.1, 0.25, 0.4, 0.6, 0.8, 1].map((share) =>
    crossing(`bubble-${share * 100}`, { when: (c) => share * c.burn, view: 'bubble' }),
  ),
  // The burst at the gate and the one before the arrival, with the first of the new ships.
  crossing('bubble-burst', { when: () => 0.3, view: 'bubble', hull: 'saucer' }),
  crossing('bubble-home', {
    when: (c) => c.total - 0.35,
    whole: true,
    view: 'bubble',
    hull: 'saucer',
  }),
  crossing('bubble-ship', { when: (c) => 0.7 * c.burn, view: 'bubble', hull: 'saucer' }),
  crossing('bubble-coast', { when: (c) => c.total / 2, view: 'bubble' }),
  // The axes of the two systems change between these two, and nothing may show it.
  ...[-1, 1].map((side) =>
    crossing(`bubble-middle-${side < 0 ? 'before' : 'after'}`, {
      ...{ when: (c) => c.total / 2 + side * 0.004, view: 'bubble', isTurned: true },
    }),
  ),
  crossing('bubble-after', { when: (c) => c.total / 2 + 0.7, view: 'bubble' }),
  crossing('bubble-down', { when: (c) => c.total - 0.6 * c.burn, view: 'bubble' }),
  crossing('bubble-arrival', { when: (c) => c.total + 0.4, whole: true, view: 'bubble' }),
  crossing('point-85', { when: (c) => 0.85 * c.burn, view: 'point' }),
  crossing('point-100', { when: (c) => c.burn, view: 'point' }),
  crossing('behind-02', { when: up(2), look: [0, 1] }),
];
