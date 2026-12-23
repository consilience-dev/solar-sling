import {
  AddEquation,
  AdditiveBlending,
  CustomBlending,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  Mesh,
  NoBlending,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  RawShaderMaterial,
  type Texture,
  Vector2,
  type Vector3,
} from 'three';
import type { BackdropSpec } from '@/contracts';
import type { RenderContext } from '../../core/types';
import type { Parts } from '../../core/views';
import { createBake } from './bake';
import { EXTENT, LAYERS, type ParallaxLayer, scatterStars, viewWindow } from './compose';
import layerFrag from './layer.frag.glsl?raw';
import layerVert from './layer.vert.glsl?raw';
import starsFrag from './stars.frag.glsl?raw';
import starsVert from './stars.vert.glsl?raw';

const TUNING = {
  /** Drawn before everything else in the scene, in this order. */
  renderOrder: { sky: -1000, farStars: -999, veil: -998, nearStars: -997 },
  /** Vertex grid that carries the slow drift. */
  grid: { x: 24, y: 14 },
  /** Drift amplitude in backdrop units. Stays inside the guard band of `viewWindow`. */
  drift: { sky: 0.003, veil: 0.006 },
  twinkle: 0.14,
} as const;

export interface Backdrop {
  /** Add to the scene once. It covers the whole view whatever the camera does. */
  object: Object3D;
  /** `viewHeight` is the visible height of the gameplay plane in world units. */
  update(cameraPos: Vector3, viewHeight: number, time: number): void;
  /** Dims the painting (not the stars) for scenes with small bright things in front. 1 = as painted. */
  setBrightness(gain: number): void;
  dispose(): void;
}

interface LayerMesh {
  mesh: Mesh;
  parallax: ParallaxLayer;
  shift: Vector2;
  span: Vector2;
  time: IUniform<number>;
}

/** Paints a backdrop for the spec, now, and returns the layers that show it. */
export function createBackdrop(spec: BackdropSpec, ctx: RenderContext): Backdrop {
  const backdrop = createUnpaintedBackdrop(spec, ctx);
  for (const _ of backdrop.painting());
  return backdrop;
}

/** The same, but run `painting` to its end before it is shown. One step per frame keeps the frames short. */
export function createUnpaintedBackdrop(
  spec: BackdropSpec,
  ctx: RenderContext,
): Backdrop & { painting(): Parts } {
  const bake = createBake(spec, ctx);
  const canvas = ctx.renderer.domElement;
  const repaint = () => bake.paint();
  canvas.addEventListener('webglcontextrestored', repaint);

  const group = new Group();
  group.name = 'backdrop';
  const layers: LayerMesh[] = [];
  const grid = new PlaneGeometry(2, 2, TUNING.grid.x, TUNING.grid.y);

  const add = (name: keyof typeof LAYERS, mesh: Mesh) => {
    mesh.name = `backdrop-${name}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = TUNING.renderOrder[name];
    const { uShift, uSpan, uTime } = (mesh.material as RawShaderMaterial).uniforms;
    layers.push({
      mesh,
      parallax: LAYERS[name],
      shift: uShift!.value,
      span: uSpan!.value,
      time: uTime as IUniform<number>,
    });
    group.add(mesh);
  };

  const viewUniforms = () => ({
    uExtent: { value: new Vector2(EXTENT.x, EXTENT.y) },
    uShift: { value: new Vector2() },
    uSpan: { value: new Vector2(1, 1) },
    uTime: { value: 0 },
  });

  const gain = { value: 1 };

  // `transparent` stays false on every layer: three.js draws transparent objects after all opaque
  // ones, which would put stars in front of the planets.
  const painted = (texture: Texture, drift: number, opaque: boolean) =>
    new Mesh(
      grid,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: layerVert,
        fragmentShader: layerFrag,
        uniforms: {
          ...viewUniforms(),
          uDrift: { value: drift },
          uGain: gain,
          tLayer: { value: texture },
        },
        depthTest: false,
        depthWrite: false,
        ...(opaque
          ? { blending: NoBlending }
          : {
              blending: CustomBlending,
              blendEquation: AddEquation,
              blendSrc: OneFactor,
              blendDst: OneMinusSrcAlphaFactor,
            }),
      }),
    );

  const stars = (layer: 'far' | 'near') => {
    const field = scatterStars(spec, layer);
    const geometry = new InstancedBufferGeometry();
    const plane = new PlaneGeometry(2, 2);
    geometry.setIndex(plane.index);
    geometry.setAttribute('position', plane.getAttribute('position'));
    geometry.setAttribute('aStar', new InstancedBufferAttribute(field.star, 4));
    geometry.setAttribute('aLight', new InstancedBufferAttribute(field.light, 4));
    geometry.instanceCount = field.count;
    return new Mesh(
      geometry,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: starsVert,
        fragmentShader: starsFrag,
        uniforms: {
          ...viewUniforms(),
          uResolution: ctx.shared.uResolution,
          uTwinkle: { value: ctx.quality.reducedFlashing ? 0 : TUNING.twinkle },
        },
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
  };

  add('sky', painted(bake.sky, TUNING.drift.sky, true));
  add('farStars', stars('far'));
  add('veil', painted(bake.veil, TUNING.drift.veil, false));
  add('nearStars', stars('near'));

  return {
    object: group,
    painting: bake.painting,
    update(cameraPos, viewHeight, time) {
      const { x, y } = ctx.shared.uResolution.value;
      const aspect = x / Math.max(y, 1);
      for (const layer of layers) {
        const v = viewWindow(layer.parallax, cameraPos.x, cameraPos.y, viewHeight, aspect);
        layer.shift.set(v.shiftX, v.shiftY);
        layer.span.set(v.spanX, v.spanY);
        layer.time.value = time;
      }
    },
    setBrightness(value) {
      gain.value = value;
    },
    dispose() {
      canvas.removeEventListener('webglcontextrestored', repaint);
      for (const { mesh } of layers) {
        mesh.geometry.dispose();
        (mesh.material as RawShaderMaterial).dispose();
      }
      bake.dispose();
      group.removeFromParent();
    },
  };
}
