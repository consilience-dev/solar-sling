import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  GLSL3,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Points,
  ShaderMaterial,
} from 'three';
import type { BodyState } from '@/contracts';
import { toOverlay } from '@/render/core/overlay';
import { LAYER_Z, type TransitLayerFactory } from '@/render/transit/layers';
import { transit } from '@/sim';
import frag from './glsl/ghost.frag.glsl?raw';
import vert from './glsl/ghost.vert.glsl?raw';
import type { Swing } from './pilot';

const TUNING = {
  /** Most points a ghost line can have. */
  capacity: 512,
  line: '#d6f7ff',
  gain: '#7dffb0',
};

/**
 * The swing a good pilot would fly, as a dotted line with a mark where to let go and a ghost of the ship that
 * shows where it would be by now. Register it with `registerTransitLayer`.
 */
export function ghostLayer(source: { readonly ghost: Swing | null }): TransitLayerFactory {
  return (_spec, ctx) => {
    const position = new BufferAttribute(new Float32Array(TUNING.capacity * 3), 3);
    const index = Float32Array.from({ length: TUNING.capacity }, (_, i) => i);
    const geometry = new BufferGeometry()
      .setAttribute('position', position)
      .setAttribute('aIndex', new BufferAttribute(index, 1));
    const uniforms = {
      uRelease: { value: 0 },
      uNow: { value: 0 },
      uPixelRatio: { value: 1 },
      // Overlay colours reach the screen as written, so they stay in sRGB.
      uLine: { value: new Color().setStyle(TUNING.line, 'srgb-linear') },
      uGain: { value: new Color().setStyle(TUNING.gain, 'srgb-linear') },
    };
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: vert,
      fragmentShader: frag,
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    const object = toOverlay(new Points(geometry, material));
    object.frustumCulled = false;
    object.visible = false;
    let drawn: Swing | null = null;
    const at: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

    return {
      object,
      update(prev, curr, frame) {
        const swing = source.ghost;
        object.visible = swing !== null;
        if (!swing) return;
        if (swing !== drawn) {
          drawn = swing;
          const count = Math.min(TUNING.capacity, swing.path.length / 2);
          for (let i = 0; i < count; i++)
            position.setXYZ(i, swing.path[2 * i]!, swing.path[2 * i + 1]!, 0);
          position.needsUpdate = true;
          geometry.setDrawRange(0, count);
          uniforms.uRelease.value = swing.releasePoint;
        }
        const t = prev.t + (curr.t - prev.t) * frame.alpha;
        transit.transitSim.bodyState(curr.spec, swing.body, t, at);
        object.position.set(at.x, at.y, LAYER_Z.hazards);
        const tick = prev.tick + (curr.tick - prev.tick) * frame.alpha;
        uniforms.uNow.value = (tick - swing.from) / swing.stride;
        uniforms.uPixelRatio.value = ctx.renderer.getPixelRatio();
      },
      dispose() {
        geometry.dispose();
        material.dispose();
      },
    };
  };
}
