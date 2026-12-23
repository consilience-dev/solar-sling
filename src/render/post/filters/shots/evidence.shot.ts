import type { ShotContext, ShotDef } from '../../../shots/types';
import { type Look, openChain } from './frame';
import { nebula, stage } from './scenes';

const EXPECT = { minLuma: 0.02, maxLuma: 0.6, minCoverage: 0.9, maxClipped: 0.1 };

/** Lays parts of finished frames out on a sheet over the canvas. */
function sheet({ ui, width, height }: ShotContext): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  ui.append(canvas);
  const paper = canvas.getContext('2d', { willReadFrequently: true })!;
  paper.imageSmoothingEnabled = false;
  return paper;
}

const FRAMES = 12;
const COLUMNS = 4;
/** World units per frame: 1.5 pixels at 720p, so frames never line up with the pixel grid twice in a row. */
const PAN = 0.2083;

/** Twelve frames of a slow pan, left to right and top to bottom. Strokes must hold their shape from frame to frame. */
const panStrip: ShotDef = {
  id: 'filter-pan-strip',
  expect: EXPECT,
  setup(shot) {
    const paper = sheet(shot);
    const w = shot.width / COLUMNS;
    const h = (shot.height * COLUMNS) / FRAMES;
    const view = nebula(shot);
    const chain = openChain(shot);
    for (let i = 0; i < FRAMES; i++) {
      view.pan(i * PAN);
      chain.draw(view, { painterly: 1 });
      const x = (i % COLUMNS) * w;
      const y = Math.floor(i / COLUMNS) * h;
      paper.drawImage(shot.canvas, 0.38 * shot.width, 0.45 * shot.height, w, h, x, y, w, h);
    }
    chain.dispose();
  },
};

/** The same part of the slingshot stage, twice as large: painterly on the left, pixel mode on the right. */
const overlays: ShotDef = {
  id: 'filter-overlays',
  expect: EXPECT,
  setup(shot) {
    const paper = sheet(shot);
    const view = stage(shot);
    const chain = openChain(shot);
    const w = shot.width / 2;
    const looks: Look[] = [{ painterly: 1 }, { pixel: true }];
    looks.forEach((look, i) => {
      chain.draw(view, look);
      const at = [0.42 * shot.width, 0.26 * shot.height] as const;
      paper.drawImage(shot.canvas, ...at, w / 2, shot.height / 2, i * w, 0, w, shot.height);
    });
    chain.dispose();
  },
};

export default [panStrip, overlays];
