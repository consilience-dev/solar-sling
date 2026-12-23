import {
  AdditiveBlending,
  BackSide,
  type BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  GLSL3,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
} from 'three';
import type { PlanetVisual } from '@/contracts';
import { derive, makeRng } from '@/core/prng';
import type { BodyView, BodyViewFactory, BodyViewFrame, SharedUniforms } from '../../core/types';
import { planetGlsl } from './chunks';
import { makePlanetLights, updatePlanetLights } from './lighting';
import bodyVert from './shaders/body.vert.glsl?raw';
import haloFrag from './shaders/halo.frag.glsl?raw';
import ringFrag from './shaders/ring.frag.glsl?raw';
import smallFrag from './shaders/small.frag.glsl?raw';
import smallVert from './shaders/small.vert.glsl?raw';
import surfaceFrag from './shaders/surface.frag.glsl?raw';

const TUNING = {
  sphereSegments: [96, 64] as const,
  haloSegments: [64, 40] as const,
  ringSegments: [160, 3] as const,
  /** Halo shell radius in planet radii. */
  haloScale: 1.3,
  /** Half-size of the small-size quad in planet radii: room for the glow. */
  discScale: 1.5,
  /** On-screen diameter where the cheap disc takes over, and where the sphere comes back. */
  lodEnterPx: 20,
  lodLeavePx: 23,
  /** Seconds per turn. */
  spinPeriod: [70, 160] as const,
  giantSpinPeriod: [45, 80] as const,
  seedSpread: 40,
};

export const PLANET_CLASSES = [
  'rocky',
  'lava',
  'desert',
  'ocean',
  'terran',
  'ice',
  'gasGiant',
  'iceGiant',
] as const satisfies ReadonlyArray<PlanetVisual['class']>;

/** Hysteresis keeps a planet that hovers around the threshold from flickering between the two looks. */
export function useSmallDisc(wasSmall: boolean, diameterPx: number): boolean {
  return diameterPx < (wasSmall ? TUNING.lodLeavePx : TUNING.lodEnterPx);
}

/** Doppler factor of light arriving from `center`. Aberration also shrinks its apparent size by this. */
export function dopplerAt(shared: SharedUniforms, center: Vector3): number {
  const beta = shared.uRelBeta.value;
  if (beta === 0) return 1;
  const cam = shared.uRelCamPos.value;
  const dir = shared.uRelBetaDir.value;
  const distance = center.distanceTo(cam);
  if (distance === 0) return 1;
  const along = (center.dot(dir) - cam.dot(dir)) / distance;
  return shared.uRelGamma.value * (1 + beta * along);
}

/** On-screen radius in pixels of a sphere at `center`, as seen by the moving observer. */
export function pixelRadius(
  camera: BodyViewFrame['camera'],
  center: Vector3,
  radius: number,
  viewportHeight: number,
  doppler = 1,
): number {
  const scale = camera.projectionMatrix.elements[5]! * 0.5 * viewportHeight * (radius / doppler);
  if ((camera as OrthographicCamera).isOrthographicCamera) return scale;
  const m = camera.matrixWorld.elements;
  const distance = Math.hypot(center.x - m[12]!, center.y - m[13]!, center.z - m[14]!);
  return scale / Math.max(distance, radius);
}

const POLE = new Vector3(0, 0, 1);

