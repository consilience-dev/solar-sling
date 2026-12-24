import {
  AdditiveBlending,
  Color,
  CubeCamera,
  DirectionalLight,
  HalfFloatType,
  LinearMipmapLinearFilter,
  Mesh,
  MeshPhysicalMaterial,
  type MeshPhysicalMaterialParameters,
  PCFShadowMap,
  PMREMGenerator,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLCubeRenderTarget,
} from 'three';
import { exhibit } from '../../celestial/exhibits';
import { openStage } from '../../celestial/stage';
import { defaultQuality } from '../../core/quality';
import type { ShotDef } from '../../shots/types';
import { arches, lens } from './lens';
import { buildStudyShip, type Finish, wear } from './model';

const mat = (p: MeshPhysicalMaterialParameters) => new MeshPhysicalMaterial(p);

const FINISHES: Record<string, () => Finish> = {
  // Show-car paint: warm cream and deep red under thick lacquer, with chrome.
  lacquer: () => {
    const coat = { clearcoat: 1, clearcoatRoughness: 0.03, metalness: 0 };
    return {
      hull: mat({ color: '#e8d5b0', roughness: 0.4, ...coat }),
      hull2: mat({ color: '#d8c094', roughness: 0.4, ...coat }),
      accent: mat({ color: '#a80f12', roughness: 0.35, ...coat, metalness: 0.35 }),
      belly: mat({ color: '#1b1e52', roughness: 0.35, ...coat, metalness: 0.4 }),
      trim: mat({ color: '#e9edf5', metalness: 1, roughness: 0.07 }),
      dark: mat({ color: '#0c0b14', roughness: 0.6 }),
      engine: mat({ color: '#a7a9b8', metalness: 1, roughness: 0.22 }),
      ink: '#5a0d10',
    };
  },
  // Polished metal that mirrors the sky.
  mirror: () => ({
    hull: mat({
      color: '#e6ebf5',
      metalness: 1,
      roughness: 0.9,
      roughnessMap: wear('m1', 0.09, 0.07, 160),
    }),
    hull2: mat({
      color: '#aeb8cc',
      metalness: 1,
      roughness: 0.9,
      roughnessMap: wear('m2', 0.26, 0.08, 120),
    }),
    accent: mat({
      color: '#ff7a1f',
      metalness: 1,
      roughness: 0.16,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    }),
    belly: mat({ color: '#8fa0c8', metalness: 1, roughness: 0.2 }),
    trim: mat({ color: '#f6f8ff', metalness: 1, roughness: 0.04 }),
    dark: mat({ color: '#0a0b12', roughness: 0.5, metalness: 0.5 }),
    engine: mat({ color: '#c08a5c', metalness: 1, roughness: 0.2 }),
    ink: '#141828',
  }),
  // What a real spacecraft is made of: white ceramic, black tiles, gold foil.
  ceramic: () => ({
    hull: mat({ color: '#e4e4e0', roughness: 1, roughnessMap: wear('c1', 0.52, 0.12, 220) }),
    hull2: mat({ color: '#2a2c33', roughness: 1, roughnessMap: wear('c2', 0.45, 0.1, 160) }),
    accent: mat({ color: '#ffb84a', metalness: 1, roughness: 0.24 }),
    belly: mat({ color: '#17181d', roughness: 0.7 }),
    trim: mat({ color: '#9ea3ad', metalness: 1, roughness: 0.32 }),
    dark: mat({ color: '#08080b', roughness: 0.8 }),
    engine: mat({ color: '#8a8078', metalness: 1, roughness: 0.34 }),
    ink: '#d4481c',
  }),
  // Midnight satin that turns teal and violet with the angle, lit from between its plates.
  pearl: () => {
    const film = {
      iridescence: 1,
      iridescenceIOR: 2.1,
      iridescenceThicknessRange: [520, 520] as [number, number],
    };
    return {
      hull: mat({
        color: '#7a7cc8',
        metalness: 0.9,
        roughness: 0.27,
        clearcoat: 0.8,
        clearcoatRoughness: 0.08,
        ...film,
      }),
      hull2: mat({
        color: '#44468c',
        metalness: 0.9,
        roughness: 0.34,
        clearcoat: 0.6,
        clearcoatRoughness: 0.15,
        ...film,
      }),
      accent: mat({
        color: '#101020',
        metalness: 0.6,
        roughness: 0.18,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
      }),
      belly: mat({ color: '#15152c', metalness: 0.8, roughness: 0.3, ...film }),
      trim: mat({ color: '#d9a87a', metalness: 1, roughness: 0.14 }),
      dark: mat({ color: '#05050a', roughness: 0.5 }),
      engine: mat({ color: '#6b6f8c', metalness: 1, roughness: 0.25 }),
      ink: '#ffd9a8',
      seam: new Color(0.1, 0.95, 1.25),
    };
  },
};

interface View {
  eye: [number, number, number];
  at: [number, number, number];
  fov: number;
}
const VIEWS: Record<string, View> = {
  chase: { eye: [-0.1, 1.0, 4.6], at: [0.95, 0.75, -1], fov: 46 },
  hero: { eye: [2.05, 1.5, 3.0], at: [0.02, 0.1, 0.12], fov: 34 },
};

