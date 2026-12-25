import {
  CustomBlending,
  type DataTexture,
  DoubleSide,
  GLSL3,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import filmFrag from './glsl/film.frag.glsl?raw';
import filmVert from './glsl/film.vert.glsl?raw';
import type { GateKit } from './parts';

/** What is seen through an open gate. */
export const THROUGH = {
  /** A funnel of light with the colours of the sky near light speed. */
  funnel: 0,
  /** A lens that shows the next star. */
  window: 1,
} as const;

const TUNING = {
  /** Half its width, radii. */
  wide: 1.75,
  order: 40,
};

/** The light in the opening and round the gate: one flat sheet. */
export function createFilm({ ctx, uniforms }: GateKit, map: DataTexture, through: number) {
  const own = {
    /** How far from the middle it is free, radii. */
    uHole: { value: 0 },
    /** The eye in the gate's axes, radii, and the width of a pixel there. */
    uEye: { value: new Vector3() },
    uMap: { value: map },
  };
  const material = new ShaderMaterial({
    ...{ name: 'gate-film', glslVersion: GLSL3, uniforms: { ...uniforms, ...own } },
    ...{ vertexShader: ctx.glsl(filmVert), fragmentShader: ctx.glsl(filmFrag) },
    ...{ side: DoubleSide, transparent: true, depthWrite: false },
    ...{ blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
    defines: { THROUGH: through, WIDE: TUNING.wide.toFixed(3) } as Record<string, number | string>,
  });
  const mesh = new Mesh(new PlaneGeometry(2 * TUNING.wide, 2 * TUNING.wide), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = TUNING.order;
  mesh.name = 'gate-film';
  return { mesh, material, own };
}
export type Film = ReturnType<typeof createFilm>;
