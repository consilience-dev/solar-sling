import {
  BackSide,
  type BufferGeometry,
  Color,
  DoubleSide,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  Mesh,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { StationVisual } from '@/contracts';
import { derive, makeRng } from '@/core/prng';
import type { BodyViewFactory } from '../../core/types';
import { LIGHT_CHUNK, LightRig } from '../asteroid/lights';
import { buildBeacon } from './beacon';
import { buildDiner, STAR_AT } from './diner';
import glowFrag from './glsl/glow.frag.glsl?raw';
import glowVert from './glsl/glow.vert.glsl?raw';
import outlineFrag from './glsl/outline.frag.glsl?raw';
import outlineVert from './glsl/outline.vert.glsl?raw';
import rigChunk from './glsl/rig.glsl?raw';
import stationFrag from './glsl/station.frag.glsl?raw';
import stationVert from './glsl/station.vert.glsl?raw';
import { buildKiosk } from './kiosk';
import type { Glow, StationModel } from './model';

const TUNING = {
  outlinePx: 1.7,
  minOutlinePx: 0.9,
  referenceHeight: 1080,
  swayRate: 0.35,
  lampStrength: 1,
};

const TAU = Math.PI * 2;

function glowGeometry(glows: readonly Glow[]): BufferGeometry {
  const quad = new PlaneGeometry(2, 2);
  const geometry = new InstancedBufferGeometry().copy(
    quad as BufferGeometry as InstancedBufferGeometry,
  );
  quad.dispose();
  const attribute = (size: number, of: (g: Glow) => number[]) =>
    new InstancedBufferAttribute(new Float32Array(glows.flatMap(of)), size);
  geometry.setAttribute(
    'aAt',
    attribute(3, (g) => [...g.at]),
  );
  geometry.setAttribute(
    'aToward',
    attribute(4, (g) => [...(g.toward ?? [0, 0, 1]), g.length ?? 0]),
  );
  geometry.setAttribute(
    'aGlow',
    attribute(4, (g) => [...new Color(g.color).multiplyScalar(g.strength).toArray(), g.size]),
  );
  geometry.setAttribute(
    'aRig',
    attribute(1, (g) => [g.rig]),
  );
  geometry.instanceCount = glows.length;
  return geometry;
}

const BUILDERS: Record<StationVisual['style'], (seed: number) => StationModel> = {
  diner: (seed) => buildDiner(makeRng(derive(seed, 'diner'))),
  kiosk: buildKiosk,
  beacon: buildBeacon,
};

/** Diner, kiosk or beacon. Three draw calls: outline, solid, glow. */
export const createStation: BodyViewFactory<StationVisual> = (_body, visual, ctx) => {
  ctx.registerChunk(...LIGHT_CHUNK);
  ctx.registerChunk('station-rig', rigChunk);
  const model = BUILDERS[visual.style](visual.seed);
  const rng = makeRng(derive(visual.seed, 'station-clock'));
  const start = { ring: rng.float(), rotor: rng.float(), sway: rng.float() };
  const rig = new LightRig();
  const turn = new Vector3();
  const lamp = new Vector4();
  const u = {
    uTurn: { value: turn },
    uLift: { value: 0 },
    uSignAt: { value: new Vector3(...model.signAt) },
    uRotorAt: { value: new Vector2(...model.rotorAt) },
    uLampAt: { value: lamp },
    uLampColor: { value: new Color(model.lamp.color).multiplyScalar(TUNING.lampStrength) },
    uCalm: { value: 0 },
    uSeed: { value: rng.range(0, 50) },
    uOutlinePx: { value: TUNING.outlinePx },
  };
  const uniforms: Record<string, IUniform> = { ...ctx.shared, ...rig.uniforms, ...u };
  const { surface, outline } = model.parts.build();
  const material = (vertex: string, fragment: string) =>
    new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms,
      defines: { STAR_AT: `vec2(${STAR_AT[0]}, ${STAR_AT[1]})` },
      vertexShader: ctx.glsl(vertex),
      fragmentShader: ctx.glsl(fragment),
    });
  const ink = material(outlineVert, outlineFrag);
  ink.side = BackSide;
  const solid = material(stationVert, stationFrag);
  // Walls seen exactly edge-on have runaway depth slopes and could flash through a roof as a one-pixel line.
  // A slope-scaled offset sends them backwards instead.
  solid.polygonOffset = true;
  solid.polygonOffsetFactor = 1;
  const glow = material(glowVert, glowFrag);
  glow.side = DoubleSide;
  glow.transparent = true;
  // The shader writes alpha 0, so this blend simply adds light.
  glow.premultipliedAlpha = true;
  glow.depthWrite = false;

  const object = new Object3D();
  object.name = `station-${visual.style}`;
  const body = new Object3D();
  object.add(body);
  const meshes = [
    new Mesh(outline, ink),
    new Mesh(surface, solid),
    new Mesh(glowGeometry(model.glows), glow),
  ];
  meshes.forEach((mesh, i) => {
    mesh.name = ['outline', 'solid', 'glow'][i]!;
    mesh.renderOrder = i;
    mesh.frustumCulled = false;
    body.add(mesh);
  });
  if (model.mat) {
    // Found by name by whoever flies a ship here.
    const mat = new Object3D();
    mat.name = 'landing-mat';
    mat.position.fromArray(model.mat);
    body.add(mat);
  }
  const lampAt = new Vector3();

  return {
    object,
    update(frame, radius) {
      const t = frame.time;
      const [transit, cruise] = model.lift;
      const lift = transit + (cruise - transit) * Math.min(Math.max(frame.modeBlend, 0), 1);
      u.uLift.value = lift;
      body.rotation.x = lift;
      body.position.y = model.shift * radius;
      body.scale.setScalar(radius);
      turn.set(
        model.sway * Math.sin(TAU * start.sway + t * TUNING.swayRate),
        TAU * ((start.ring + t * model.ringRate) % 1),
        TAU * ((start.rotor + t * model.rotorRate) % 1),
      );
      u.uCalm.value = ctx.quality.reducedFlashing ? 1 : 0;
      const height = ctx.shared.uResolution.value.y;
      u.uOutlinePx.value = Math.max(
        TUNING.minOutlinePx,
        (TUNING.outlinePx * height) / TUNING.referenceHeight,
      );
      rig.update(frame.lights, frame.camera);

      object.updateWorldMatrix(true, true);
      lampAt.fromArray(model.lamp.at);
      if (model.lamp.onSign) {
        lampAt.applyAxisAngle(X_AXIS, -lift).add(u.uSignAt.value);
      }
      lampAt.applyMatrix4(body.matrixWorld);
      lamp.set(lampAt.x, lampAt.y, lampAt.z, model.lamp.reach * radius);
    },
    dispose() {
      object.removeFromParent();
      for (const mesh of meshes) mesh.geometry.dispose();
      for (const m of [ink, solid, glow]) m.dispose();
      object.clear();
    },
  };
};

const X_AXIS = new Vector3(1, 0, 0);
