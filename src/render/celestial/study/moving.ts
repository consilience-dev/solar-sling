import {
  Color,
  CustomBlending,
  type Data3DTexture,
  DirectionalLight,
  GLSL3,
  Group,
  InstancedMesh,
  type IUniform,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NoBlending,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PCFShadowMap,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { defaultQuality } from '../../core/quality';
import { DressedHull } from '../../momentum/dressed';
import { SHAPES } from '../../ship/study/shapes';
import { exhibit } from '../exhibits';
import { openStage } from '../stage';
import { flares } from './flares';
import holeFrag from './hole-live.frag.glsl?raw';
import noise from './noise.glsl?raw';
import { quickRockMaterial, type RockLook, rockGeometry } from './rock';
import starFrag from './star-live.frag.glsl?raw';
import { noiseVolume } from './volume';
import volumeGlsl from './volume.glsl?raw';

/** The pictures of the look that PG liked, in motion: a star, stone asteroids and a black hole, each to be timed. */

const TUNING = {
  star: {
    radius: 900,
    /** Where the camera is and looks, radii: the same as in the picture. */
    eye: [0.55, 0.5, 1.28],
    to: [-0.35, 0.98, 0.1],
    fov: 52,
    /** The camera goes round, rad/s, and breathes nearer and farther. */
    round: 0.022,
    breath: 0.07,
  },
  rocks: {
    eye: [2600, 420, 3300],
    to: [900, 350, 0],
    fov: 44,
    small: 700,
    /** The nearest pieces of rubble have a fine net, and the rest a coarse one. */
    near: { share: 0.1, fine: 64 },
    far: 22,
    sway: 0.2,
    shadow: 2048,
  },
  hole: { away: 24, side: 2.5, fov: 46, round: 0.05, sway: 0.07 },
  /** Where the ship hangs before the camera. */
  ship: { star: [-5.2, -3.4, -26], rocks: [-7.6, -2.6, -34], hole: [-7.4, -4.6, -24] },
  drag: 2.4,
  /** The sky is waited for no longer than this. */
  strips: 2000,
} as const;

/** The flares and the turning have been going on for so long at the start, s. */
const START = 8;

/** How finely each is drawn. `drawn` is as in the pictures, and `light` is for a machine that needs help. */
const LEVELS = {
  drawn: { REACH: 10, SHELL: 24, STEPS: 130, SCALE: '1.0' },
  light: { REACH: 5, SHELL: 12, STEPS: 80, SCALE: '1.7' },
} as const;
export type Level = keyof typeof LEVELS;
export type Place = 'star' | 'blue' | 'rocks' | 'hole' | 'gold';

const value = <T>(v: T): IUniform<T> => ({ value: v });
const color = (r: number, g: number, b: number) => new Color(r, g, b);
const v3 = (a: readonly [number, number, number]) => new Vector3(...a);

const STARS = {
  star: {
    ...{ deep: color(0.2, 0.012, 0.004), base: color(1.3, 0.17, 0.012) },
    ...{ hot: color(2, 0.85, 0.2), rim: color(1.5, 0.3, 0.05), holo: 0, spots: 1 },
    tint: [color(2.4, 0.4, 0.07), color(3, 1.2, 0.35)],
  },
  blue: {
    ...{ deep: color(0.05, 0.01, 0.42), base: color(0.1, 0.26, 1.7) },
    ...{ hot: color(0.9, 1.5, 2.1), rim: color(0.2, 0.55, 1.7), holo: 0.3, spots: 0.7 },
    tint: [color(0.35, 0.3, 2.6), color(0.7, 1.9, 3)],
  },
} as const;
const HOLES = {
  hole: {
    ...{ inner: color(1.3, 1.3, 1.25), mid: color(1.45, 0.52, 0.2) },
    ...{ outer: color(0.75, 0.08, 0.42), jets: 1, high: 0.2 },
  },
  gold: {
    ...{ inner: color(1.5, 1.2, 0.82), mid: color(1.35, 0.68, 0.26) },
    ...{ outer: color(0.75, 0.2, 0.06), jets: 0, high: 0.085 },
  },
} as const;
const STONE: RockLook = {
  ...{ low: new Color('#2e2722'), high: new Color('#a08c78'), dust: new Color('#8a6f58') },
  ...{ metal: 0.05, rough: 0.92, broken: 0.85, craters: 230 },
};

/** One of the places: what stands in it, and what moves. */
interface Shown {
  object: Group;
  /** What the study adds, which can be left out to see what it costs. */
  parts: Object3D[];
  fov: number;
  ship: Vector3;
  /** The real sky of the game stands behind it. */
  hasSky: boolean;
  /** Puts the camera where it is at a time. `turn` is how far the hand has turned it. */
  move(time: number, turn: { x: number; y: number }, camera: PerspectiveCamera): void;
  setLevel(level: Level): void;
  /** A plain thing in its place, for the metal of the ship to mirror. */
  double?: Object3D;
  /** The system of the game that is behind it, and whether its star is seen. */
  system: { name: string; isSeen: boolean };
  /** It has a sun of its own, with shadows. */
  hasSun?: boolean;
  /** The light that the ship is in. */
  light?: { position: Vector3; color: Color };
}

/** A sheet over the whole picture that draws something far away for each pixel. */
function sheet(frag: string, own: Record<string, IUniform>, isWhole: boolean) {
  const material = new ShaderMaterial({
    ...{ glslVersion: GLSL3, transparent: true, depthWrite: false },
    ...(isWhole
      ? { blending: NoBlending }
      : { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }),
    defines: { ...LEVELS.drawn },
    vertexShader:
      'out vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.0); }',
    fragmentShader: frag
      .replace('#include <study_noise>', noise)
      .replace('#include <study_volume>', volumeGlsl),
    uniforms: { uUnproject: value(new Matrix4()), uPixel: value(0.001), ...own },
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -690;
  return { mesh, material };
}

function setLevelOf(material: ShaderMaterial, level: Level): void {
  material.defines = { ...LEVELS[level] };
  material.needsUpdate = true;
}

function makeStar(kind: keyof typeof STARS, volume: Data3DTexture, clock: IUniform<number>): Shown {
  const { radius, eye, to, fov, round, breath } = TUNING.star;
  const way = STARS[kind];
  const from = v3(eye);
  const uEye = value(from.clone());
  const { mesh, material } = sheet(
    starFrag,
    {
      ...{ uEye, uClock: clock, uNoise: value(volume), uLight: value(1.3), uFlames: value(1) },
      ...{ uDeep: value(way.deep), uBase: value(way.base), uHot: value(way.hot) },
      ...{ uRim: value(way.rim), uHolo: value(way.holo), uSpots: value(way.spots) },
    },
    false,
  );
  // What is behind the star stays hidden.
  const block = new Mesh(
    new SphereGeometry(radius * 0.998, 160, 80),
    new MeshBasicMaterial({ colorWrite: false, transparent: true }),
  );
  block.renderOrder = -680;
  const double = new Mesh(
    new SphereGeometry(radius, 48, 24),
    new MeshBasicMaterial({ color: way.base, toneMapped: false }),
  );
  double.visible = false;
  const object = new Group();
  const arcs = flares(radius, 1.5, way.tint, clock);
  object.add(mesh, block, arcs);
  const axis = new Vector3(0, 1, 0);
  const [at, look] = [new Vector3(), new Vector3()];
  return {
    system: { name: 'yellow-star', isSeen: false },
    ...{
      object,
      parts: [mesh, block, arcs],
      fov,
      ship: v3(TUNING.ship.star),
      hasSky: true,
      double,
    },
    light: { position: new Vector3(), color: way.hot.clone().multiplyScalar(0.5) },
    move(time, turn, camera) {
      const a = round * time + turn.x;
      const near = 1 + breath * Math.sin(time * 0.17) - 0.12 * turn.y;
      at.copy(from).applyAxisAngle(axis, a).multiplyScalar(near);
      look.set(...to).applyAxisAngle(axis, a);
      uEye.value.copy(at);
      camera.position.copy(at).multiplyScalar(radius);
      camera.up.copy(axis);
      camera.lookAt(look.multiplyScalar(radius));
    },
    setLevel: (level) => setLevelOf(material, level),
  };
}

function makeHole(kind: keyof typeof HOLES, volume: Data3DTexture, clock: IUniform<number>): Shown {
  const { away, side, fov, round, sway } = TUNING.hole;
  const way = HOLES[kind];
  const uEye = value(new Vector3());
  const { mesh, material } = sheet(
    holeFrag,
    {
      ...{ uEye, uUp: value(new Vector3(0, 1, 0)), uClock: clock, uNoise: value(volume) },
      ...{ uIn: value(way.inner), uMid: value(way.mid), uOut: value(way.outer) },
      uJets: value(way.jets),
    },
    true,
  );
  const object = new Group();
  object.add(mesh);
  const [ahead, right, up] = [new Vector3(), new Vector3(), new Vector3()];
  return {
    system: { name: 'yellow-star', isSeen: false },
    ...{ object, parts: [mesh], fov, ship: v3(TUNING.ship.hole), hasSky: false },
    move(time, turn, camera) {
      const a = round * time + turn.x;
      const h = way.high + sway * Math.sin(time * 0.13) + turn.y * 0.6;
      ahead.set(Math.sin(a) * Math.cos(h), -Math.sin(h), -Math.cos(a) * Math.cos(h));
      right.set(Math.cos(a), 0, Math.sin(a));
      // Leaning a little, as in the picture.
      up.crossVectors(right, ahead).addScaledVector(right, -0.13).normalize();
      camera.position.set(0, 0, 0);
      camera.up.copy(up);
      camera.lookAt(ahead);
      uEye.value.copy(ahead).multiplyScalar(-away).addScaledVector(right, -side);
    },
    setLevel: (level) => setLevelOf(material, level),
  };
}

/** Lets the page draw itself, between two long sums. */
const rest = () => new Promise((go) => setTimeout(go));

async function makeRocks(volume: Data3DTexture): Promise<Shown> {
  const { eye, to, fov, small, near, far, sway, shadow } = TUNING.rocks;
  const from = v3(eye);
  const frame = new Matrix4().lookAt(from, v3(to), new Vector3(0, 1, 0));
  const facing = new Quaternion().setFromRotationMatrix(frame);
  const at = (x: number, y: number, z: number) =>
    new Vector3(x, y, z).applyQuaternion(facing).add(from);
  const object = new Group();
  const material = quickRockMaterial(STONE, volume);
  const solid = (mesh: Mesh) => {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    object.add(mesh);
    return mesh;
  };
  const large: { one: Mesh; speed: number }[] = [];
  for (const [seed, size, place, fine] of [
    ['a', 21, at(15, -3.5, -52), 640],
    ['b', 15, at(-52, 13, -125), 220],
    ['c', 9, at(-24, -19, -84), 200],
    ['d', 13, at(44, 40, -170), 180],
  ] as const) {
    const one = solid(new Mesh(rockGeometry(`stone-${seed}`, fine, STONE), material));
    one.scale.setScalar(size);
    one.position.copy(place);
    one.rotation.set(0.25, size * 2, 0.2);
    large.push({ one, speed: 0.55 / size });
    await rest();
  }
  const rng = makeRng(derive(0, 'rubble-stone'));
  const pieces: { many: InstancedMesh; bits: Bit[] }[] = [];
  interface Bit {
    place: Vector3;
    size: number;
    turn: Quaternion;
    axis: Vector3;
    speed: number;
  }
  for (let kind = 0; kind < 5; kind++) {
    const bits = Array.from({ length: small / 5 }, (): Bit => {
      const turn = new Quaternion(rng.normal(), rng.normal(), rng.normal(), rng.normal());
      const z = -rng.range(18, 190);
      const size = 0.09 / rng.range(0.035, 1) ** 0.95;
      const place = at(rng.range(-0.85, 0.85) * -z, rng.normal() * 0.13 * -z - 3, z);
      const axis = new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize();
      const speed = (rng.range(0.1, 0.5) / (0.4 + size)) * 0.6;
      return { place, size, turn: turn.normalize(), axis, speed };
    });
    // How large each is in the picture decides how fine it is drawn.
    bits.sort((a, b) => b.size / b.place.distanceTo(from) - a.size / a.place.distanceTo(from));
    const first = Math.round(bits.length * near.share);
    for (const [part, fine] of [
      [bits.slice(0, first), near.fine],
      [bits.slice(first), far],
    ] as const) {
      const g = rockGeometry(`stone-small-${kind}`, fine, { ...STONE, craters: 24 });
      const many = new InstancedMesh(g, material, part.length);
      solid(many);
      pieces.push({ many, bits: part });
    }
    await rest();
  }
  const middle = at(6, -2, -56);
  const sun = new DirectionalLight('#fff0dc', 5.5);
  sun.position.copy(at(-70, 62, -14));
  sun.target.position.copy(middle);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadow, shadow);
  const [wide, deep] = [55, 260];
  Object.assign(sun.shadow.camera, {
    ...{ left: -wide, right: wide, top: wide, bottom: -wide, near: 1, far: deep },
  });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.08;
  const back = new DirectionalLight('#5b8dff', 1.3);
  back.position.copy(at(80, -10, -140));
  back.target = sun.target;
  object.add(sun, sun.target, back);
  const [m, q, scale] = [new Matrix4(), new Quaternion(), new Vector3()];
  const up = new Vector3(0, 1, 0).applyQuaternion(facing);
  const right = new Vector3(1, 0, 0).applyQuaternion(facing);
  const spin = new Vector3(0.2, 1, 0.1).normalize();
  let was = 0;
  return {
    system: { name: 'white-star', isSeen: true },
    hasSun: true,
    ...{ object, parts: [object], fov, ship: v3(TUNING.ship.rocks), hasSky: true },
    light: { position: sun.position, color: new Color('#fff0dc') },
    move(time, turn, camera) {
      for (const { one, speed } of large) one.rotateOnAxis(spin, speed * (time - was));
      was = time;
      for (const { many, bits } of pieces) {
        bits.forEach(({ place, size, turn, axis, speed }, i) => {
          q.setFromAxisAngle(axis, speed * time).multiply(turn);
          many.setMatrixAt(i, m.compose(place, q, scale.setScalar(size)));
        });
        many.instanceMatrix.needsUpdate = true;
      }
      const a = -sway * Math.sin((time - START) * 0.11) + turn.x;
      camera.position
        .copy(from)
        .sub(middle)
        .applyAxisAngle(up, a)
        .applyAxisAngle(right, -turn.y * 0.6)
        .multiplyScalar(1 - 0.12 * Math.sin(time * 0.09))
        .add(middle);
      camera.up.copy(up);
      camera.quaternion
        .setFromAxisAngle(right, -turn.y * 0.6)
        .multiply(q.setFromAxisAngle(up, a))
        .multiply(facing);
    },
    setLevel() {},
  };
}

export async function openMoving(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({
    ...{ canvas, antialias: false, alpha: false, depth: false, stencil: false },
    powerPreference: 'high-performance',
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const { game, stage } = await openStage(canvas, defaultQuality('high'), renderer);
  const { scene, camera } = stage as unknown as { scene: Scene; camera: PerspectiveCamera };
  const volume = noiseVolume();
  const clock = value(0);
  const own = new Map<Place, Shown>();
  const sky = scene.children.slice();
  let behind = '';
  const hull = new DressedHull(SHAPES.saucer!, renderer);
  scene.add(hull.object);
  const turn = { x: 0, y: 0 };
  let place: Place = 'rocks';
  let shown: Shown | null = null;
  let level: Level = 'drawn';
  let time = START;
  let height = 1;
  const [at, tilt, lean] = [new Vector3(), new Quaternion(), new Quaternion()];
  const still = { position: new Vector3(), nose: new Vector3(0, 0, -1), up: new Vector3(0, 1, 0) };
  const [up, back] = [new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
  const mirrored = new Set<Object3D>();

  const make = (next: Place): Shown | Promise<Shown> => {
    if (next === 'rocks') return makeRocks(volume);
    if (next === 'hole' || next === 'gold') return makeHole(next, volume, clock);
    return makeStar(next, volume, clock);
  };

  function draw(dt: number): void {
    if (!shown) return;
    time += dt;
    clock.value = time;
    shown.move(time, turn, camera);
    camera.updateMatrixWorld();
    // The game's sky, round the camera. It has a camera of its own idea, which is put back.
    const [home, facing] = [camera.position.clone(), camera.quaternion.clone()];
    const frame = { alpha: 1, dt, time };
    still.position.copy(home);
    still.nose.set(0, 0, -1).applyQuaternion(facing);
    still.up.set(0, 1, 0).applyQuaternion(facing);
    for (const o of sky) o.visible = true;
    stage.show({ ...still, speed: 0 }, frame, false);
    camera.position.copy(home);
    camera.quaternion.copy(facing);
    camera.fov = shown.fov;
    camera.near = 0.5;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (stage.system) stage.system.object.visible = shown.system.isSeen;

    const sway = Math.sin(time * 0.5);
    at.copy(shown.ship);
    at.y += 0.18 * Math.sin(time * 0.8);
    at.applyQuaternion(facing).add(home);
    lean.setFromAxisAngle(up, -0.55 + 0.12 * sway);
    tilt.copy(facing).multiply(lean);
    lean.setFromAxisAngle(back, -0.25 + 0.2 * sway);
    tilt.multiply(lean);
    const light = shown.light && { ...shown.light, intensity: 1, radius: 1 };
    hull.update(at, tilt, false, time, dt, light);
    const { double } = shown;
    if (double) double.visible = true;
    hull.reflect(scene, mirrored);
    if (double) double.visible = false;
    if (!shown.hasSky) for (const o of sky) o.visible = false;
    for (const part of shown.parts) {
      const m = (part as Mesh).material;
      if (!(m instanceof ShaderMaterial) || !m.uniforms.uUnproject) continue;
      m.uniforms.uUnproject.value
        .copy(camera.matrixWorld)
        .setPosition(0, 0, 0)
        .multiply(camera.projectionMatrixInverse);
      m.uniforms.uPixel!.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
    }
    game.render(frame);
  }

  async function go(next: Place): Promise<void> {
    place = next;
    const made = own.get(next) ?? (await make(next));
    own.set(next, made);
    const { name } = made.system;
    if (behind !== name) {
      behind = name;
      await stage.setSystem(exhibit(name).system());
      // The sky is painted in strips. A coarse one is not what this is for, so all of them come now.
      let strips = 0;
      do {
        stage.show({ ...still, speed: 0 }, { alpha: 1, dt: 0, time }, false);
        if (++strips % 8 === 0) await rest();
      } while (!stage.isReady && strips < TUNING.strips);
    }
    if (place !== next) return;
    hull.setLights(!made.hasSun);
    if (shown) {
      scene.remove(shown.object);
      if (shown.double) scene.remove(shown.double);
    }
    made.setLevel(level);
    shown = made;
    scene.add(made.object);
    if (made.double) scene.add(made.double);
    mirrored.clear();
    for (const o of sky) mirrored.add(o);
    if (stage.system) mirrored.add(stage.system.object);
    if (made.double) mirrored.add(made.double);
    turn.x = turn.y = 0;
  }

  const gl = renderer.getContext();
  const one = new Uint8Array(4);
  /** One frame, and the wait until the graphics card is done with it, ms. */
  const timed = (): number => {
    const start = performance.now();
    draw(1 / 60);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
    // three.js keeps track of what is bound, and has to look again.
    renderer.state.reset();
    return performance.now() - start;
  };

  return {
    go,
    draw,
    timed,
    get place() {
      return place;
    },
    get level() {
      return level;
    },
    setLevel(next: Level) {
      level = next;
      shown?.setLevel(next);
    },
    /** Shows a place without what the study adds to it, or with it. */
    setBare(isBare: boolean) {
      for (const part of shown?.parts ?? []) part.visible = !isBare;
    },
    drag(x: number, y: number) {
      turn.x -= x * TUNING.drag;
      turn.y = Math.max(-1, Math.min(1, turn.y + y * TUNING.drag));
    },
    resize(width: number, high: number, dpr: number) {
      game.resize(width, high, dpr);
      height = game.drawn().world.height;
    },
    drawn: () => game.drawn(),
  };
}
