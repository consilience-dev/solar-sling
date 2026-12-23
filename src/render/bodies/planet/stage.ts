import {
  type Camera,
  Color,
  GLSL3,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { BodySpec, PlanetVisual } from '@/contracts';
import type { Vec3 } from '@/contracts/math';
import { makeRng } from '@/core/prng';
import type { LightInfo, SharedUniforms, ShotContext, ShotDef } from '../../core/types';
import { planetGlsl } from './chunks';
import { randomPlanetVisual } from './presets';
import backdropFrag from './shaders/shotBackdrop.frag.glsl?raw';
import { createPlanetView } from './view';

/** Test-page helpers for this folder's shots. Game code does not use them. */

const TUNING = { time: 12, far: 400, sunDistance: 300 };

/** Linear, largest channel 1. */
export const SUN_5800 = new Color(1, 0.91, 0.8);

export interface PlacedPlanet {
  class: PlanetVisual['class'];
  /** Index into the class palettes, so shots keep their colours when presets change order. */
  palette: PlanetVisual['palette'];
  seed: number;
  at: readonly [number, number, number];
  radius: number;
  look?: Partial<PlanetVisual>;
  kind?: 'planet' | 'moon';
}

export function sun(
  at: readonly [number, number, number],
  color: Color = SUN_5800,
  intensity = 1,
): LightInfo {
  return { position: new Vector3(...at), color, intensity, radius: 10 };
}

export function sunFrom(x: number, y: number, z: number): LightInfo {
  const p = new Vector3(x, y, z).normalize().multiplyScalar(TUNING.sunDistance);
  return sun([p.x, p.y, p.z]);
}

function planetBody(p: PlacedPlanet, id: number): { body: BodySpec; visual: PlanetVisual } {
  const visual: PlanetVisual = {
    ...randomPlanetVisual(makeRng(p.seed), p.class),
    rings: null,
    cityLights: false,
    palette: p.palette,
    ...p.look,
  };
  const body: BodySpec = {
    id,
    kind: p.kind ?? 'planet',
    name: `${p.class}-${id}`,
    parent: -1,
    orbit: null,
    radius: p.radius,
    mass: 0.01,
    collide: 'bounce',
    damage: 1,
    anchor: null,
    heat: null,
    scoop: null,
    spin: null,
    decay: null,
    pulsation: null,
    visual,
  };
  return { body, visual };
}

/** Straight-down orthographic camera, as in Transit. `height` is the visible world height. */
export function mapCamera(shot: ShotContext, height: number): OrthographicCamera {
  const halfH = height / 2;
  const halfW = (halfH * shot.width) / shot.height;
  const camera = new OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, TUNING.far);
  camera.position.set(0, 0, 100);
  return camera;
}

export function heroCamera(
  shot: ShotContext,
  from: readonly [number, number, number],
  target: readonly [number, number, number],
  fov = 35,
): PerspectiveCamera {
  const camera = new PerspectiveCamera(fov, shot.width / shot.height, 0.1, TUNING.far);
  camera.position.set(...from);
  camera.lookAt(...target);
  return camera;
}

export interface PlanetScene {
  planets: readonly PlacedPlanet[];
  lights: readonly LightInfo[];
  camera: Camera;
  modeBlend: number;
  /** Speed of the observer along -Z, as a fraction of light speed. */
  beta?: number;
}

/**
 * The relativity code is a separate item. Found by pattern, so these shots also run without it
 * (a moving shot then shows the scene at rest).
 */
const relativity = Object.values(
  import.meta.glob<{
    installRelativityLUTs(shared: SharedUniforms): void;
    setRelativity(shared: SharedUniforms, beta: Vec3, cam: Vec3, exact: boolean): void;
  }>('../../relativity/uniforms.ts', { eager: true }),
)[0];

export function presentPlanets(shot: ShotContext, spec: PlanetScene): void {
  if (relativity && spec.beta) {
    relativity.installRelativityLUTs(shot.ctx.shared);
    relativity.setRelativity(
      shot.ctx.shared,
      { x: 0, y: 0, z: -spec.beta },
      spec.camera.position,
      false,
    );
  }
  const scene = new Scene();
  const backdrop = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      glslVersion: GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms: { ...shot.ctx.shared, uPixelRadius: { value: 1e4 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: planetGlsl(shot.ctx, backdropFrag),
    }),
  );
  backdrop.renderOrder = -1;
  backdrop.frustumCulled = false;
  scene.add(backdrop);
  spec.camera.updateMatrixWorld(true);
  spec.planets.forEach((p, i) => {
    const { body, visual } = planetBody(p, i);
    const view = createPlanetView(body, visual, shot.ctx);
    view.object.position.set(...p.at);
    scene.add(view.object);
    view.update(
      {
        time: TUNING.time,
        dt: 0,
        lights: spec.lights,
        camera: spec.camera,
        modeBlend: spec.modeBlend,
      },
      p.radius,
    );
  });
  shot.present(scene, spec.camera);
}

export function planetShot(id: string, build: (shot: ShotContext) => PlanetScene): ShotDef {
  return {
    id,
    expect: { minLuma: 0.02, maxLuma: 0.5, minCoverage: 0.95, maxClipped: 0.02 },
    setup: (shot) => presentPlanets(shot, build(shot)),
  };
}