export const createPlanetView: BodyViewFactory<PlanetVisual> = (body, visual, ctx) => {
  const rng = makeRng(derive(visual.seed, 'planet-view'));
  const giant = visual.class === 'gasGiant' || visual.class === 'iceGiant';
  const seedVec = new Vector3(rng.float(), rng.float(), rng.float()).multiplyScalar(
    TUNING.seedSpread,
  );
  const [slow, fast] = giant ? TUNING.giantSpinPeriod : TUNING.spinPeriod;
  const spinRate = (2 * Math.PI) / rng.range(slow, fast);
  const spinStart = rng.range(0, 2 * Math.PI);
  const leanToward = rng.range(0, 2 * Math.PI);

  const palette = visual.palette.map((hex) => new Color(hex));
  const airColor = palette[2]!.clone().lerp(palette[1]!, 0.45);
  airColor.multiplyScalar(1 / Math.max(airColor.r, airColor.g, airColor.b, 1e-3));

  const lights = makePlanetLights();
  const center = new Vector3();
  const axis = new Vector3(0, 0, 1);
  const spinFrame = new Matrix3();
  const uniforms = {
    ...ctx.shared,
    uCenter: { value: center },
    uRadius: { value: body.radius },
    uPixelRadius: { value: 100 },
    uPalette: { value: palette },
    uAirColor: { value: airColor },
    uAtmosphere: { value: visual.atmosphere },
    uAxis: { value: axis },
    uLightDir: { value: lights.dirs },
    uLightColor: { value: lights.colors },
    uSpinFrame: { value: spinFrame },
    uSeed: { value: seedVec },
    uCloudTime: { value: 0 },
    uCityLights: { value: visual.cityLights ? 1 : 0 },
    uRing: {
      value: visual.rings
        ? new Vector4(visual.rings.inner, visual.rings.outer, rng.int(1, 9999), 1)
        : new Vector4(1, 2, 0, 0),
    },
    uRingTint: { value: new Color(visual.rings?.tint ?? '#000000') },
    uHideBehind: { value: 0 },
    uHaloScale: { value: TUNING.haloScale },
    uDiscScale: { value: TUNING.discScale },
  };
  const defines = { PLANET_CLASS: PLANET_CLASSES.indexOf(visual.class) };

  const root = new Group();
  root.name = `planet:${body.name}`;
  const tilted = new Group();
  tilted.quaternion.setFromAxisAngle(
    new Vector3(-Math.sin(leanToward), Math.cos(leanToward), 0),
    visual.axisTilt,
  );
  root.add(tilted);

  const geometries: BufferGeometry[] = [];
  const materials: ShaderMaterial[] = [];
  const add = (
    name: string,
    geometry: BufferGeometry,
    vertexShader: string,
    fragmentShader: string,
    options: Partial<ShaderMaterial>,
  ): Mesh => {
    const material = new ShaderMaterial({
      name: `planet-${name}`,
      glslVersion: GLSL3,
      uniforms,
      defines,
      vertexShader: planetGlsl(ctx, vertexShader),
      fragmentShader: planetGlsl(ctx, fragmentShader),
    });
    material.setValues(options);
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false; // aberration moves vertices in the vertex shader
    geometries.push(geometry);
    materials.push(material);
    tilted.add(mesh);
    return mesh;
  };

  const overlay = { transparent: true, depthWrite: false } as const;
  const premultiplied = {
    ...overlay,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  } as const;

  // Transparent meshes share one centre, so three.js draws them in creation order:
  // small disc, then rings, then halo.
  const sphere = add(
    'surface',
    new SphereGeometry(1, ...TUNING.sphereSegments).rotateX(Math.PI / 2),
    bodyVert,
    surfaceFrag,
    {},
  );
  const small = add('small', new PlaneGeometry(2, 2), smallVert, smallFrag, premultiplied);
  small.visible = false;
  if (visual.rings) {
    const { inner, outer } = visual.rings;
    add('rings', new RingGeometry(inner, outer, ...TUNING.ringSegments), bodyVert, ringFrag, {
      ...premultiplied,
      side: DoubleSide,
    });
  }
  const halo =
    visual.atmosphere > 0
      ? add(
          'halo',
          new SphereGeometry(TUNING.haloScale, ...TUNING.haloSegments),
          bodyVert,
          haloFrag,
          { ...overlay, side: BackSide, blending: AdditiveBlending, premultipliedAlpha: true },
        )
      : null;

  const rotation = new Quaternion();
  const matrix = new Matrix4();
  const towardCamera = new Vector3();

  const view: BodyView = {
    object: root,
    update(frame, radius) {
      tilted.scale.setScalar(radius);
      sphere.rotation.z = (spinStart + spinRate * frame.time) % (2 * Math.PI);
      root.updateWorldMatrix(true, true);
      center.setFromMatrixPosition(root.matrixWorld);
      axis.copy(POLE).applyQuaternion(tilted.getWorldQuaternion(rotation));
      spinFrame.setFromMatrix4(
        matrix.makeRotationFromQuaternion(sphere.getWorldQuaternion(rotation)),
      );
      towardCamera.setFromMatrixColumn(frame.camera.matrixWorld, 2);
      updatePlanetLights(lights, frame.lights, center, towardCamera, frame.modeBlend);

      const px = pixelRadius(
        frame.camera,
        center,
        radius,
        ctx.shared.uResolution.value.y,
        dopplerAt(ctx.shared, center),
      );
      uniforms.uPixelRadius.value = px;
      uniforms.uRadius.value = radius;
      uniforms.uCloudTime.value = frame.time;
      small.visible = useSmallDisc(small.visible, 2 * px);
      sphere.visible = !small.visible;
      if (halo) halo.visible = !small.visible;
      uniforms.uHideBehind.value = small.visible ? 1 : 0;
    },
    dispose() {
      root.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
  return view;
};
