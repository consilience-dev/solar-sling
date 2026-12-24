import type { FrameInfo } from '@/contracts';
import { defaultQuality } from '../../core/quality';
import type { ShotContext, ShotDef } from '../../shots/types';
import { openCrossing } from '..';
import { type SampleCrossing, sampleCrossing } from '../sample';

const STEP = 1 / 60;
/** Frames before the picture: camera and flip settle, and the sky is painted strip by strip. */
const LEAD = 70;
/** The budget of the flight view. */
const MAX_DRAW_CALLS = 60;

interface Take extends Partial<SampleCrossing> {
  /** Seconds aboard at the picture. */
  when: (c: ReturnType<typeof sampleCrossing>) => number;
  look?: [number, number];
}
const K = 1 / 3;
/** On the way up, and on the way down. */
const up = (level: number) => () => level * Math.LN2 * K;
const down = (level: number) => (c: { total: number }) => c.total - level * Math.LN2 * K;

async function shoot(shot: ShotContext, take: Take): Promise<void> {
  const { ly = 4.2, short = 4 } = take;
  const { game, view } = await openCrossing(shot.canvas, defaultQuality('high'), shot.renderer);
  game.resize(shot.width, shot.height, 1);
  const crossing = sampleCrossing({ ly, short });
  await view.load({ distance: ly });
  view.look(...(take.look ?? [0, 0]));
  const end = take.when(crossing);
  let frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
  for (let i = LEAD; i >= 0; i--) {
    const seconds = end - i * STEP;
    frame = { alpha: 1, dt: i === LEAD ? 0 : STEP, time: 10 + seconds };
    view.update(crossing.at(seconds), frame);
  }
  game.render(frame);
  const { drawCalls } = game.stats();
  if (drawCalls > MAX_DRAW_CALLS) throw new Error(`${drawCalls} draw calls`);
}

const crossing = (id: string, take: Take): ShotDef => ({
  id: `crossing-${id}`,
  expect: { maxClipped: 0.08 },
  setup: (shot) => shoot(shot, take),
});

export default [
  ...[0, 1, 2, 4, 7, 10, 11, 12, 14, 20].map((l) =>
    crossing(`up-${String(l).padStart(2, '0')}`, { when: l === 0 ? () => -0.05 : up(l) }),
  ),
  crossing('up-top', { when: (c) => c.burn - 0.05 }),
  crossing('coast-before', { when: (c) => c.total / 2 - 2 }),
  crossing('coast-flip', { when: (c) => c.total / 2 }),
  crossing('coast-after', { when: (c) => c.total / 2 + 2 }),
  ...[14, 11, 7, 4, 2, 1].map((l) =>
    crossing(`down-${String(l).padStart(2, '0')}`, { when: down(l) }),
  ),
  crossing('arrival', { when: (c) => c.total + 0.4 }),
  crossing('arrival-1000', { ly: 1000, when: (c) => c.total + 0.4 }),
  crossing('behind-02', { when: up(2), look: [0, 1] }),
];
