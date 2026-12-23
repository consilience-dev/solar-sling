import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  type IUniform,
  Matrix3,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { makeRng } from '@/core/prng';
import { resolveIncludes } from '../core/glsl';
import type { RenderContext } from '../core/types';
import fieldHash from './field-hash.glsl?raw';
import gridFrag from './grid.frag.glsl?raw';
import gridVert from './grid.vert.glsl?raw';
import restStub from './rest-stub.glsl?raw';
import skyFrag from './sky.frag.glsl?raw';
import skyVert from './sky.vert.glsl?raw';
import sphereFrag from './sphere.frag.glsl?raw';
import sphereVert from './sphere.vert.glsl?raw';
import starsFrag from './stars.frag.glsl?raw';
import starsVert from './stars.vert.glsl?raw';
import { installRelativityLUTs, setRelativity } from './uniforms';

const TUNING = {
  fovDeg: 75,
  /** Off the origin on purpose, so a shader that forgets the observer's position shows up. */
  observer: [3, -2, 5] as const,
  skyRadius: 900,
  stars: {
    count: 20_000,
    minK: 3000,
    maxK: 30_000,
    /** Exponent on the uniform sample: higher means more cool stars. */
    coolBias: 2.2,
    /** Share and brightness range of each class: tiny, medium, bright. */
    classes: [
      { share: 0.9, lo: 0.03, hi: 0.22 },
      { share: 0.09, lo: 0.3, hi: 1.2 },
      { share: 0.01, lo: 2.5, hi: 9 },
    ],
  },
  grid: { stepDeg: 15, segmentDeg: 0.5 },
  /** `yaw` and `pitch` are degrees from straight ahead; `radius` is in units at `distance`. */
  spheres: [
    { yaw: -30, pitch: 14, distance: 40, radius: 6, paint: [0.85, 0.16, 0.06] },
    { yaw: 80, pitch: -12, distance: 40, radius: 9, paint: [0.1, 0.6, 0.2] },
    { yaw: 152, pitch: 12, distance: 40, radius: 7, paint: [0.08, 0.22, 0.9] },
  ] as const,
  sphereSegments: 96,
  sunDir: [-0.5, 0.7, 0.5] as const,
  galaxyPole: [0.35, 0.9, 0.15] as const,
  exposure: 1,
};

/** Shader constants, injected as #defines. */
const DEFINES = {
  STAR_SIZE_MIN: '4.0',
  STAR_SIZE_GAIN: '9.0',
  STAR_SIZE_MAX: '44.0',
  STAR_CORE_PX: '1.05',
  STAR_HALO: '0.07',
  GLINT_FROM: '2.5',
  GRID_TEMP_K: '5800.0',
  GRID_LEVEL: '0.16',
  GRID_HALF_PX: '1.6',
  SPHERE_BANDS: '14.0',
  SUN_TEMP_K: '5800.0',
  GLOW_LEVEL: '0.05',
  GLOW_TEMP_K: '3800.0',
  NEBULA_COS_INNER: '0.82',
  NEBULA_COS_OUTER: '0.34',
  H_ALPHA: '1.6',
  O_III: '0.75',
  PASCHEN_ALPHA: '0.12',
  LYMAN_ALPHA: '5.0',
  FLOOR_COLOR: 'vec3(0.0016, 0.0016, 0.0075)',
};

const DEG = Math.PI / 180;

/** Unit direction for a yaw to the right and a pitch up from straight ahead (-Z), in degrees. */
export function directionFrom(yaw: number, pitch: number): Vector3 {
  const c = Math.cos(pitch * DEG);
  return new Vector3(c * Math.sin(yaw * DEG), Math.sin(pitch * DEG), -c * Math.cos(yaw * DEG));
}

export interface TestFieldOptions {
  /** Speed along -Z. */
  beta: number;
  /** Look backward instead of along the velocity. */
  rear?: boolean;
  exactBeaming?: boolean;
  /** Compile without the relativity chunk, to compare against it at rest. */
  withoutChunk?: boolean;
}

export interface TestField {
  scene: Scene;
  camera: PerspectiveCamera;
  exposure: number;
  dispose(): void;
}

