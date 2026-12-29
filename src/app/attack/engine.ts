import { AgXToneMapping, NoToneMapping, WebGLRenderer } from 'three';
import type { Engine, EngineOptions } from '@/app/film/engine';
import { readMoves } from '@/render/story/attack/bridge-crew';
import { drawPane, paneScene } from '@/render/story/attack/pane';
import { PANES, type PaneShot, paneView } from '@/render/story/attack/pane-view';
import { momentOf, SHOT, TAKES } from '@/render/story/attack/script';
import { AttackStage } from '@/render/story/attack/stage';

/** Everything seen from outside the ships, as an engine for the film page. */

const TUNING = {
  /** How bright the reflection of space is in her window. */
  glass: 0.5,
  mirrored: 0.5,
  /** Shots seen through his window. */
  framed: ['62'],
  /** While it gets ready it draws each shot at these shares of its length, this small. */
  tries: [0.1, 0.5, 0.95],
  small: { w: 320, h: 180 },
} as const;
/** When each begins, and whose view of space its glass mirrors: that goes on moving in the second half of one picture. */
const PANE_FROM: Record<PaneShot, { at: number; as: string }> = {
  ...{ '1b': { at: SHOT.s1b, as: '1b' }, '1d': { at: SHOT.s1d, as: '1d' } },
  '1d2': { at: SHOT.s1d + PANES['1d'].long, as: '1d' },
};
const isPane = (id: string): id is PaneShot => id in PANES;

/** The people of the hallway are on the bridge too. Their bodies come from the engine for inside, their steps from here. */
async function alarm(stage: AttackStage, base: string, moves: ArrayBuffer): Promise<void> {
  const get = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r;
  };
  const light = `${base}../inside/crew/light/`;
  const list = await (await get(`${light}people.json`)).json();
  const files = new Map<string, ArrayBuffer>();
  await Promise.all(
    readMoves(moves).people.map(async ({ who }) => {
      files.set(who, await (await get(`${light}${who}.bin`)).arrayBuffer());
    }),
  );
  stage.loadAlarm(moves, (who) => ({ ...list[who], file: files.get(who)! }));
}

/** `stage` is there for measurements: the page never needs it. */
export async function create({
  canvas,
  base,
  onProgress,
}: EngineOptions): Promise<Engine & { stage: AttackStage }> {
  const renderer = new WebGLRenderer({
    ...{ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' },
  });
  renderer.debug.checkShaderErrors = false;
  const stage = new AttackStage(renderer);
  onProgress?.(0.5);
  await stage.loadFire({ heat: `${base}fire-heat.webp`, cover: `${base}fire-cover.webp` });
  const moves = await fetch(`${base}bridge-moves.bin`).catch(() => null);
  if (moves?.ok) await alarm(stage, base, await moves.arrayBuffer());
  const wall = paneScene();
  wall.environment = stage.mirror;
  wall.environmentIntensity = TUNING.mirrored;

  let dur = 1;
  const resize = (w: number, h: number, scale: number) => {
    const [x, y] = [Math.round(w * scale), Math.round(h * scale)];
    renderer.setSize(x, y, false);
    stage.resize(x, y);
  };
  const draw = (id: string, t: number) => {
    const { mode } = stage;
    Object.assign(mode, { view: 'film', style: 'mix' });
    if (isPane(id)) {
      // Space mirrored in the glass, then the hull round it. Mira's canvas lies below and shows through the glass.
      const moment = (t * PANES[id].long) / dur;
      Object.assign(mode, { shot: PANE_FROM[id].as, window: 0, glass: TUNING.glass });
      stage.draw(PANE_FROM[id].at + moment);
      renderer.toneMapping = AgXToneMapping;
      drawPane(renderer, wall, paneView(id, moment), stage.camera.aspect, true);
      renderer.toneMapping = NoToneMapping;
      return;
    }
    const isFramed = (TUNING.framed as readonly string[]).includes(id);
    Object.assign(mode, { shot: id, window: isFramed ? 1 : 0, glass: 0 });
    stage.draw(momentOf(id, t, dur));
  };
  return {
    stage,
    shots: [...Object.keys(PANES), ...TAKES.map((k) => k.shot).filter((k) => !isPane(k))],
    async warm(ids) {
      const { small, tries } = TUNING;
      resize(small.w, small.h, 1);
      for (const [i, id] of ids.entries()) {
        dur = isPane(id) ? PANES[id].long : TAKES.find((k) => k.shot === id)!.long;
        for (const share of tries) draw(id, share * dur);
        onProgress?.(0.5 + (0.5 * (i + 1)) / ids.length);
        await new Promise((done) => setTimeout(done));
      }
    },
    enter(_, info) {
      dur = info.dur;
    },
    draw,
    sleep() {},
    resize,
  };
}
