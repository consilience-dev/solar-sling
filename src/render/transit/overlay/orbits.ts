import type { Color } from 'three';
import type { OrbitSpec } from '@/contracts';
import { MarkBatch, type OverlayUniforms } from './batch';
import frag from './glsl/orbit.frag.glsl?raw';
import vert from './glsl/orbit.vert.glsl?raw';
import { stripGeometry } from './rings';

const TUNING = { segments: 256, capacity: 48 };

/** Orbit ellipses that glow behind the body and fade along the way back round to it. */
export class OrbitBatch extends MarkBatch {
  constructor(uniforms: OverlayUniforms, order: number) {
    super(
      'orbits',
      stripGeometry(TUNING.segments),
      ['iEllipse', 'iOrbit', 'iColor'],
      TUNING.capacity,
      uniforms,
      vert,
      frag,
      order,
    );
  }

  orbit(
    focusX: number,
    focusY: number,
    o: OrbitSpec,
    eccentricAnomaly: number,
    /** The line stops this far from the body's centre, su. */
    clear: number,
    color: Color,
    alpha: number,
  ): void {
    const at = this.slot();
    if (at < 0) return;
    this.write4(at, focusX, focusY, o.a, o.e);
    this.write4(at + 4, o.argPeri, o.dir, eccentricAnomaly % (2 * Math.PI), clear);
    this.writeColor(at + 8, color, alpha);
  }
}