function starGeometry(seed: number, observer: Vector3): BufferGeometry {
  const { count, minK, maxK, coolBias, classes } = TUNING.stars;
  const rng = makeRng(seed);
  const position = new Float32Array(count * 3);
  const temp = new Float32Array(count);
  const flux = new Float32Array(count);
  const shares = classes.map((c) => c.share);
  for (let i = 0; i < count; i++) {
    const y = rng.range(-1, 1);
    const a = rng.range(0, 2 * Math.PI);
    const s = Math.sqrt(1 - y * y);
    position[i * 3] = observer.x + TUNING.skyRadius * s * Math.cos(a);
    position[i * 3 + 1] = observer.y + TUNING.skyRadius * y;
    position[i * 3 + 2] = observer.z + TUNING.skyRadius * s * Math.sin(a);
    temp[i] = minK * (maxK / minK) ** (rng.float() ** coolBias);
    const { lo, hi } = classes[rng.weighted(shares)]!;
    flux[i] = rng.range(lo, hi);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('aTempK', new Float32BufferAttribute(temp, 1));
  geometry.setAttribute('aFlux', new Float32BufferAttribute(flux, 1));
  return geometry;
}

/** Meridians and parallels as chains of quads, each segment short enough to bend smoothly. */
function gridGeometry(observer: Vector3): BufferGeometry {
  const { stepDeg, segmentDeg } = TUNING.grid;
  const position: number[] = [];
  const other: number[] = [];
  const side: number[] = [];
  const index: number[] = [];
  const at = (yaw: number, pitch: number) =>
    directionFrom(yaw, pitch).multiplyScalar(TUNING.skyRadius).add(observer);
  const segment = (a: Vector3, b: Vector3) => {
    const base = position.length / 3;
    // Seen from the far end the segment runs backward, so `end` flips its left and right.
    for (const [p, q, edge, end] of [
      [a, b, -1, 1],
      [a, b, 1, 1],
      [b, a, -1, -1],
      [b, a, 1, -1],
    ] as const) {
      position.push(p.x, p.y, p.z);
      other.push(q.x, q.y, q.z);
      side.push(edge, end);
    }
    index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  };
  for (let yaw = 0; yaw < 360; yaw += stepDeg)
    for (let p = stepDeg - 90; p < 90 - stepDeg; p += segmentDeg)
      segment(at(yaw, p), at(yaw, p + segmentDeg));
  for (let pitch = stepDeg - 90; pitch < 90; pitch += stepDeg)
    for (let y = 0; y < 360; y += segmentDeg) segment(at(y, pitch), at(y + segmentDeg, pitch));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('aOther', new Float32BufferAttribute(other, 3));
  geometry.setAttribute('aSide', new Float32BufferAttribute(side, 2));
  geometry.setIndex(index);
  return geometry;
}

/** The camera every relativity shot uses: at the observer, looking along the velocity or back. */
export function testCamera(width: number, height: number, rear: boolean): PerspectiveCamera {
  const camera = new PerspectiveCamera(TUNING.fovDeg, width / height, 1, 2 * TUNING.skyRadius);
  camera.position.set(...TUNING.observer);
  if (rear) camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  return camera;
}

/**
 * A synthetic sky for judging relativity: stars, a latitude and longitude grid, three painted
 * spheres (ahead, abeam, behind), a band of starlight, and glowing gas ahead and behind.
 */
export function createTestField(
  ctx: RenderContext,
  width: number,
  height: number,
  options: TestFieldOptions,
): TestField {
  const { beta, rear = false, exactBeaming = false, withoutChunk = false } = options;
  const camera = testCamera(width, height, rear);
  const observer = camera.position;
  installRelativityLUTs(ctx.shared);
  setRelativity(ctx.shared, { x: 0, y: 0, z: -beta }, observer, exactBeaming);

  ctx.registerChunk('field-hash', fieldHash);
  const glsl = withoutChunk
    ? (src: string) => resolveIncludes(src, { relativity: restStub, 'field-hash': fieldHash })
    : ctx.glsl;
  const material = (
    vertex: string,
    fragment: string,
    uniforms: Record<string, IUniform>,
    additive: boolean,
  ) =>
    new ShaderMaterial({
      glslVersion: GLSL3,
      defines: DEFINES,
      uniforms: { ...ctx.shared, uObserver: { value: observer }, ...uniforms },
      vertexShader: glsl(vertex),
      fragmentShader: glsl(fragment),
      depthWrite: !additive,
      ...(additive ? { blending: AdditiveBlending, transparent: true, side: DoubleSide } : {}),
    });

  const scene = new Scene();
  const add = (object: Mesh | Points, order: number) => {
    object.frustumCulled = false;
    object.renderOrder = order;
    scene.add(object);
  };

  const tanV = Math.tan((TUNING.fovDeg / 2) * DEG);
  const sky = material(
    skyVert,
    skyFrag,
    {
      uTanHalfFov: { value: new Vector2(tanV * camera.aspect, tanV) },
      uCamAxes: { value: new Matrix3().setFromMatrix4(camera.matrixWorld) },
      uAhead: { value: directionFrom(6, -4) },
      uGalaxyPole: { value: new Vector3(...TUNING.galaxyPole).normalize() },
    },
    false,
  );
  sky.depthTest = false;
  sky.depthWrite = false;
  add(new Mesh(new PlaneGeometry(2, 2), sky), 0);

  const ball = new SphereGeometry(1, TUNING.sphereSegments, TUNING.sphereSegments / 2);
  for (const { yaw, pitch, distance, radius, paint } of TUNING.spheres) {
    const mesh = new Mesh(
      ball,
      material(
        sphereVert,
        sphereFrag,
        {
          uPaint: { value: new Vector3(...paint) },
          uSunDir: { value: new Vector3(...TUNING.sunDir).normalize() },
        },
        false,
      ),
    );
    mesh.position.copy(directionFrom(yaw, pitch)).multiplyScalar(distance).add(observer);
    mesh.scale.setScalar(radius);
    add(mesh, 1);
  }

  const uPixelScale = { value: height / 720 };
  const uViewport = { value: new Vector2(width, height) };
  add(
    new Mesh(
      gridGeometry(observer),
      material(gridVert, gridFrag, { uPixelScale, uViewport }, true),
    ),
    2,
  );
  add(
    new Points(
      starGeometry(20_261_223, observer),
      material(starsVert, starsFrag, { uPixelScale }, true),
    ),
    3,
  );

  return {
    scene,
    camera,
    exposure: TUNING.exposure,
    dispose() {
      scene.traverse((o) => {
        if (o instanceof Mesh || o instanceof Points) {
          o.geometry.dispose();
          (o.material as ShaderMaterial).dispose();
        }
      });
    },
  };
}
