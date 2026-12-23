import { Color, GLSL3, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { ShotContext } from '../../core/types';
import common from '../glsl/ship-common.glsl?raw';
import source from './backdrop.glsl?raw';

/** Painted stand-in sky for the ship's own shots. The game uses the real backdrops. */
const PALETTES = {
  violet: ['#0c0518', '#2b1466', '#8a3fd6', '#d98cff', '#ffb38a'],
  teal: ['#050a20', '#0a3f5c', '#1596b8', '#6fe3f2', '#ff9fb8'],
  amber: ['#120a03', '#5a3208', '#d9861b', '#ffc65c', '#9fd8ff'],
};

export function paintedBackdrop(
  shot: Pick<ShotContext, 'ctx' | 'width' | 'height'>,
  opts: {
    palette: keyof typeof PALETTES;
    seed: number;
    gain?: number;
    glow?: [number, number, number];
  },
): Mesh {
  shot.ctx.registerChunk('ship-common', common);
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uSize: { value: new Vector2(shot.width, shot.height) },
      uPal: { value: PALETTES[opts.palette].map((hex) => new Color(hex)) },
      uSeed: { value: opts.seed },
      uGain: { value: opts.gain ?? 1 },
      uGlow: { value: new Vector3(...(opts.glow ?? [0, 0, 0])) },
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: shot.ctx.glsl(source),
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}
