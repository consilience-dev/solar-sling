/** The 2D canvas that the debug views share. It covers the WebGL canvas while a debug view is drawing. */
export interface DebugCanvas {
  readonly element: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** CSS pixels. */
  readonly width: number;
  readonly height: number;
  resize(width: number, height: number, devicePixelRatio: number): void;
  /** Starts a frame: whole canvas in the background colour, CSS pixel units. */
  begin(background: string): void;
}

export const COLORS = {
  space: '#070514',
  anchor: '#6ff2ff',
  gain: '#7dffb0',
  loss: '#ff5a6e',
  hazard: '#ff7a3c',
  text: '#f3f6ff',
  faint: 'rgba(190, 240, 255, 0.16)',
  line: 'rgba(190, 240, 255, 0.4)',
  resource: {
    fuel: '#5cd6ff',
    snacks: '#ff5a48',
    scrap: '#c9d3e0',
    exotic: '#b98aff',
    boost: '#ffd84a',
    hull: '#ff6b8a',
  },
} as const;

const TUNING = { maxPixelRatio: 2 };

export function createDebugCanvas(before: HTMLElement): DebugCanvas {
  const element = document.createElement('canvas');
  element.id = 'debug-view';
  element.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;display:none';
  before.before(element);
  const ctx = element.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('debug views: this browser has no 2D canvas');
  const size = { width: 1, height: 1, ratio: 1 };
  return {
    element,
    ctx,
    get width() {
      return size.width;
    },
    get height() {
      return size.height;
    },
    resize(width, height, devicePixelRatio) {
      size.width = Math.max(1, width);
      size.height = Math.max(1, height);
      size.ratio = Math.min(TUNING.maxPixelRatio, devicePixelRatio || 1);
      element.width = Math.round(size.width * size.ratio);
      element.height = Math.round(size.height * size.ratio);
    },
    begin(background) {
      ctx.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, size.width, size.height);
    },
  };
}

export function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, 2 * Math.PI);
}
