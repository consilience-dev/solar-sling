import { BufferGeometry, type Color, Float32BufferAttribute } from 'three';
import { MarkBatch, type OverlayUniforms } from './batch';
import frag from './glsl/ring.frag.glsl?raw';
import vert from './glsl/ring.vert.glsl?raw';

/** Values match the switch in ring.frag.glsl. */
export const RingKind = {
  Line: 0,
  Double: 1,
  Band: 2,
  Disc: 3,
  Rim: 4,
  Glow: 5,
  Trail: 6,
} as const;
export type RingKind = (typeof RingKind)[keyof typeof RingKind];

const TUNING = { segments: 256, capacity: 220 };
const FULL = 2 * Math.PI;

export interface RingStyle {
  color: Color;
  alpha: number;
  /** Brightness. Above 1 the mark blooms. */
  gain?: number;
  /** Line width in pixels. */
  width?: number;
  /** Dashes per turn, 0 = solid. */
  dashes?: number;
  /** Radians the dashes are turned by. */
  phase?: number;
  /** Strength of the soft light around the line, 0..1. */
  glow?: number;
  /** Pixels between the two lines of a Double. */
  gap?: number;
  start?: number;
  sweep?: number;
}

/** t along the arc in x, inner or outer edge in y. */
function stripGeometry(segments: number): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= segments; i++) {
    position.push(i / segments, 0, 0, i / segments, 1, 0);
    if (i < segments) {
      const k = i * 2;
      index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}

/** Circles, arcs, bands and discs. The curve is evaluated per pixel, so it is round at every zoom. */
export class RingBatch extends MarkBatch {
  constructor(uniforms: OverlayUniforms, order: number) {
    super(
      'rings',
      stripGeometry(TUNING.segments),
      ['iShape', 'iStyle', 'iColor', 'iArc'],
      TUNING.capacity,
      uniforms,
      vert,
      frag,
      order,
    );
  }

  ring(kind: RingKind, x: number, y: number, inner: number, outer: number, s: RingStyle): void {
    if (s.alpha <= 0) return;
    const at = this.slot();
    if (at < 0) return;
    this.write4(at, x, y, inner, outer);
    this.write4(at + 4, kind, s.width ?? 2, s.dashes ?? 0, s.phase ?? 0);
    this.writeColor(at + 8, s.color, s.alpha, s.gain);
    this.write4(at + 12, s.start ?? 0, Math.min(s.sweep ?? FULL, FULL), s.glow ?? 0, s.gap ?? 0);
  }

  /** A comet tail bent around a centre: `head` wide at `angle`, `length` radians long, `tail` its end radius. */
  trail(
    x: number,
    y: number,
    head: number,
    tail: number,
    angle: number,
    /** Signed, rad: which way the tail runs from the head. */
    length: number,
    s: Pick<RingStyle, 'color' | 'alpha' | 'gain' | 'width'>,
  ): void {
    if (s.alpha <= 0 || length === 0) return;
    const at = this.slot();
    if (at < 0) return;
    this.write4(at, x, y, head, tail);
    this.write4(at + 4, RingKind.Trail, s.width ?? 2, 0, 0);
    this.writeColor(at + 8, s.color, s.alpha, s.gain);
    this.write4(at + 12, angle, length, 0, 0);
  }
}
export { stripGeometry };
