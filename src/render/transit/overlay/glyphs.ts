import { type Color, PlaneGeometry } from 'three';
import { MarkBatch, type OverlayUniforms } from './batch';
import { GLYPHS } from './digits';
import frag from './glsl/glyph.frag.glsl?raw';
import vert from './glsl/glyph.vert.glsl?raw';

/** Values match the switch in glyph.frag.glsl. */
export const Glyph = {
  Dot: 0,
  Fuel: 1,
  Snacks: 2,
  Scrap: 3,
  Exotic: 4,
  Boost: 5,
  Hull: 6,
  Arrow: 7,
  BrokenArrow: 8,
  Chevron: 9,
  Beam: 10,
  Streak: 11,
  Diamond: 12,
  Digit: 13,
  Glow: 14,
  Gauge: 15,
  Hoop: 16,
} as const;
export type Glyph = (typeof Glyph)[keyof typeof Glyph];

const TUNING = { capacity: 900, digitAspect: 32 / 44, digitAdvance: 0.62, dotAdvance: 0.34 };

/** Every small mark: icons, arrows, dots, sparks, the tether beam and numbers. Sizes are half extents in su. */
export class GlyphBatch extends MarkBatch {
  constructor(uniforms: OverlayUniforms, order: number) {
    super(
      'glyphs',
      new PlaneGeometry(2, 2),
      ['iPlace', 'iSize', 'iColor'],
      TUNING.capacity,
      uniforms,
      vert,
      frag,
      order,
    );
  }

  /** `turn` is the angle of the glyph's own +x axis. `param` depends on the kind. */
  glyph(
    kind: Glyph,
    x: number,
    y: number,
    halfX: number,
    halfY: number,
    turn: number,
    color: Color,
    alpha: number,
    param = 0,
    glow = 0,
    gain = 1,
  ): void {
    if (alpha <= 0) return;
    const at = this.slot();
    if (at < 0) return;
    this.write4(at, x, y, turn, kind);
    this.write4(at + 4, halfX, halfY, param, glow);
    this.writeColor(at + 8, color, alpha, gain);
  }

  /** One character centred at (x, y) and turned by `turn`. */
  digit(
    ch: string,
    x: number,
    y: number,
    height: number,
    turn: number,
    color: Color,
    alpha: number,
  ) {
    const index = GLYPHS.indexOf(ch);
    const half = height / 2;
    if (index < 0) return;
    this.glyph(Glyph.Digit, x, y, half * TUNING.digitAspect, half, turn, color, alpha, index);
  }

  /** Centred, upright text. `height` in su. */
  text(value: string, x: number, y: number, height: number, color: Color, alpha: number): void {
    const advance = (ch: string) => height * (ch === '.' ? TUNING.dotAdvance : TUNING.digitAdvance);
    let left = x;
    for (const ch of value) left -= advance(ch) / 2;
    for (const ch of value) {
      const step = advance(ch);
      const at = left + step / 2;
      this.digit(ch, at, y, height, 0, color, alpha);
      left += step;
    }
  }
}