const AT: [number, number, number] = [2.6, -0.6, 6.4];
const TO: [number, number, number] = [0.6, 0.2, 0];
/** Which way in the camera's axes, half width in shares of the distance, colour, brightness. */
const LAMPS: [[number, number, number], number, string, number][] = [
  [[-1.2, 1.5, -0.5], 0.62, '#ffe9d0', 0.62],
  [[0.9, 1.1, -1.4], 0.5, '#8fb8ff', 0.7],
];
const shot = (finish: string, view: string, level = 0, back = 'white-star'): ShotDef => ({
  id: `finish-${finish}-${view}${level ? `-lens${level}` : ''}`,
  width: 2560,
  height: 1440,
  expect: { minLuma: 0.01, maxLuma: 0.8 },
  async setup(s) {
    const { renderer } = s;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const { game, stage } = await openStage(s.canvas, defaultQuality('high'), renderer);
    game.resize(s.width, s.height, 1);
    const { system, size } = exhibit(back);
    await stage.setSystem(system());
    const position = new Vector3(...AT).multiplyScalar(size);
    const nose = new Vector3(...TO).multiplyScalar(size).sub(position).normalize();
    const frame = { alpha: 1, dt: 0, time: 20 };
    do stage.show({ position, nose, up: new Vector3(0, 1, 0), speed: 0 }, frame, false);
    while (!stage.isReady);

    const { scene, camera } = stage as unknown as {
      scene: import('three').Scene;
      camera: import('three').PerspectiveCamera;
    };
    const target = new WebGLCubeRenderTarget(512, {
      type: HalfFloatType,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
    });
    const cube = new CubeCamera(1, 200_000, target);
    cube.position.copy(position);
    // Two broad soft lights, as over a car in a studio, that only the reflections see.
    const boxes = LAMPS.map(([way, r, color, k]) => {
      const m = new Mesh(
        new SphereGeometry(r * 100, 32, 24),
        new ShaderMaterial({
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
          uniforms: { uC: { value: new Color(color).multiplyScalar(k) } },
          vertexShader:
            'varying float vF; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vF = max(0.0, dot(normalize(normalMatrix * normal), -normalize(p.xyz))); gl_Position = projectionMatrix * p; }',
          fragmentShader:
            'uniform vec3 uC; varying float vF; void main() { gl_FragColor = vec4(uC * vF * vF * vF * vF, 1.0); }',
        }),
      );
      m.position
        .set(...way)
        .normalize()
        .multiplyScalar(100)
        .applyQuaternion(camera.quaternion)
        .add(position);
      scene.add(m);
      return m;
    });
    scene.add(cube);
    cube.update(renderer, scene);
    scene.remove(cube, ...boxes);
    const pmrem = new PMREMGenerator(renderer);
    const surroundings = pmrem.fromCubemap(target.texture).texture;

    const ship = buildStudyShip(FINISHES[finish]!());
    ship.traverse((o) => {
      const m = (o as Mesh).material;
      if (!(m instanceof MeshPhysicalMaterial)) return;
      m.envMap = surroundings;
      m.envMapIntensity = 3.2 + 4.2 * m.metalness;
    });
    const v = VIEWS[view]!;
    const hold = new Vector3();
    ship.position.copy(position);
    ship.quaternion.copy(camera.quaternion);
    ship.rotateY(-0.25);
    ship.rotateZ(-0.16);
    scene.add(ship);
    // The key light comes from the side of the star, a little round it so that it shapes the hull.
    const key = new DirectionalLight('#fff4e6', 4.2);
    key.position.copy(position).add(hold.set(-2.4, 3.0, 1.3).applyQuaternion(camera.quaternion));
    key.target = ship;
    key.castShadow = true;
    key.shadow.mapSize.set(4096, 4096);
    Object.assign(key.shadow.camera, {
      left: -1.8,
      right: 1.8,
      top: 1.8,
      bottom: -1.8,
      near: 0.5,
      far: 10,
    });
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.006;
    key.shadow.radius = 2;
    scene.add(key);
    const rim = new DirectionalLight('#7fb4ff', 1.6);
    rim.position.copy(position).add(hold.set(3, 0.8, -2.2).applyQuaternion(camera.quaternion));
    rim.target = ship;
    scene.add(rim);
    const q = camera.quaternion.clone();
    camera.position.copy(position).add(hold.set(...v.eye).applyQuaternion(q));
    const at = new Vector3(...v.at).applyQuaternion(q).add(position);
    camera.near = 0.05;
    camera.fov = v.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(at);
    camera.updateMatrixWorld();
    // The star is at the middle of its system.
    const sun = new Vector3().project(camera);
    const angle = Math.asin(900 / position.length());
    const half = Math.tan((camera.fov * Math.PI) / 360);
    for (const m of lens(
      level,
      new Vector2(sun.x, sun.y),
      Math.tan(angle) / half / 2,
      camera.aspect,
    ))
      scene.add(m);
    if (level > 0) {
      // On the edge of the star as the camera sees it.
      const sight = camera.position.clone().normalize();
      const [rx, uy] = [
        new Vector3(1, 0, 0).applyQuaternion(camera.quaternion),
        new Vector3(0, 1, 0).applyQuaternion(camera.quaternion),
      ];
      const edge = (turn: number, size: number, skew: number) => {
        const way = rx
          .clone()
          .multiplyScalar(Math.cos(turn))
          .addScaledVector(uy, Math.sin(turn))
          .addScaledVector(sight, 0.16);
        const along = uy
          .clone()
          .multiplyScalar(Math.cos(turn))
          .addScaledVector(rx, -Math.sin(turn))
          .addScaledVector(sight, skew);
        return { way, along, size };
      };
      scene.add(
        arches(900, [edge(2.5, 0.3, 0.35), edge(1.75, 0.12, 0.7), edge(0.62, 0.21, 0.4)], 0.42),
      );
    }
    game.render(frame);
  },
});

export default Object.keys(FINISHES)
  .map((f) => shot(f, 'hero'))
  .concat([0, 1, 2].map((l) => shot('lacquer', 'chase', l, 'yellow-star')));
