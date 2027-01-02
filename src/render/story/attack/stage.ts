import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CubeCamera,
  CustomBlending,
  Data3DTexture,
  DepthTexture,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  Group,
  HalfFloatType,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  Mesh,
  NoBlending,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Points,
  Quaternion,
  RawShaderMaterial,
  RepeatWrapping,
  RGFormat,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  TextureLoader,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import noise from '../../celestial/study/noise.glsl?raw';
import { resolveIncludes } from '../../core/glsl';
import agx from '../../post/agx.glsl?raw';
import { BloomChain } from '../../post/bloom';
import { FullscreenPass } from '../../post/fullscreen';
import safeSample from '../../post/safe-sample.glsl?raw';
import common from '../../shaders/common.glsl?raw';
import depthGlsl from '../opening/outside/depth.glsl?raw';
import { type Focus, Lens } from '../opening/outside/lens';
import { CLAW, enemyShip } from '../study/enemy-ship';
import kit from '../study/kit.glsl?raw';
import { HULLS } from '../study/look';
import { alloy, guns, RING_LIGHT } from '../study/ring';
import { apart, BROKE } from './apart';
import ballFrag from './ball.frag.glsl?raw';
import ballVert from './ball.vert.glsl?raw';
import { BOAT_SCALE, boats, broken, craftOf, NOZZLES, OTHERS, scorched } from './boats';
import boltFrag from './bolt.frag.glsl?raw';
import boltVert from './bolt.vert.glsl?raw';
import { type Bridge, bridge } from './bridge';
import {
  type Ball,
  ballsNow,
  bursts,
  carried,
  type Jet,
  leaves,
  type Spray,
  type Style,
} from './bursts';
import { chill } from './chill';
import corner from './corner.glsl?raw';
import { type Debris, debris, type Float } from './debris';
import energyFrag from './energy.frag.glsl?raw';
import { hangarField, type Pass } from './field';
import { Fight } from './fight';
import { FIGHT, LEAVE } from './fight-script';
import finish from './finish.glsl?raw';
import { type Floating, floating } from './floating';
import glassFrag from './glass.frag.glsl?raw';
import glassVert from './glass.vert.glsl?raw';
import hazeFrag from './haze.frag.glsl?raw';
import haze from './haze.glsl?raw';
import heartFrag from './heart.frag.glsl?raw';
import heartVert from './heart.vert.glsl?raw';
import jetFrag from './jet.frag.glsl?raw';
import jetVert from './jet.vert.glsl?raw';
import layGlsl from './lay.glsl?raw';
import { COLD } from './melt';
import night from './night.glsl?raw';
import { people } from './people';
import {
  APART,
  awake,
  BEAM_WAY,
  beamEnd,
  beamOn,
  CHAIN_BLASTS,
  charge,
  clawPose,
  cutAt,
  cutPoint,
  camera as film,
  fireAt,
  HIS_PUFFS,
  inHisWindow,
  type Look,
  NIGHTS,
  PIECES,
  PROPOSED,
  piecePose,
  runOfLight,
  SHIELD_HIT,
  SHOT,
  type Shield,
  SUN,
  shieldAt,
  shipPose,
  smooth,
  TANK,
  WARP_WAY,
  WHEN,
  warpStretch,
} from './script';
import sky from './sky.glsl?raw';
import sparkFrag from './spark.frag.glsl?raw';
import sparkVert from './spark.vert.glsl?raw';
import { weld } from './weld';
import worldGlsl from './world.glsl?raw';
import { breakableShip, type HomeShip } from './wound';
import { type Wreck, wreck } from './wreck';

/** The attack on the home ship as a scene that runs live. Every frame is drawn from the time alone. */

const TUNING = {
  /** Of the loose girders, ribs and sheets of the older wreck every third is in the newer film, and how large it is there. */
  scraps: { each: 3, size: 0.7 },
  /** How fast the rim of a cold wound goes dull, in seconds, and the lamp that is left in the hall. */
  rimHeat: 1.12,
  chills: 4,
  hallLamp: { at: [0.9, 0.35, -1.6], color: [0.8, 0.92, 1], bright: 34 },
  near: 0.4,
  /** Without its flash it shows once it has come to rest, so long after it comes. */
  calm: 0.2,
  far: 24000,
  /** Size of each side of the sky's box. */
  sky: 2048,
  stars: 7000,
  /**
   * Faint stars for shots with a long lens: how many for each, how far round its aim, in radians, and how long the lens
   * is when they begin to show and when they are all there. A shorter lens would show them as a ball of dots.
   */
  faint: { many: 420, wide: 0.07, lens: [6, 14] },
  shadow: { ship: 2048, claw: 2048, ring: 4096 },
  /** How far round the home ship things cast shadows, and round the claw. */
  reach: { ship: 27, claw: 430 },
  bloom: { threshold: 1, knee: 0.5, maximum: 64, scatter: 0.82, mips: 6 },
  bloomGain: 0.9,
  /** Share of the picture's size that gas and fire are drawn at. */
  soft: 0.5,
  /** How dark his ship is before the fire of the last blast. */
  scorched: 0.93,
  mostBalls: 160,
  /** Sparks in bundles: how many of them, and how narrow and how wide a bundle is. */
  rays: { share: 0.8, narrow: 0.025, wide: 0.3 },
  /** The last of them is his. The others leave this long after one another. */
  boats: 7,
  /** The sky that their hulls mirror: points along the edge of its box. */
  polished: 512,
  /** Where one of them stands to have its picture taken. */
  portrait: new Vector3(-24, 5, -4),
  apart: 0.42,
  /** For how long a picture takes in the light of what flies, in seconds. */
  shutter: 0.03,
  up: new Vector3(0, 1, 0),
  /** The same for a film of 24 pictures a second, in which nothing that flies leaves a gap. */
  whole: 0.042,
  /** How far to the side of the hangar they keep. */
  berth: 17,
  /** From this far off only the light of a boat's engines is seen, and how large it stays, for each unit of distance. */
  speck: { from: 26, size: 0.0011 },
  /** The claw's lights: how many groups to each radian of its ring, and how bright they are while it sleeps. */
  lamps: 7,
  asleep: 0.1,
  /** What is left of its windows, and how strongly the fire in its gaps lights the plates beside them. */
  clawWindows: 0.45,
  /** How strong its heart's red falls on the prongs that hold it: at rest, more as it charges, and its slow breath. */
  /** The light that runs round the ring: how bright its lamps and the plates beside them get, how dark the rest is, how short its head and its tail are, how bright the tail is, and how fast that flickers. */
  run: { lamps: 11, plates: 8, rest: 0.6, head: 14, tail: 4, left: 0.45, flicker: 90 },
  breath: { rest: 2.2, more: 7, by: 0.35, each: 2.6 },
  gapLight: 0.9,
  /** How strongly the lamps of the new ring light the slot they lie in. */
  lamplight: 0.9,
  /** Light that reaches the ring's trenches from the armour round them, and from their lamps. */
  bounce: { sun: [0.05, 0.054, 0.062], lamps: [0.09, 0.09, 0.09] },
  /** The planet's light on its edges. */
  rim: new Color(0.075, 0.125, 0.23),
  /** The flash of its arrival is where the claw stands this long after. */
  /** Fire comes out in uneven pushes, if it lasts longer than `least`: about how many a second, and how hard they end. */
  pushes: { least: 1, each: 2.3, uneven: 0.45, low: 0.22, ends: 1.5 },
  /** When the fire of the great blast is drawn out into straight streaks, and until when a ball belongs to it. */
  straight: { from: 1, to: 1.9, until: 1.2, curls: 0.35 },
  /** Where the beam goes into the hull: how much of the cut behind it still shines, how far above it the vapour stands, how large the glare is, and how much light it throws on the plates. */
  hit: { tail: 0.3, above: 0.4, flares: 1.5, lights: 260 },
  /** How far behind the middle of his ship its engines end. */
  nozzles: 0.7,
  /** The stars go out in the flash, and come back as the fire dies, the brightest first. */
  starsBack: { from: 0.9, to: 3.4 },
  warpSettles: 1,
  /** How the light of its arrival sweeps over the hull. */
  arrival: {
    ...{ from: new Vector3(-9, 13, -34), to: new Vector3(-9, 13, 34) },
    ...{ long: 1.5, bright: 5200, fade: 2.2 },
  },
  heart: { radius: 16, around: 160, down: 96 },
  cool: { color: new Color(0.45, 0.65, 1.2), from: new Vector3(0.2, -1, -0.3).normalize() },
  /** The last blast lights the claw: how strongly, how soon it is there, and how fast it fades. */
  lights: { color: new Color(11, 6, 2.7), there: 0.3, fade: 1.3 },
  /** How bright the blast's light is on the planet, and how fast it fades. */
  onPlanet: { bright: 1.5, fade: 1.1 },
};

/** How the fire in the gaps of the old claw falls on the plates beside them. */
const GAPLIGHT = `{ // The fire in the gaps falls on the plates beside them, more here, less there.
            float round1 = min(1.0, abs(atan(vShip.x, vShip.y)) / ${(Math.PI - CLAW.open).toFixed(4)}), full = (1.0 - pow(round1, 1.7)) * 0.94 + 0.06;
            float gap = abs(length(vShip.xy) - ${CLAW.r.toFixed(1)} + ${(CLAW.thick * 0.76).toFixed(1)} * full) / (9.0 * full + 1.0);
            float some = smoothstep(0.35, 0.75, pf(vShip * 0.055)) * (0.5 + pf(vShip * 0.4));
            totalEmissiveRadiance = totalEmissiveRadiance * vec3(0.5, 0.35, 0.3) + ${TUNING.gapLight.toFixed(2)} * vec3(1.0, 0.10, 0.03) * exp(-gap * gap) * some * glows(vShip, ${TUNING.run.plates}.0) * (diffuseColor.rgb * 3.0 + 0.1);
          }`;
/** In the new look: from amber at rest to the red of the beam as it charges. */
const HEAT = 'mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.12, 0.035), smoothstep(0.35, 0.9, uCharge))';
const WARM = { rest: new Color(1, 0.24, 0.05), hot: new Color(1, 0.16, 0.05) };
const HEART_WARM = `0.2 * ${HEAT}`;
const rgb = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`;
/** The small lamps in its machinery, and the light they throw on what is round them: alien.glsl says where. */
const LAMPLIGHT = `totalEmissiveRadiance = ${TUNING.lamplight.toFixed(2)} * ${HEAT} * gGlow * glows(vShip, ${TUNING.run.plates}.0);
  { // What the sunlit armour and the lamps throw back into its trenches.
    float up = 0.5 + 0.5 * dot(normal, normalize(vViewPosition));
    totalEmissiveRadiance += gDeep * gOpen * diffuseColor.rgb * (${rgb(TUNING.bounce.sun)} + ${rgb(TUNING.bounce.lamps)} * ${HEAT}) * (0.3 + 0.7 * up);
  }`;

/**
 * Light of the new look: one hard sun, and the planet, which is a lamp as wide as the sky below. Nothing else, so what
 * neither of them sees is dark.
 */
const NEW_LIGHT = {
  sun: { ship: new Color(5.9, 5.45, 4.85), claw: new Color(6.6, 6.0, 5.2) },
  planet: new Color(0.26, 0.45, 0.8),
  /** How much more of it the enemy gets. */
  dark: 1.1,
  /** What the planet gives its edges, and its broad light on it: almost gray, so that dark steel stays steel. */
  rim: new Color(0.1, 0.115, 0.14),
  broad: new Color(0.52, 0.56, 0.66),
  stars: new Color(0.012, 0.014, 0.022),
  /** The planet's middle, as in sky.glsl, and how strongly things mirror the sky. */
  from: new Vector3(300, -900, 500).normalize(),
  mirrors: 1,
} as const;

/** The planet's own picture: how wide it sees, in degrees, the brightest it holds, and in how many pieces it is drawn. */
const WORLD = { wide: 90, most: 4, pieces: 8, edge: [0.735, 0.72] } as const;
const IN_WORLD = `uniform sampler2D tWorld; uniform mat4 uInto;
  // How much of the sky at a place comes from the planet's own picture.
  float worldHere(vec3 d) { return smoothstep(${WORLD.edge[1]}, ${WORLD.edge[0]}, dot(d, normalize(vec3(300.0, -900.0, 500.0)))); }
  vec3 inWorld(vec3 d) { vec4 q = uInto * vec4(d, 1.0); vec3 c = texture(tWorld, clamp(q.xy / max(q.w, 1e-3) * 0.5 + 0.5, 0.0, 1.0)).rgb; return c * c * ${WORLD.most.toFixed(1)}; }`;
const WITH_WORLD = `${IN_WORLD}\nvec3 withWorld(vec3 d) { return mix(veil(d), inWorld(d), worldHere(d)); }`;

/** How fast the shell of light runs out, so that it is at the camera when the script says. */
const SHELL_SPEED = (() => {
  const look = film(WHEN.passes, { at: new Vector3(), to: new Vector3(), fov: 0 }, '60');
  return look.at.distanceTo(TANK) / (WHEN.passes - WHEN.blast);
})();

const tex = (value: Texture | null = null) => ({ value });
/** Soft noise that repeats, in a small box: two scales of it. */
function noiseBox(): Data3DTexture {
  const n = 48;
  const rng = makeRng(derive(0, 'attack-noise'));
  const grid = (k: number) => Float32Array.from({ length: k ** 3 }, () => rng.float());
  const data = new Uint8Array(n ** 3 * 2);
  const layers = [4, 8, 16, 24].map((k) => ({ k, g: grid(k) }));
  const read = (g: Float32Array, k: number, x: number, y: number, z: number) => {
    const s = (t: number) => t * t * (3 - 2 * t);
    const [i, j, l] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, v, w] = [s(x - i), s(y - j), s(z - l)];
    const at = (a: number, b: number, c: number) =>
      g[(((l + c) % k) * k + ((j + b) % k)) * k + ((i + a) % k)]!;
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    const row = (b: number, c: number) => mix(at(0, b, c), at(1, b, c), u);
    return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
  };
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const s = layers.map(({ k, g }) => read(g, k, (x / n) * k, (y / n) * k, (z / n) * k));
        const i = (z * n * n + y * n + x) * 2;
        const smoothOne = s[0]! * 0.5 + s[1]! * 0.28 + s[2]! * 0.15 + s[3]! * 0.07;
        const folds = s.reduce(
          (sum, q, m) => sum + Math.abs(q * 2 - 1) * [0.5, 0.28, 0.15, 0.07][m]!,
          0,
        );
        data[i] = Math.min(255, Math.max(0, (smoothOne - 0.2) * 1.66 * 255));
        data[i + 1] = Math.min(255, folds * 1.5 * 255);
      }
  const t = new Data3DTexture(data, n, n, n);
  Object.assign(t, { format: RGFormat, type: UnsignedByteType });
  Object.assign(t, { minFilter: LinearFilter, magFilter: LinearFilter, unpackAlignment: 1 });
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** How hard fire comes out of a hole just now, 0 to 1. */
function push(t: number, seed: number): number {
  const { each, uneven, low, ends } = TUNING.pushes;
  const q = t * each + seed + uneven * Math.sin(t * 1.7 + seed * 3);
  const n = Math.floor(q);
  const hard = 0.6 + 0.4 * Math.sin(n * 12.9 + seed * 7.3);
  return low + (1 - low) * hard * (1 - (q - n)) ** ends;
}
/** How far his ship has turned since the blast threw it. */
function hisTumble(t: number): number {
  let [turned, from, left] = [0, HIT, 1];
  for (const p of HIS_PUFFS) {
    turned += HIS.spin * left * Math.max(0, Math.min(t, p.at) - from);
    if (t < p.at) return turned;
    [from, left] = [p.at, p.left];
  }
  return turned + HIS.spin * left * (t - from);
}
const boatWay = new Vector3();
/**
 * The way of his ship, the last: seconds after it leaves, and where. It passes us, turns back toward the Titan and
 * climbs until it hangs high over the wound, far off, but where it can be seen through the open roof.
 */
const HIS = {
  way: [
    [-1, new Vector3(-4.7, -0.82, 2.9)],
    [0, new Vector3(-6.2, -0.62, 2.9)],
    [0.6, new Vector3(-10.4, -0.3, 1.8)],
    [1.5, new Vector3(-17, 0.8, -2.6)],
    [2.15, new Vector3(-19.6, 3.2, -7.6)],
    [2.9, new Vector3(-17.4, 6.4, -11)],
    [5.2, new Vector3(-13, 19, -14)],
    [8.6, new Vector3(-15, 29, -17)],
    [13.75, new Vector3(-18, 33, -20)],
  ] as const,
  /**
   * There is no air to turn in: from `glides` on, seconds after it leaves, its engines are out and it slides on as it
   * went, while its nose swings round. From `burns` on they stop it and bring it back, and at `back` it flies as `way`
   * has it. Its thrusters begin to swing the nose a little sooner: `swings`, from when to when. `faces`: when its nose
   * begins to follow its way again, and when it does.
   */
  round: { glides: 0.95, burns: 1.45, back: 3.1, faces: [3.2, 4.6], swings: [0.5, 1.55] },
  /** In the picture of the blast it flies between us and the fire: from where to where until the front reaches it. */
  before: [new Vector3(-32.4, 6.3, -25), new Vector3(-31.6, 6.7, -24.6)],
  /** It is drawn this much smaller there: that far behind it is, though it stands before all the fire. */
  small: 0.4,
  /** The blast throws it aside, and nothing stops it: this is where it is when the picture ends. */
  aside: { at: SHOT.s60 + 6.1, place: new Vector3(-26.4, 11.6, -31.4) },
  /** Turns it is thrown into, in radians a second. */
  spin: 0.95,
  /** Where its lamp burns in the last picture. */
  end: new Vector3(5.6, 6.6, -89.7),
} as const;
/** When the front of the blast reaches it. */
const HIT = WHEN.blast + HIS.before[1].distanceTo(TANK) / SHELL_SPEED;
const hisTurn = new CatmullRomCurve3(
  HIS.way.map((k) => k[1]),
  false,
  'centripetal',
);
/** Where his ship is at a time after it leaves. */
export function hisPlace(t: number, out: Vector3): Vector3 {
  if (t > SHOT.s62 + 1) return out.copy(HIS.end);
  if (t >= SHOT.s60 && t < SHOT.s62) {
    // Dark and small before the fire, until the front has crossed the way to it.
    const [from, to] = HIS.before;
    const hit = Math.max(0, t - HIT);
    if (hit > 0) return out.copy(to).lerp(HIS.aside.place, hit / (HIS.aside.at - HIT));
    return out.copy(from).lerp(to, (t - SHOT.s60) / (HIT - SHOT.s60));
  }
  return hisWay(t - WHEN.last, out);
}
const [glide0, glide1] = [new Vector3(), new Vector3()];
const [back0, back1] = [new Vector3(), new Vector3()];
/** Its way as it turns back: straight on, then under the push of its engines, which changes evenly. */
function hisWay(s: number, out: Vector3): Vector3 {
  const { glides, burns, back } = HIS.round;
  if (s <= glides || s >= back) return along(s, out);
  const step = 0.02;
  along(glides, glide0);
  along(glides - step, glide1)
    .sub(glide0)
    .divideScalar(-step);
  if (s <= burns) return out.copy(glide0).addScaledVector(glide1, s - glides);
  glide0.addScaledVector(glide1, burns - glides);
  along(back, back0);
  along(back + step, back1)
    .sub(back0)
    .divideScalar(step);
  const [long, k] = [back - burns, (s - burns) / (back - burns)];
  const [k2, k3] = [k * k, k * k * k];
  return out
    .set(0, 0, 0)
    .addScaledVector(glide0, 2 * k3 - 3 * k2 + 1)
    .addScaledVector(glide1, (k3 - 2 * k2 + k) * long)
    .addScaledVector(back0, 3 * k2 - 2 * k3)
    .addScaledVector(back1, (k3 - k2) * long);
}
const [pushed, ways] = [new Vector3(), [new Vector3(), new Vector3(), new Vector3()] as const];
/** Where its nose points while it turns back, if it does: the way its engines have to push. */
function hisNose(t: number, way: Vector3): Vector3 {
  const { burns, back, faces, swings } = HIS.round;
  const s = t - WHEN.last;
  if (s < swings[0] || s > faces[1]) return way;
  const at = Math.min(back - 0.1, Math.max(burns + 0.1, s));
  const [a, b, c] = ways;
  hisWay(at - 0.05, a);
  hisWay(at, b);
  hisWay(at + 0.05, c);
  pushed.copy(a).add(c).addScaledVector(b, -2).normalize();
  const k = smooth(swings[0], swings[1], s) * (1 - smooth(faces[0], faces[1], s));
  const angle = way.normalize().angleTo(pushed);
  if (angle < 1e-3) return way;
  // Round the shortest way, evenly.
  back0.crossVectors(way, pushed).normalize();
  return way.applyAxisAngle(back0, angle * k);
}
/** How hard its engines burn, 1 as it flies on. */
export function hisEngines(t: number): number {
  const s = t - WHEN.last;
  const { glides, burns, back } = HIS.round;
  if (s < glides || s > back + 1) return 1;
  return (
    1 -
    smooth(glides, glides + 0.1, s) +
    3.2 * smooth(burns - 0.05, burns + 0.1, s) -
    2.2 * smooth(back, back + 1, s)
  );
}
function along(s: number, out: Vector3): Vector3 {
  const n = HIS.way.length;
  const i = Math.min(
    n - 2,
    Math.max(
      0,
      HIS.way.findLastIndex((k) => s >= k[0]),
    ),
  );
  const [a, b] = [HIS.way[i]![0], HIS.way[i + 1]![0]];
  return hisTurn.getPoint((i + Math.min(1, Math.max(0, (s - a) / (b - a)))) / (n - 1), out);
}
const boatEnd = new Vector3();
/** Where the boats stand in the hall, how long the run out of it takes, and how the next ones roll up from the back. */
const PARK = {
  at: (k: number) => new Vector3(-4.7, -0.82, 2.9 + (k - 1) * 1.25),
  /** The new ones: his stands in the middle from the start, two others at each side of it. The last two roll up. */
  fleet: [
    [-5.4, 1.7],
    [-5.4, 4.1],
    [-4.12, 4.1],
    [-4.12, 1.7],
    [-5.4, 4.1],
    [-4.12, 4.1],
  ].map(([x, z]) => new Vector3(x, -0.859, z)),
  /** How much lower than its way his stands on its legs. */
  his: 0.059,
  runs: 1.1,
  back: 1.6,
  takes: 0.6,
} as const;
/** Where a boat is: out of the hangar in the left flank, then away past the camera's side. False before it leaves. */
function flyBoat(o: Object3D, i: number, t: number): boolean {
  if (i === TUNING.boats - 1) {
    if ((t < WHEN.launch && !PROPOSED.ships) || t > SHOT.s62) return false;
    hisPlace(t, o.position);
    if (PROPOSED.ships) o.position.y -= PARK.his * (1 - smooth(WHEN.last - 1, WHEN.last - 0.5, t));
    hisPlace(t + 0.05, boatWay);
    if (boatWay.distanceTo(o.position) < 1e-4 || t < WHEN.last) boatWay.x = o.position.x - 1;
    hisNose(t, boatWay.sub(o.position));
    o.lookAt(o.position.clone().sub(boatWay));
    const turned = hisTumble(t);
    o.scale.setScalar(t >= SHOT.s60 ? HIS.small : 1);
    o.rotateX(-turned);
    o.rotateZ(turned * 0.6);
    return true;
  }
  const starts = PROPOSED.fight && t < FIGHT.until ? LEAVE.from + LEAVE.first : WHEN.launch;
  if (PROPOSED.fight && t < LEAVE.from) return false;
  const s = t - (starts + i * TUNING.apart);
  // Three stand in the hall from the start. The next three roll up from behind as soon as there is room.
  const place = PROPOSED.ships ? PARK.fleet[i]! : PARK.at(i % 3);
  const stand = PROPOSED.ships ? 4 : 3;
  const ready = i < stand ? PARK.takes : s + 3 * TUNING.apart - PARK.runs * 0.4;
  if (ready < 0) return false;
  const path = (q: number, out: Vector3) => {
    const run = 1.1 * q + 1.15 * q * q;
    const side = 1.4 + 3.2 * q;
    return out.set(
      -6.2 - TUNING.berth * (1 - Math.exp(-(side * 1.2 + 0.22 * run) / TUNING.berth)),
      -0.55 - 0.12 * run + 0.3 * Math.sin(i * 2.4) * q,
      2.9 + ((i % 3) - 1) * 1.25 - run * (0.85 + 0.05 * (i % 4)),
    );
  };
  if (s < 0) {
    // Out of the hall it picks up speed, until it flies as `path` begins.
    path(0, boatEnd);
    path(0.02, boatWay).sub(boatEnd).divideScalar(0.02);
    const run = (q: number, out: Vector3) => {
      const u = Math.min(1, Math.max(0, 1 + q / PARK.runs));
      const [u2, u3] = [u * u, u * u * u];
      return out
        .copy(place)
        .multiplyScalar(2 * u3 - 3 * u2 + 1)
        .addScaledVector(boatEnd, 3 * u2 - 2 * u3)
        .addScaledVector(boatWay, (u3 - u2) * PARK.runs);
    };
    run(s, o.position);
    o.position.x += PARK.back * (1 - smooth(0, PARK.takes, ready));
    const ahead = run(s + 0.05, new Vector3()).sub(run(s, new Vector3()));
    ahead.x -= 0.02;
    o.lookAt(o.position.clone().sub(ahead));
    o.scale.setScalar(1);
    return true;
  }
  path(s, o.position);
  path(s + 0.05, boatWay);
  o.lookAt(o.position.clone().multiplyScalar(2).sub(boatWay));
  o.rotateZ(Math.sin(s * 1.3 + i) * 0.5 * Math.min(1, s * 2));
  return true;
}

/** Puts a small ship where another film has it. False if that film has none. */
function follow(o: Object3D, flown: Flown | undefined): boolean {
  if (!flown) return false;
  o.position.copy(flown.at);
  o.scale.setScalar(1);
  o.lookAt(boatWay.copy(flown.at).multiplyScalar(2).sub(flown.ahead));
  o.rotateZ(flown.lean);
  return true;
}

const [deck, onDeck, deckAt, deckTurn] = [
  new Matrix4(),
  new Matrix4(),
  new Vector3(),
  new Quaternion(),
];
/** What stands in the hangar goes with its floor when the ship leans over, and lets go of it as it takes off. */
export function standOn(o: Object3D, i: number, t: number): void {
  const isHis = i === TUNING.boats - 1;
  const goes = isHis ? WHEN.last : WHEN.launch + i * TUNING.apart;
  const holds = 1 - smooth(goes - (isHis ? 1 : PARK.runs), goes, t);
  if (holds <= 0) return;
  piecePose(PIECES.indexOf('left'), t, deck);
  o.updateMatrix();
  onDeck.multiplyMatrices(deck, o.matrix).decompose(deckAt, deckTurn, boatWay);
  o.position.lerp(deckAt, holds);
  o.quaternion.slerp(deckTurn, holds);
}

/** How bright the lights are at a place on the claw. As it wakes they come on one after another, from the root round. */
const NO_RUN = -9;
const LIT = `uniform float uAwake; uniform float uRun;
  // One bright light that runs along the ring, with a tail in which the lamps flicker out.
  float runs(vec3 p) {
    if (uRun < -8.0) return 0.0;
    float a = atan(p.x, p.y), behind = uRun - a, lamp = floor(a * ${TUNING.lamps}.0);
    float beat = 0.55 + 0.45 * sin(uRun * ${TUNING.run.flicker}.0 + lamp * 2.4);
    return smoothstep(-0.05, 0.02, behind) * (exp(-max(behind, 0.0) * ${TUNING.run.head}.0) + ${TUNING.run.left} * beat * exp(-max(behind, 0.0) * ${TUNING.run.tail}.0));
  }
  float glows(vec3 p, float most) { return uRun < -8.0 ? 1.0 : ${TUNING.run.rest} + most * runs(p); }
  float lit(vec3 p) {
    float lamp = floor(abs(atan(p.x, p.y)) * ${TUNING.lamps}.0) / ${TUNING.lamps}.0 / 3.1416;
    return mix(${TUNING.asleep}, 1.0, uAwake > 0.999 ? 1.0 : smoothstep(0.0, 0.03, uAwake * 1.04 - lamp));
  }`;

export interface Fire {
  heat: string;
  cover: string;
}
/** A small ship in flight: where it is, a place ahead of it, and how far it leans, in radians. */
export interface Flown {
  at: Vector3;
  ahead: Vector3;
  lean: number;
  /** How hard its main engines burn, 1 as in the older film, and the gas of its thrusters, whose `from` counts from now. None: they just burn. */
  drive?: number;
  puffs?: readonly Jet[];
}
/** How a camera of another film shows a moment. */
export interface Shown {
  roll?: number;
  /** What is up in the picture, for a camera that looks straight down. */
  up?: Vector3;
  /** Draws how far away everything is instead, for what is put in later: see depth.glsl. */
  isDepth?: boolean;
  focus?: Focus;
  /** The enemy is simply there: without the flash of its arrival in the older film. */
  isCalm?: boolean;
  /** The time at which the enemy is drawn, when that is another than the ship's: where it stands and how hot it is. */
  enemy?: number;
  /** Small shots in the air, as bolt.vert.glsl reads them, and where the enemy's guns look meanwhile. */
  volley?: {
    bolts: InstancedBufferGeometry;
    aim: (gun: number) => number | undefined;
    /** The flash of a gun, which takes the place of the light of the enemy's fire. */
    light: (t: number, near: Vector3) => { at: Vector3; bright: number } | undefined;
  };
  /** Where the small ships fly, instead of where the older film has them: the last is his. No place: it is not there. */
  boats?: readonly (Flown | undefined)[];
  /** Seconds since the Titan broke, as the newer film has it: see apart.ts. */
  apart?: number;
  /** The enemy's beam, when it comes at another time than in the older film: where it ends, and where it was just before. */
  beam?: { end: Vector3; was: Vector3; on: number };
  /** How hard his engines push: 1 is as in the older film. */
  burn?: number;
  /** The field in the hangar's mouth, and the ships that go through it. */
  field?: readonly Pass[];
  /** His ship was struck: a corner of it is gone. */
  isStruck?: boolean;
  /** A piece of the wreck that flies by: where it is, and how far it has turned. */
  piece?: { at: Vector3; turned: number };
  /** Cold wreckage and people that float beside the torn ship. */
  floats?: readonly Float[];
  people?: readonly Floating[];
  /** Only the sky and the planet: without the ships. */
  isBare?: boolean;
  /** Without the small people of the older film. */
  isEmpty?: boolean;
  /** The wound after its fire: dark and cold inside, with a thin hot rim. Seconds since it was cut. */
  cold?: number;
  /** How much hotter its fire burns than in the older film. */
  hot?: number;
  /** How much light the picture takes in, and how bright the stars are, against the older film. */
  exposure?: number;
  stars?: number;
}
export interface Mode {
  /** `film` follows the script, the others circle one ship at rest. */
  view: 'film' | 'claw' | 'home' | 'boat';
  /** Which of the small ships `boat` shows, from how far (in metres), and whether it stands on its legs. */
  boat?: { which: number; far: number; fov: number; legs?: boolean };
  style: Style;
  /** Turns the viewer has made round what the camera looks at, and how much closer they have come. */
  turn: { x: number; y: number; zoom: number };
  /** Keeps to the camera of one picture, for a clip of it. */
  shot?: string;
  /** Seen through a window: how much of its frame shows. */
  window?: number;
  /** Seen as a reflection in clear glass: how bright it is. */
  glass?: number;
  /** A camera of another film: where it stands at a time, how it leans, and its lens. */
  camera?: (t: number, look: Look) => Shown;
}

export class AttackStage {
  readonly mode: Mode = { view: 'film', style: 'mix', turn: { x: 0, y: 0, zoom: 1 } };
  readonly camera = new PerspectiveCamera(40, 16 / 9, TUNING.near, TUNING.far);
  readonly triangles: number;
  private readonly look: Look = { at: new Vector3(), to: new Vector3(), fov: 40 };
  private readonly ship: HomeShip;
  private readonly claw = new Group();
  private readonly near = new Scene();
  private readonly far = new Scene();
  private readonly back = new Scene();
  private readonly soft = new Scene();
  private readonly bright = new Scene();
  private readonly boats = boats(TUNING.boats);
  private readonly bridge = bridge();
  private readonly floating = floating();
  private readonly debris: Debris = debris();
  private readonly people = people();
  private readonly field = hangarField();
  private readonly chill = chill();
  /** The wreckage as it was, for his window. */
  /** The mix of large and middle pieces, for his window. */
  private readonly wreck: Wreck = wreck();
  private readonly suns: { ship: DirectionalLight; claw: DirectionalLight };
  private readonly fill = new DirectionalLight(new Color(1.1, 0.34, 0.09), 1);
  /** The planet's cool light on the claw. For a moment the blast's own light takes its place. */
  private readonly cool = new DirectionalLight(TUNING.cool.color, 1);
  private readonly heart = new PointLight(new Color(1, 0.16, 0.05), 0, 0, 1.4);
  private readonly fire = new PointLight(new Color(1, 0.5, 0.2), 0, 0, 1.6);
  /** Turns the enemy's guns to where they look at a time. */
  private guns: ((t: number, aim?: (gun: number) => number | undefined) => void) | null = null;
  private depths: FullscreenPass<Record<string, { value: unknown }>> | null = null;
  /** Another film's small shots. They are put in when they are first asked for. */
  private readonly volleys = new Map<InstancedBufferGeometry, Mesh>();
  /** What the newer film's end of the Titan throws out. It is put in when it is first asked for. */
  private parts: { jets: Jet[]; balls: Ball[]; mesh: Mesh } | null = null;
  private addParts!: () => { jets: Jet[]; balls: Ball[]; mesh: Mesh };
  private addVolley!: (bolts: InstancedBufferGeometry) => Mesh;
  private readonly clawTime = { value: 0 };
  private readonly clawCharge = { value: 0 };
  private readonly clawAwake = { value: 1 };
  private readonly clawRun = { value: NO_RUN };
  private readonly clawBreath = { value: 0 };
  private readonly bursts = bursts();
  private readonly jets: InstancedBufferGeometry;
  private readonly balls: InstancedBufferGeometry;
  private readonly world: WebGLRenderTarget;
  private readonly softly = new WebGLRenderTarget(2, 2, {
    type: HalfFloatType,
    depthBuffer: false,
  });
  private readonly corners = new WebGLRenderTarget(2, 2, { depthBuffer: false });
  private readonly light = new WebGLRenderTarget(2, 2, { type: HalfFloatType, depthBuffer: false });
  private readonly bloom: BloomChain;
  private readonly corner;
  private readonly rags = new WebGLRenderTarget(2, 2, { type: HalfFloatType, depthBuffer: false });
  private readonly haze;
  private readonly lay;
  private readonly finish;
  private readonly fx;
  private size = { w: 2, h: 2 };
  private frame = 0;
  /** The camera of another film, and its lens. */
  private own: Shown | undefined;
  private lens: Lens | null = null;
  /** The guns and the small shots, if they are asked for. */
  private readonly fight = PROPOSED.fight ? new Fight() : null;
  private readonly place = new Vector3();
  private readonly pull = new Matrix4();
  private readonly way = new Quaternion();
  private readonly shield: Shield = { on: 0, press: 0, load: 0, gone: 0, since: 0 };

  constructor(
    readonly renderer: WebGLRenderer,
    skySize = TUNING.sky,
    samples = 4,
  ) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    const { near, far, back } = this;

    this.world = new WebGLRenderTarget(2, 2, { type: HalfFloatType, samples });
    this.world.depthTexture = new DepthTexture(2, 2, UnsignedIntType);

    // The ships.
    this.ship = breakableShip();
    near.add(
      this.ship.group,
      this.floating.group,
      this.debris.group,
      this.debris.lone,
      this.people.group,
      this.field.mesh,
      this.chill.lamps,
      ...this.boats,
    );
    near.add(this.wreck.group);
    this.ship.group.add(this.bridge.group);
    let triangles = this.ship.triangles + this.people.triangles + this.bridge.triangles;
    const enemy = enemyShip();
    // Its heart is drawn by itself, finer than the rest.
    for (const o of enemy.children.filter((o) => (o as Mesh).geometry?.type === 'SphereGeometry'))
      enemy.remove(o);
    const { radius, around, down } = TUNING.heart;
    const core = new Mesh(new SphereGeometry(radius, around, down), this.clawHeart());
    core.frustumCulled = false;
    this.claw.add(core);
    for (const { geometry, material, isLight } of weld(enemy, false)) {
      triangles += geometry.getAttribute('position').count / 3;
      const mesh = new Mesh(geometry, isLight ? this.clawFire() : this.clawSkin(material));
      mesh.castShadow = mesh.receiveShadow = !isLight;
      mesh.frustumCulled = false;
      this.claw.add(mesh);
    }
    if (HULLS) {
      // Its guns turn, each by itself, so they are not welded to it.
      const { geometry, many, turn } = guns();
      const one = new Group();
      one.add(new Mesh(geometry, alloy()));
      for (const { geometry: g, material } of weld(one, false)) {
        const mesh = new InstancedMesh(g, this.clawSkin(material), many);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.claw.add(mesh);
        this.guns = (t, aim) => turn(mesh, t, aim);
        triangles += (g.getAttribute('position').count / 3) * many;
      }
    }
    this.triangles = triangles;
    this.claw.matrixAutoUpdate = false;
    far.add(this.claw);

    // Light: the sun with a shadow map for each ship, as they are of such different size.
    const sun = (color: Color, reach: number, size: number) => {
      const l = new DirectionalLight(color, 1);
      l.castShadow = true;
      l.shadow.mapSize.set(size, size);
      l.shadow.bias = -0.0005;
      l.shadow.normalBias = reach * 0.0014;
      Object.assign(l.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
      Object.assign(l.shadow.camera, { near: 0.1, far: reach * 4 });
      return l;
    };
    this.suns = {
      ship: sun(new Color(4.6, 4.2, 3.7), TUNING.reach.ship, TUNING.shadow.ship),
      claw: sun(
        new Color(6.6, 6.0, 5.4),
        TUNING.reach.claw,
        HULLS ? TUNING.shadow.ring : TUNING.shadow.claw,
      ),
    };
    // Its armour is round and large: a little more room, or the edge of its own shadow has steps.
    if (HULLS) this.suns.claw.shadow.normalBias = TUNING.reach.claw * 0.0034;
    this.fill.position.set(-1, 0.2, 0.55);
    const { cool } = this;
    near.add(this.suns.ship, this.suns.ship.target, this.fill, this.fire);
    if (HULLS) {
      this.fill.visible = false;
      this.suns.ship.color.copy(NEW_LIGHT.sun.ship);
      this.suns.claw.color.copy(NEW_LIGHT.sun.claw);
      for (const scene of [near, far]) {
        const below = new HemisphereLight(
          ...([NEW_LIGHT.planet, NEW_LIGHT.stars] as const),
          scene === far ? NEW_LIGHT.dark : 1,
        );
        below.position.copy(NEW_LIGHT.from);
        scene.add(below);
      }
    } else
      near.add(new HemisphereLight(new Color(0.05, 0.07, 0.15), new Color(0.14, 0.2, 0.34), 1));
    far.add(this.suns.claw, this.suns.claw.target, cool, this.heart);
    if (!HULLS) far.add(new AmbientLight(new Color(0.07, 0.08, 0.15), 1));

    this.makeSky(skySize, back);

    // What is made of light.
    const range = { value: new Vector2(TUNING.near, TUNING.far) };
    const depth = tex(this.world.depthTexture);
    this.fx = {
      ...{ tDepth: depth, uRange: range, uSize: { value: new Vector2() }, uT: { value: 0 } },
      ...{
        uSun: { value: SUN },
        uFrom: { value: TANK },
        uEye: { value: this.camera.position },
        uFlash: { value: new Color() },
      },
      ...{ tNoise: tex(noiseBox()), tHeat: tex(), tCover: tex() },
      ...{ uPixel: { value: 0.001 }, uShutter: { value: TUNING.shutter } },
      uBits: { value: new Vector2(1, 1) },
    };
    const layer = (vertexShader: string, fragmentShader: string, isAdded: boolean) =>
      new RawShaderMaterial({
        ...{ glslVersion: GLSL3, uniforms: this.fx, depthTest: false, depthWrite: false },
        vertexShader: `precision highp float;\nprecision highp int;\nprecision highp sampler2D;\n${vertexShader}`,
        fragmentShader: `precision highp float;\nprecision highp int;\nprecision highp sampler2D;\n${fragmentShader}`,
        ...{ transparent: true, blending: isAdded ? AdditiveBlending : CustomBlending },
        ...{ blendSrc: OneFactor, blendDst: isAdded ? OneFactor : OneMinusSrcAlphaFactor },
        ...{ premultipliedAlpha: true, side: BackSide },
      });
    const instanced = (from: BufferGeometry, many: number, sizes: Record<string, number>) => {
      const g = new InstancedBufferGeometry();
      g.index = from.index;
      g.setAttribute('position', from.getAttribute('position'));
      for (const [k, n] of Object.entries(sizes))
        g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(many * n), n));
      g.instanceCount = 0;
      return g;
    };
    const put = (scene: Scene, g: BufferGeometry, m: RawShaderMaterial, order: number) => {
      const mesh = new Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      scene.add(mesh);
      return mesh;
    };
    this.jets = instanced(new BoxGeometry(2, 2, 2), this.bursts.jets.length, {
      iAt: 4,
      iWay: 4,
      iShape: 4,
      iLook: 2,
    });
    this.balls = instanced(new PlaneGeometry(2, 2).rotateY(Math.PI), TUNING.mostBalls, {
      iAt: 4,
      iLook: 4,
      iTorn: 1,
    });
    put(
      this.soft,
      this.jets,
      layer(jetVert, `${PROPOSED.space ? '#define STRAIGHT\n' : ''}${jetFrag}`, false),
      1,
    );
    put(this.soft, this.balls, layer(ballVert, ballFrag, false), 0);
    const sparks = layer(sparkVert, sparkFrag, true);
    sparks.side = 2;
    put(this.bright, this.makeSparks(this.bursts.sprays), sparks, 0);
    this.addParts = () => {
      const { jets, balls, sprays } = apart(this.bursts);
      const mesh = put(this.bright, this.makeSparks(sprays), sparks, 0);
      return { jets, balls, mesh };
    };
    this.addVolley = (g) => {
      const slim = layer(`#define SLIM\n${boltVert}`, `#define SLIM\n${boltFrag}`, true);
      slim.side = 2;
      return put(this.bright, g, slim, 1);
    };
    if (this.fight) {
      const bolts = layer(boltVert, boltFrag, true);
      bolts.side = 2;
      put(this.bright, this.fight.bolts, bolts, 1);
      near.add(this.fight.group);
    }

    const { mips, ...curve } = TUNING.bloom;
    this.bloom = new BloomChain((s) => resolveIncludes(s, { common, 'safe-sample': safeSample }), {
      ...curve,
      mips,
    });
    this.corner = new FullscreenPass(
      `${PROPOSED.ships ? '#define SMOOTH\n' : ''}${HULLS ? '#define NEAREST_SIDE\n' : ''}${corner}`,
      {
        ...{ tDepth: depth, uRange: range, uTan: { value: new Vector2() } },
        ...{ uTexel: { value: new Vector2() }, uPixels: { value: 0 } },
      },
    );
    const lights = () => Array.from({ length: 6 }, () => new Vector4());
    this.lay = new FullscreenPass(
      `${PROPOSED.space ? '#define STRAIGHT\n' : ''}${PROPOSED.fight ? '#define FIGHT\n' : ''}${noise}\n${kit}\n${haze}\n${layGlsl}`,
      {
        ...{ tWorld: tex(this.world.texture), tDepth: depth, tSoft: tex(this.softly.texture) },
        ...{ tShade: tex(this.corners.texture), tHaze: tex(this.rags.texture) },
        ...{ uUnproject: { value: new Matrix4() } },
        ...{ uEye: this.fx.uEye, uAhead: { value: new Vector3() }, uRange: range, uT: this.fx.uT },
        ...{
          uSource: { value: new Vector3() },
          uEnd: { value: new Vector3() },
          uBeam: { value: 0 },
        },
        ...{
          uShield: { value: 0 },
          uLoad: { value: 0 },
          uGone: { value: 0 },
          uBlast: { value: 0 },
        },
        ...{
          uShieldHit: { value: SHIELD_HIT },
          uBlastAt: { value: TANK },
          uGas: { value: 1 },
        },
        ...{ uPress: { value: 0 }, uSince: { value: 0 }, uWarp: { value: -9 } },
        uShell: { value: SHELL_SPEED },
        ...{
          uTail: { value: new Vector4() },
          uDriveWay: { value: [0, 1, 2].map(() => new Vector3()) },
        },
        uRise: { value: BEAM_WAY.clone().multiplyScalar(-TUNING.hit.above) },
        uNozzles: { value: Array.from({ length: 12 }, () => new Vector4()) },
        ...{ uWarpAt: { value: new Vector3() }, uWarpWay: { value: WARP_WAY } },
        ...{
          uGlow: { value: lights() },
          uGlowTint: { value: Array.from({ length: 6 }, () => new Vector3()) },
        },
        ...this.fight?.uniforms,
        ...{ uFade: { value: 1 }, uSun: { value: SUN }, uSunAt: { value: new Vector4() } },
      },
    );
    const { uUnproject, uEye, uBlastAt, uBlast, uShell } = this.lay.uniforms;
    this.haze = new FullscreenPass(`${noise}\n${kit}\n${haze}\n${hazeFrag}`, {
      ...{ uUnproject, uEye, uBlastAt, uBlast, uShell },
    });
    this.finish = new FullscreenPass(resolveIncludes(finish, { common, agx }), {
      ...{
        tWorld: tex(this.light.texture),
        tBloom: tex(this.bloom.texture),
        uAspect: { value: 1 },
      },
      ...{ uBloom: { value: TUNING.bloomGain * this.bloom.normalise }, uExposure: { value: 1 } },
      ...{ uFrame: { value: 0 }, uWindow: { value: 0 }, uGlass: { value: 0 } },
    });
  }

  /** The four real people on the bridge, and its alarm lamp. Without them it has two simple figures. */
  loadAlarm(...given: Parameters<Bridge['alarmed']>): void {
    this.bridge.alarmed(...given);
  }
  /** The recorded fire. Without it the scene runs with jets and sparks only. */
  async loadFire(fire: Fire): Promise<void> {
    const load = new TextureLoader();
    const [heat, cover] = await Promise.all([
      load.loadAsync(fire.heat),
      load.loadAsync(fire.cover),
    ]);
    for (const t of [heat!, cover!]) {
      t.generateMipmaps = true;
      t.minFilter = LinearMipmapLinearFilter;
      this.renderer.initTexture(t);
    }
    this.fx.tHeat.value = heat!;
    this.fx.tCover.value = cover!;
  }

  /** Its windows and edges sleep and wake with the fire inside. */
  private clawSkin(m: Material): Material {
    const was = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.customProgramCacheKey = () => `${key} claw`;
    m.onBeforeCompile = (s, renderer) => {
      was.call(m, s, renderer);
      Object.assign(s.uniforms, {
        uAwake: this.clawAwake,
        uBreath: this.clawBreath,
        uCharge: this.clawCharge,
        uRun: this.clawRun,
      });
      if (s.uniforms.uWindows) s.uniforms.uWindows.value *= TUNING.clawWindows;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${LIT}\nuniform float uBreath, uCharge;`)
        .replace(
          '#include <lights_physical_fragment>',
          `${HULLS ? LAMPLIGHT : GAPLIGHT}
          totalEmissiveRadiance *= lit(vShip);
          { // The heart's own red falls on what is turned to it, and breathes.
            float far = max(length(vShip), 16.0), turned = max(0.0, 0.25 + 0.75 * dot(normalize(vFace), -vShip / far));
            totalEmissiveRadiance += uBreath * ${HULLS ? HEART_WARM : 'vec3(1.0, 0.13, 0.04)'} * turned * 256.0 / (far * far) * (diffuseColor.rgb * 5.0 + 0.03);
          }
          { // The planet's light along its edges, so that it never sinks into the black.
            vec3 away = normalize(vViewPosition); float side = pow(1.0 - clamp(dot(normal, away), 0.0, 1.0), 2.5);
            float below = smoothstep(-0.5, 0.8, dot(normal, mat3(viewMatrix) * vec3(0.28, -0.84, 0.47)));
            totalEmissiveRadiance += vec3(${(HULLS ? NEW_LIGHT.rim : TUNING.rim).toArray().join(', ')}) * side * (0.25 + 0.75 * below) * min(diffuseColor.rgb * 7.0, vec3(1.0));
          }\n#include <lights_physical_fragment>`,
        );
    };
    return m;
  }

  /** Its fire shows through the gills, uneven and deep. As it charges, light runs down both arms to the heart. */
  private clawFire(): ShaderMaterial {
    if (HULLS)
      return new ShaderMaterial({
        glslVersion: GLSL3,
        uniforms: {
          uT: this.clawTime,
          uCharge: this.clawCharge,
          uAwake: this.clawAwake,
          uRun: this.clawRun,
          uLens: { value: new Vector4(...RING_LIGHT.lens) },
          uLamp: { value: new Vector3(...RING_LIGHT.color) },
        },
        vertexShader:
          'in vec3 color; out vec3 vPlace; out vec3 vMark; void main() { vPlace = position; vMark = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        side: DoubleSide,
        fragmentShader: `#define RUN_LAMPS ${TUNING.run.lamps}.0\n${LIT}\n${energyFrag}`,
      });
    return new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms: {
        uT: this.clawTime,
        uCharge: this.clawCharge,
        uAwake: this.clawAwake,
        uRun: this.clawRun,
      },
      vertexShader: `${LIT} in vec3 color; uniform float uT, uCharge; out vec3 vLight; out vec3 vPlace;
        void main() {
          float a = abs(atan(position.x, position.y));
          float pulse = pow(0.5 + 0.5 * sin(a * 5.0 + uT * (2.0 + 7.0 * uCharge)), 3.0);
          vLight = color * (0.55 + 0.35 * pulse + uCharge * (0.4 + 1.8 * pulse)) * lit(position) * glows(position, ${TUNING.run.lamps}.0); vPlace = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `in vec3 vLight; in vec3 vPlace; out vec4 outColor;\n${noise}
        void main() {
          float ragged = smoothstep(-0.25, 0.5, n1(vPlace * 0.16) + 0.6 * n1(vPlace * 0.55));
          outColor = vec4(vLight * vec3(1.0, 0.55, 0.5) * (0.04 + 0.7 * ragged * ragged), 1.0);
        }`,
    });
  }
  private clawHeart(): ShaderMaterial {
    return new ShaderMaterial({
      ...{ glslVersion: GLSL3, vertexShader: `${noise}\n${HULLS ? glassVert : heartVert}` },
      fragmentShader: `${noise}\n${HULLS ? glassFrag : heartFrag}`,
      uniforms: { uT: this.clawTime, uCharge: this.clawCharge, uSun: { value: SUN } },
    });
  }

  /** Draws the sky once into a box, and what hulls mirror from it. */
  private makeSky(size: number, scene: Scene): void {
    const { renderer } = this;
    const uniforms = { uSun: { value: SUN } };
    const shader = (body: string) =>
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, uniforms, side: BackSide, depthTest: false, blending: NoBlending },
        vertexShader:
          'out vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `precision highp int; in vec3 vWay; out vec4 outColor;\n${noise}\n${kit}\n${sky}\n${HULLS ? WITH_WORLD : ''}\nvoid main() { vec3 d = normalize(vWay); outColor = vec4(${body}, 1.0); }`,
      });
    const bake = (body: string, n: number) => {
      const room = new Scene();
      room.add(new Mesh(new BoxGeometry(10, 10, 10), shader(body)));
      const box = new WebGLCubeRenderTarget(n, { type: HalfFloatType, depthBuffer: false });
      new CubeCamera(0.1, 100, box).update(renderer, room);
      return box;
    };
    const planet1 = HULLS ? this.bakeWorld(size * 2) : null;
    if (planet1) {
      Object.assign(uniforms, { tWorld: tex(planet1.texture), uInto: { value: planet1.into } });
    }
    const seen = bake(planet1 ? 'withWorld(d)' : 'behind(d)', HULLS ? size / 2 : size);
    // Large soft lamps that only show in polished plates, as in a photographer's studio.
    const lamps = `min(behind(d) + vec3(1.5, 1.75, 2.2) * smoothstep(0.30, 0.62, d.y) * smoothstep(1.0, 0.80, d.y) * smoothstep(0.35, -0.35, d.x)
      + vec3(2.6, 1.0, 0.35) * smoothstep(0.22, 0.05, abs(d.y - 0.05)) * smoothstep(0.55, 0.95, d.z) + vec3(0.05, 0.06, 0.10), 30.0)`;
    // In the new look they mirror the real sky and the planet, and nothing that is not there.
    const mirrored = bake(HULLS ? 'min(withWorld(d), 30.0)' : lamps, 128);
    const mirror = new PMREMGenerator(renderer).fromCubemap(mirrored.texture).texture;
    this.near.environment = this.far.environment = this.mirror = mirror;
    if (PROPOSED.ships) {
      // Smooth, polished hulls show the sky as it is, so theirs is finer. Above them it is almost black, and black is all that
      // silver would show. So they mirror a long soft band of light round the sky, a fainter one below, and one overhead, as the plates
      // of the Titan do with their lamps.
      const band = `min(${HULLS ? 'withWorld(d)' : 'behind(d)'}, 30.0) + vec3(0.03, 0.036, 0.05) * smoothstep(-0.1, 0.9, d.y)
        + vec3(2.7, 2.85, 3.1) * smoothstep(0.26, 0.31, d.y) * smoothstep(0.66, 0.36, d.y) * (0.35 + 0.65 * smoothstep(-0.7, 0.8, dot(normalize(d.xz + 1e-4), vec2(-0.75, 0.66))))
        + vec3(0.9, 1.05, 1.3) * smoothstep(-0.16, -0.22, d.y) * smoothstep(-0.62, -0.3, d.y) * (0.4 + 0.6 * smoothstep(-0.6, 0.8, dot(normalize(d.xz + 1e-4), vec2(0.8, -0.6))))
        + vec3(1.0, 1.1, 1.3) * smoothstep(0.17, 0.12, abs(d.x + 0.1)) * smoothstep(0.75, 0.85, d.y)`;
      const sharp = bake(band, TUNING.polished);
      const theirs = new PMREMGenerator(renderer).fromCubemap(sharp.texture).texture;
      for (const b of this.boats) craftOf(b)?.mirror(theirs);
    }
    this.far.environmentIntensity = HULLS ? NEW_LIGHT.mirrors : 0.6;
    const dome = new Mesh(
      new BoxGeometry(2, 2, 2),
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, side: BackSide, depthTest: false, depthWrite: false },
        uniforms: {
          ...{ tSky: { value: seen.texture }, uNight: this.night, uSun: uniforms.uSun },
          ...(planet1 ? { tWorld: tex(planet1.texture), uInto: { value: planet1.into } } : {}),
          ...{ uFrom: { value: TANK }, uNow: this.blastNow },
        },
        vertexShader:
          'out vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0); }',
        fragmentShader: `precision highp int; uniform samplerCube tSky; uniform vec4 uNight; uniform vec3 uFrom; uniform vec2 uNow; in vec3 vWay; out vec4 outColor;\n${noise}\n${night}\n${HULLS ? IN_WORLD : ''}
          void main() { vec3 d = normalize(vWay), c = texture(tSky, d).rgb; ${HULLS ? 'c = mix(c, inWorld(d), worldHere(d));' : ''} outColor = vec4(uNight.w > 0.0 ? nightSide(d, c) : uNow.y > 0.002 ? blastOnPlanet(d, c, uFrom, uNow) : c, 1.0); }`,
      }),
    );
    dome.frustumCulled = false;
    dome.renderOrder = -2;
    scene.add(dome);

    const rng = makeRng(derive(0, 'attack-stars'));
    const [at, tint] = [[] as number[], [] as number[]];
    const planet = new Vector3(300, -900, 500);
    const edge = Math.cos(Math.asin(690 / planet.length()) + 0.004);
    planet.normalize();
    const p = new Vector3();
    for (let i = 0; i < TUNING.stars; i++) {
      p.set(rng.normal(), rng.normal(), rng.normal()).normalize();
      if (p.dot(planet) > edge) continue;
      at.push(p.x, p.y, p.z);
      const bright = 0.12 + 5 * rng.float() ** 9;
      const warm = rng.float();
      tint.push(bright * (1 - 0.35 * warm), bright * 0.82, bright * (0.55 + 0.45 * warm), bright);
    }
    // A long lens sees so little of the sky that it would hold no star at all. It shows the faint ones as well.
    for (const { way } of NIGHTS.values())
      for (let i = 0; i < TUNING.faint.many; i++) {
        p.set(rng.normal(), rng.normal(), rng.normal()).multiplyScalar(TUNING.faint.wide).add(way);
        p.normalize();
        at.push(p.x, p.y, p.z);
        const bright = 0.05 + 1.6 * rng.float() ** 7;
        tint.push(bright * 0.9, bright * 0.85, bright, -bright);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(at, 3));
    g.setAttribute('aTint', new Float32BufferAttribute(tint, 4));
    const stars = new Points(
      g,
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, depthTest: false, depthWrite: false, transparent: true },
        ...{
          blending: AdditiveBlending,
          uniforms: {
            uTall: this.tall,
            uNight: this.night,
            uSeen: this.starsSeen,
            uBright: this.starsBright,
          },
        },
        vertexShader: `in vec4 aTint; uniform float uTall, uSeen, uBright; uniform vec4 uNight; out vec3 vTint;
          void main() { float k = uTall / 1080.0, s = max(2.2, (2.0 + 1.5 * sqrt(abs(aTint.a))) * k); float rank = pow(clamp((abs(aTint.a) - 0.12) / 5.0, 0.0, 1.0), 0.11); vTint = aTint.rgb * 1.5 * uBright * smoothstep(1.0 - rank, 1.2 - rank, uSeen * 1.2);
            gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0); gl_PointSize = s;
            if (uNight.w > 0.0 ? dot(normalize(position), uNight.xyz) > cos(uNight.w) : aTint.a < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            ${PROPOSED.space ? `if (aTint.a < 0.0) vTint *= smoothstep(${TUNING.faint.lens[0]!.toFixed(1)}, ${TUNING.faint.lens[1]!.toFixed(1)}, projectionMatrix[1][1]);` : ''} }`,
        fragmentShader:
          'in vec3 vTint; out vec4 outColor; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; outColor = vec4(vTint * exp(-dot(q, q) * 3.0), 1.0); }',
      }),
    );
    stars.frustumCulled = false;
    stars.renderOrder = -1;
    scene.add(stars);
  }
  /** The planet, once and finely, as a picture of its own: it takes less memory than so fine a sky all round would. */
  private bakeWorld(size: number): { texture: Texture; into: Matrix4 } {
    const { renderer } = this;
    const eye = new PerspectiveCamera(WORLD.wide, 1, 0.1, 10);
    eye.up.set(0, 0, 1);
    eye.lookAt(NEW_LIGHT.from);
    eye.updateMatrixWorld();
    const target = new WebGLRenderTarget(size, size, { depthBuffer: false });
    Object.assign(target.texture, { generateMipmaps: true, anisotropy: 8 });
    target.texture.minFilter = LinearMipmapLinearFilter;
    const from = eye.projectionMatrixInverse.clone().premultiply(eye.matrixWorld);
    const pass = new FullscreenPass(
      `precision highp int; ${noise}\n${kit}\n${sky}\n${worldGlsl}
      in vec2 vUv; out vec4 outColor; uniform mat4 uFrom;
      void main() { vec4 q = uFrom * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(q.xyz / q.w); vec4 p = world(vec3(0.0), d, vec3(300.0, -900.0, 500.0), 690.0, uSun);
        vec3 c = veil(d) * (1.0 - p.a) + p.rgb; float grain = 0.5 * hash3(vec3(gl_FragCoord.xy, 9.0)).x;
        outColor = vec4(sqrt(clamp(c / ${WORLD.most.toFixed(1)}, 0.0, 1.0)) + grain / 255.0, 1.0); }`,
      { uSun: { value: SUN }, uFrom: { value: from } },
    );
    // Piece by piece, so that no single one takes the graphics chip too long.
    const many = WORLD.pieces;
    target.scissorTest = true;
    for (let i = 0; i < many * many; i++) {
      const step = size / many;
      target.scissor.set((i % many) * step, Math.floor(i / many) * step, step, step);
      pass.render(renderer, target);
      renderer.getContext().flush();
    }
    target.scissorTest = false;
    return {
      texture: target.texture,
      into: eye.projectionMatrix.clone().multiply(eye.matrixWorldInverse),
    };
  }
  private readonly starsSeen = { value: 1 };
  private readonly starsBright = { value: 1 };
  private readonly tall = { value: 1080 };
  /** Where the planet's night side is for this shot, and how large, in radians. Size 0: the sky as it is. */
  private readonly night = { value: new Vector4() };
  /** Seconds since the last blast, and how bright its light is on the planet. */
  private readonly blastNow = { value: new Vector2(9, 0) };
  /** What polished things mirror. */
  mirror: Texture | null = null;

  private makeSparks(sprays: readonly Spray[]): InstancedBufferGeometry {
    const rng = makeRng(derive(0, 'attack-sparks'));
    const [from, go, life]: number[][] = [[], [], []];
    const [p, w] = [new Vector3(), new Vector3()];
    const { share, narrow, wide } = TUNING.rays;
    for (const s of sprays) {
      const { at, way, go: along } = leaves(s);
      const rays = Array.from({ length: s.rays ?? 0 }, () => ({
        way: new Vector3(rng.normal(), rng.normal(), rng.normal())
          .normalize()
          .multiplyScalar(s.wide < 2 ? s.wide : 1)
          .addScaledVector(way, s.wide < 2 ? 1 : 0)
          .normalize(),
        wide: narrow + (wide - narrow) * rng.float() ** 2,
        fast: 0.35 + 0.75 * rng.float(),
      }));
      for (let i = 0; i < s.many; i++) {
        p.set(rng.normal(), rng.normal(), rng.normal());
        p.normalize();
        w.copy(way);
        if (s.wide >= 2) w.copy(p);
        else w.addScaledVector(p, s.wide * rng.float() ** 0.5).normalize();
        // The first bundles hold the most.
        const ray =
          rng.float() < share ? rays[Math.floor(rays.length * rng.float() ** 1.6)] : undefined;
        if (ray) w.copy(ray.way).addScaledVector(p, ray.wide).normalize();
        w.multiplyScalar(s.speed[0] + (s.speed[1] - s.speed[0]) * rng.float() ** 1.8);
        if (ray) w.multiplyScalar(ray.fast);
        w.add(along);
        from!.push(at.x + p.x * 0.12, at.y + p.y * 0.12, at.z + p.z * 0.12);
        go!.push(w.x, w.y, w.z);
        const long = s.life[0] + (s.life[1] - s.life[0]) * rng.float() ** 1.5;
        const seed = 0.02 + 0.98 * rng.float();
        const size = s.size * (s.rays ? 0.22 + 2 * rng.float() ** 7 : 0.4 + 1.2 * rng.float() ** 2);
        life!.push(s.from + s.during * rng.float(), long, size, s.hot ? seed : -seed);
      }
    }
    const g = new InstancedBufferGeometry();
    const flat = new PlaneGeometry(2, 2);
    g.index = flat.index;
    g.setAttribute('position', flat.getAttribute('position'));
    g.setAttribute('iFrom', new InstancedBufferAttribute(new Float32Array(from!), 3));
    g.setAttribute('iGo', new InstancedBufferAttribute(new Float32Array(go!), 3));
    g.setAttribute('iLife', new InstancedBufferAttribute(new Float32Array(life!), 4));
    g.instanceCount = life!.length / 4;
    return g;
  }

  resize(w: number, h: number): void {
    if (this.size.w === w && this.size.h === h) return;
    this.size = { w, h };
    const [sw, sh] = [
      Math.max(2, Math.round(w * TUNING.soft)),
      Math.max(2, Math.round(h * TUNING.soft)),
    ];
    this.world.setSize(w, h);
    this.light.setSize(w, h);
    this.softly.setSize(sw, sh);
    this.corners.setSize(sw, sh);
    this.rags.setSize(sw, sh);
    this.bloom.setSize(w, h);
    this.fx.uSize.value.set(sw, sh);
    this.fx.uPixel.value = 1 / h;
    this.tall.value = h;
    this.camera.aspect = w / h;
    this.finish.uniforms.uAspect.value = w / h;
  }

  private aim(t: number, clock: number): void {
    const { look, mode, camera } = this;
    const night = mode.view === 'film' && mode.shot ? NIGHTS.get(mode.shot) : undefined;
    if (night) this.night.value.set(night.planet.x, night.planet.y, night.planet.z, night.size);
    else this.night.value.w = 0;
    this.own = mode.camera?.(t, look);
    if (this.own) this.night.value.w = 0;
    else if (mode.view === 'film') film(t, look, mode.shot);
    else if (mode.view === 'claw') {
      clawPose(WHEN.beam, look.to, this.way);
      const a = 3.78 + 0.5 * Math.sin(clock * 0.12);
      look.at.set(Math.sin(a) * 760, -40, Math.cos(a) * 760).add(look.to);
      look.to.y += 45;
      look.fov = 44;
    } else if (mode.view === 'boat') {
      look.to.copy(TUNING.portrait);
      look.fov = mode.boat?.fov ?? 26;
      look.at.set(0, 0, -(mode.boat?.far ?? 26) / 10).add(look.to);
    } else {
      const a = -2.35 + clock * 0.1;
      look.to.set(0, 0.4, -1);
      look.at.set(Math.sin(a) * 43, 10, Math.cos(a) * 43);
      look.fov = 40;
    }
    const { x, y, zoom } = mode.turn;
    if (x !== 0 || y !== 0 || zoom !== 1) {
      const p = this.place.copy(look.at).sub(look.to);
      const far = p.length();
      const up = Math.min(1.45, Math.max(-1.45, Math.asin(p.y / far) + y));
      const round = Math.atan2(p.x, p.z) + x;
      p.set(Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up));
      look.at.copy(look.to).addScaledVector(p, far * zoom);
    }
    camera.position.copy(look.at);
    camera.up.copy(this.own?.up ?? TUNING.up);
    camera.lookAt(look.to);
    if (this.own?.roll) camera.rotateZ(this.own.roll);
    // A tall screen sees as wide as a flat one would at 3:2.
    const least = 1.5;
    const tan = Math.tan((look.fov * Math.PI) / 360) * Math.max(1, least / camera.aspect);
    camera.fov = (Math.atan(tan) * 360) / Math.PI;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** A wound whose fire is out: one cold lamp of the hall is all that lights it. */
  private dark(): void {
    const u = this.lay.uniforms;
    for (const g of u.uGlow.value.slice(1)) g.w = 0;
    const { at, color } = TUNING.hallLamp;
    this.fire.position.fromArray(at);
    this.fire.color.fromArray(color);
    this.fire.intensity = TUNING.hallLamp.bright;
    this.fx.uFlash.value.setScalar(0);
  }
  private lightUp(t: number, clock: number): void {
    const { lay, heart, fire, suns } = this;
    const u = lay.uniforms;
    const foe = this.own?.enemy ?? t;
    const own = this.own?.beam;
    const on = this.own?.apart !== undefined ? (own?.on ?? 0) : beamOn(t);
    const [glow, tint] = [u.uGlow.value, u.uGlowTint.value];
    for (const g of glow) g.w = 0;
    for (const g of u.uNozzles.value) g.w = 0;
    u.uTail.value.w = 0;
    clawPose(this.mode.view === 'film' ? foe : WHEN.beam, this.claw.position, this.claw.quaternion);
    this.stretch(this.mode.view === 'film' ? warpStretch(t) : 1);
    const heat = this.mode.view === 'film' ? charge(foe) * (this.own?.hot ?? 1) : 0.35;
    this.clawTime.value = this.mode.view === 'film' ? t : clock;
    this.clawCharge.value = heat;
    const volley = this.own?.volley;
    this.guns?.(this.clawTime.value, volley?.aim);
    if (volley && !this.volleys.has(volley.bolts))
      this.volleys.set(volley.bolts, this.addVolley(volley.bolts));
    for (const [bolts, mesh] of this.volleys) mesh.visible = bolts === volley?.bolts;
    this.clawAwake.value = this.mode.view === 'film' ? awake(foe) : 1;
    this.clawRun.value = (this.mode.view === 'film' ? runOfLight(t) : null) ?? NO_RUN;
    const { rest, more, by, each } = TUNING.breath;
    const breath = 1 + by * Math.sin((this.clawTime.value * 2 * Math.PI) / each);
    this.clawBreath.value = Math.max(0, rest + more * heat) * breath;
    heart.position.copy(this.claw.position);
    if (HULLS) heart.color.lerpColors(WARM.rest, WARM.hot, Math.min(1, Math.max(0, heat)));
    heart.intensity = (HULLS ? 1500 : 5200) * Math.max(0, 0.4 + 1.6 * heat);
    const flash = this.own?.volley?.light(t, this.camera.position);
    if (flash) {
      heart.position.copy(flash.at);
      heart.intensity = flash.bright;
    }
    glow[0]!.set(...this.claw.position.toArray(), 16 + 20 * heat);
    tint[0]!
      .set(3, HULLS ? 0.75 - 0.25 * Math.min(1, Math.max(0, heat)) : 0.5, HULLS ? 0.12 : 0.15)
      .multiplyScalar(
        (HULLS ? 0.1 + 0.9 * Math.max(0, heat) ** 2 : 1) *
          Math.max(0, 0.01 + 0.3 * Math.max(0, heat + 0.29) ** 0.5 + 0.6 * heat),
      );
    suns.claw.target.position.copy(this.claw.position);
    suns.claw.position.copy(this.claw.position).addScaledVector(SUN, TUNING.reach.claw * 2);
    suns.ship.position.copy(SUN).multiplyScalar(TUNING.reach.ship * 2);

    u.uBeam.value = on;
    u.uSource.value.copy(this.claw.position);
    if (own) u.uEnd.value.copy(own.end);
    else beamEnd(t, u.uEnd.value);
    // Through the ship, it goes on for a way beyond.
    if (t > WHEN.pierce && on > 0) {
      glow[1]!.set(...u.uEnd.value.toArray(), 1.5 + 2.2 * Math.exp(-(t - WHEN.pierce) * 5));
      tint[1]!.set(2.6, 1.5, 0.9).multiplyScalar(0.9 + 0.2 * Math.sin(t * 53));
      if (PROPOSED.space && t > WHEN.sweep) {
        const { tail, flares } = TUNING.hit;
        const back = own
          ? this.place.copy(own.was)
          : cutPoint(Math.max(0, cutAt(t) - tail), this.place);
        u.uTail.value.set(...back.applyMatrix4(shipPose(t, this.pull)).toArray(), 1);
        glow[1]!.w *= flares + 0.25 * Math.sin(t * 31) * Math.sin(t * 19);
      }
    }
    const shield = shieldAt(this.mode.view === 'film' ? t : 0, this.shield);
    u.uShield.value = shield.on;
    u.uPress.value = shield.press;
    u.uSince.value = shield.since;
    u.uLoad.value = shield.load;
    u.uGone.value = shield.gone;
    if (shield.press > 0.01) {
      glow[3]!.set(...SHIELD_HIT.toArray(), 2.6);
      tint[3]!.set(1.3, 1.5, 2.2).multiplyScalar(shield.press);
    }
    u.uWarp.value = this.mode.view === 'film' && !this.own?.isCalm ? t - WHEN.warp : -9;
    clawPose(WHEN.warp + TUNING.warpSettles, u.uWarpAt.value, this.way);

    // The star that swells before the sky bends round it.
    const swell = smooth(SHOT.s1d + 0.8, WHEN.warp, t) * (t < WHEN.warp ? 1 : 0);
    if (this.mode.view === 'film' && swell > 0 && !this.own?.isCalm) {
      glow[5]!.set(...u.uWarpAt.value.toArray(), 2 + 11 * swell);
      tint[5]!.set(2.2, 2.1, 2.4).multiplyScalar(0.3 + 1.4 * swell);
    }

    // The newer film has the same fire at another time.
    const since = this.own?.apart;
    const blast = since ?? t - WHEN.blast;
    const second = blast - (WHEN.second - WHEN.blast);
    // His ship's fire, to find it by against the hull.
    if (this.mode.view === 'film' && t > WHEN.last && t < WHEN.blast) {
      const o = this.boats[TUNING.boats - 1]!;
      const p = hisPlace(t, this.place).addScaledVector(
        o.getWorldDirection(boatWay),
        TUNING.nozzles,
      );
      const heavy = this.own?.boats?.some((b) => b?.drive !== undefined);
      const hard = heavy
        ? (this.own?.boats?.[TUNING.boats - 1]?.drive ?? 0)
        : this.own?.isStruck
          ? 0
          : (this.own?.burn ?? hisEngines(t));
      if (heavy) this.drive();
      else if (PROPOSED.space) {
        // Each of his four engines has its own small, white-hot nozzle, and no fog hangs behind them.
        u.uDriveWay.value[0]!.copy(boatWay);
        for (const [i, g] of u.uNozzles.value.entries()) {
          if (!NOZZLES[i]) continue;
          o.localToWorld(this.place.set(...NOZZLES[i]!).multiplyScalar(BOAT_SCALE));
          g.set(...this.place.toArray(), hard);
        }
      } else glow[4]!.set(p.x, p.y, p.z, 0.16 * Math.sqrt(hard + 0.01));
      tint[4]!.set(0.35, 0.8, 1.6).multiplyScalar(0.14 * hard);
    }
    // His lamp, which still burns when all else is dark.
    if (this.mode.view === 'film' && t > SHOT.s60) {
      const p = hisPlace(t, this.place);
      glow[4]!.set(p.x, p.y, p.z, t < SHOT.s62 ? 0.1 : 0.7);
      const near = 1 + smooth(WHEN.blast + 2.5, WHEN.blast + 3.5, t) * (t < SHOT.s62 ? 1.4 : 0);
      tint[4]!
        .set(1.5, 1.8, 2.2)
        .multiplyScalar(near * (0.55 + 0.45 * smooth(-0.2, 0.4, Math.sin(t * 5))));
    }
    u.uBlast.value = Math.max(0, blast);
    u.uGas.value = this.mode.style === 'real' ? 1 : 0.1;
    this.blastFar(blast);
    // The lamp that stands for the brightest fire: the beam's end, then the blast.
    if (blast > 0) {
      // It is where the latest of the blasts went off, and what burns behind it still lights the rest.
      const gone = CHAIN_BLASTS.filter((b) => b.from <= WHEN.blast + blast);
      const last = gone[gone.length - 1];
      const age = last ? WHEN.blast + blast - last.from : blast;
      fire.position.copy(last ? last.at : TANK).add(this.place.set(-1, 1.8, 0));
      fire.color.setRGB(1, 0.62, 0.34);
      fire.intensity =
        3800 * Math.exp(-blast * 2.2) +
        (last ? 900 * last.size * Math.exp(-age * 2.6) : 0) +
        260 * Math.exp(-blast * 0.5) +
        (second > 0 ? 2600 * Math.exp(-second * 3) : 0);
      glow[2]!.set(TANK.x, TANK.y, TANK.z, 5);
      tint[2]!.set(2.4, 0.9, 0.3).multiplyScalar(Math.exp(-blast * 1.7));
      if (last) {
        glow[1]!.set(
          last.at.x,
          last.at.y + 0.6,
          last.at.z,
          last.size * (3 + 7 * (1 - Math.exp(-age * 12))),
        );
        tint[1]!.set(8, 5.6, 3.4).multiplyScalar(Math.exp(-age * 5));
      }
    } else if (on > 0) {
      const isShield = t < WHEN.pierce;
      fire.position
        .copy(u.uEnd.value)
        .addScaledVector(this.place.set(0.5, 1, -0.1), isShield ? 0 : 1.1);
      fire.color.setRGB(isShield ? 0.45 : 1, isShield ? 0.65 : 0.42, isShield ? 1 : 0.16);
      fire.intensity =
        on *
        (isShield ? 90 + 160 * u.uLoad.value : PROPOSED.space ? TUNING.hit.lights : 75) *
        (1 + 0.2 * Math.sin(t * 61));
    } else if (
      this.mode.view === 'film' &&
      !this.own?.isCalm &&
      t > WHEN.warp &&
      t < WHEN.warp + TUNING.arrival.long
    ) {
      // The light of its arrival runs along the hull.
      const { from, to, long, bright, fade } = TUNING.arrival;
      const age = t - WHEN.warp;
      fire.position.copy(from).lerp(to, age / long);
      fire.color.setRGB(1, 0.62, 0.55);
      fire.intensity = bright * Math.exp(-age * fade);
    } else {
      const runs = smooth(WHEN.spread, WHEN.spread + 0.3, t);
      fire.position.set(0.9, 2, runs > 0 ? fireAt(t) : 2);
      fire.color.setRGB(1, 0.42, 0.14);
      fire.intensity =
        t > WHEN.pierce ? (11 + 22 * runs) * (1 + 0.4 * Math.sin(t * 13) * Math.sin(t * 7.7)) : 0;
    }
    if (this.fight && this.fight.lamp.bright > 0) {
      fire.position.copy(this.fight.lamp.at);
      fire.color.setRGB(0.4, 0.68, 1);
      fire.intensity = this.fight.lamp.bright;
    }
    this.fx.uFlash.value
      .copy(fire.color)
      .multiplyScalar(blast > 0 ? 2.5 * Math.exp(-blast * 2.5) : 0.25 * on);
    u.uFade.value = this.mode.view === 'film' ? 1 - smooth(WHEN.end - 0.9, WHEN.end - 0.1, t) : 1;
  }

  /** The light of the last blast on what is far off: the planet and the claw. */
  private blastFar(age: number): void {
    const { cool, claw } = this;
    const { lights, onPlanet } = TUNING;
    // It stays bright as long as the fire grows.
    const after = Math.max(0, age - (WHEN.second - WHEN.blast));
    const bright = age > 0 ? onPlanet.bright * Math.exp(-after * onPlanet.fade) : 0;
    this.blastNow.value.set(age, bright);
    const { from, to } = TUNING.starsBack;
    this.starsSeen.value = age > 0 ? smooth(from, to, age) : 1;
    const k = age > 0 ? smooth(0, lights.there, age) * Math.exp(-after * lights.fade) : 0;
    cool.color
      .copy(HULLS ? NEW_LIGHT.broad : TUNING.cool.color)
      .multiplyScalar(1 - Math.min(1, k * 2));
    cool.color.add(this.warm.copy(lights.color).multiplyScalar(k));
    cool.position.copy(TUNING.cool.from);
    if (k > 0.02) cool.position.copy(TANK).sub(claw.position).normalize();
  }
  private readonly warm = new Color();

  /** Draws the claw longer than it is, along the way it comes. */
  private stretch(long: number): void {
    const { claw } = this;
    claw.updateMatrix();
    if (long > 1.001) {
      const [{ x, y, z }, k] = [WARP_WAY, long - 1];
      const { x: px, y: py, z: pz } = claw.position;
      claw.matrix
        .setPosition(0, 0, 0)
        .premultiply(
          this.pull.set(
            ...([1 + k * x * x, k * x * y, k * x * z, px] as const),
            ...([k * x * y, 1 + k * y * y, k * y * z, py] as const),
            ...([k * x * z, k * y * z, 1 + k * z * z, pz] as const),
            ...([0, 0, 0, 1] as const),
          ),
        );
    }
    claw.matrixWorldNeedsUpdate = true;
  }

  /** The fire behind every ship whose engines are told how hard to burn: four nozzles at most for each of three. */
  private drive(): void {
    const { uDriveWay, uNozzles } = this.lay.uniforms as unknown as {
      uDriveWay: { value: Vector3[] };
      uNozzles: { value: Vector4[] };
    };
    let k = 0;
    for (const [i, flown] of (this.own?.boats ?? []).entries()) {
      const way = uDriveWay.value[k];
      if (!flown?.drive || !way) continue;
      const o = this.boats[i]!;
      o.getWorldDirection(way);
      const all = i === TUNING.boats - 1 ? NOZZLES : OTHERS;
      for (const [n, at] of all.slice(0, 4).entries()) {
        o.localToWorld(this.place.set(...at).multiplyScalar(BOAT_SCALE));
        uNozzles.value[k * 4 + n]!.set(...this.place.toArray(), flown.drive);
      }
      k++;
    }
  }

  /** Lists the jets and the fire that show now. */
  private burn(t: number): void {
    const { jets, balls } = this;
    const poses = this.ship.uniforms.uPieces.value;
    const eye = this.camera.position;
    const [p, w] = [this.place, new Vector3()];
    let n = 0;
    const set = (g: InstancedBufferGeometry, k: string, i: number, ...v: number[]) =>
      (g.getAttribute(k) as InstancedBufferAttribute).set(v, i * v.length);
    const puffs =
      this.own?.boats?.flatMap((b) => (b?.puffs ?? []).map((j) => ({ ...j, from: t + j.from }))) ??
      [];
    const others =
      this.own?.cold !== undefined
        ? this.chill.air
        : this.parts?.mesh.visible
          ? this.parts.jets
          : this.bursts.jets;
    if (this.mode.view === 'film')
      for (const j of puffs.length ? [...others, ...puffs] : others) {
        const age = t - j.from;
        if (age <= 0 || age >= j.life) continue;
        const k = age / j.life;
        carried(j.at, j.piece, poses, p);
        w.copy(j.way);
        const on =
          j.ride === undefined
            ? null
            : j.ride === 'his'
              ? this.boats[TUNING.boats - 1]!
              : this.debris.thrown[j.ride]!;
        if (on) {
          p.applyQuaternion(on.quaternion).add(on.position);
          w.applyQuaternion(on.quaternion);
        }
        if (j.piece >= 0) w.transformDirection(poses[j.piece]!);
        // Pressure falls as the room empties. Flames sputter as they run out of air.
        let strong = Math.min(1, age * 7) * (1 - k) ** (j.hot ? 0.7 : 1.4);
        if (j.life > TUNING.pushes.least) {
          const now = push(t, j.seed);
          strong *= j.hot ? now : 0.45 + 0.55 * now;
        }
        set(jets, 'iAt', n, p.x, p.y, p.z, age);
        set(jets, 'iWay', n, w.x, w.y, w.z, j.dense);
        set(
          jets,
          'iShape',
          n,
          j.long * (j.hot ? 0.45 + 0.55 * strong : 1),
          j.mouth,
          j.spread,
          j.seed,
        );
        set(jets, 'iLook', n++, j.hot, strong);
      }
    jets.instanceCount = n;
    for (const k of ['iAt', 'iWay', 'iShape', 'iLook']) jets.getAttribute(k).needsUpdate = true;

    const isOn =
      this.mode.view === 'film' && this.fx.tHeat.value !== null && this.own?.cold === undefined;
    const seen = isOn
      ? ballsNow(this.parts?.mesh.visible ? this.parts.balls : this.bursts.balls, t, {
          ...{ style: this.mode.style, eye, isSteady: this.own !== undefined },
          place: (b) => carried(b.at, b.piece, poses, new Vector3()),
        })
      : [];
    seen.slice(-TUNING.mostBalls).forEach(({ b, at, k, isCurl }, i) => {
      set(balls, 'iAt', i, at.x, at.y, at.z, b.size);
      set(balls, 'iLook', i, k, b.turn, b.bright, b.size);
      const { from, to, until } = TUNING.straight;
      const from0 = this.own?.apart === undefined ? WHEN.blast : BROKE;
      const isGreat = b.piece < 0 && b.from >= from0 && b.from < from0 + until;
      const straight = isGreat ? smooth(from, to, t - from0) : 0;
      set(balls, 'iTorn', i, straight * (isCurl ? TUNING.straight.curls : 1));
    });
    balls.instanceCount = Math.min(seen.length, TUNING.mostBalls);
    for (const k of ['iAt', 'iLook', 'iTorn']) balls.getAttribute(k).needsUpdate = true;
  }

  /** Draws the scene at a time, in seconds. `clock` runs on where the time stands still. */
  draw(time: number, clock = time): void {
    const { renderer, camera, mode } = this;
    const t = mode.view === 'film' ? time : 1;
    this.aim(t, clock);
    const since = this.own?.apart;
    APART.since = since ?? null;
    if (since !== undefined) this.parts ??= this.addParts();
    if (this.parts) this.parts.mesh.visible = since !== undefined;
    // In the newer film nothing blinks, and what flies is drawn out over the whole picture.
    this.fx.uBits.value.set(1, since === undefined ? 1 : 0);
    this.fx.uShutter.value = since === undefined ? TUNING.shutter : TUNING.whole;
    broken.value = this.own?.isStruck ? 1 : 0;
    this.debris.piece(this.own?.piece);
    this.debris.floats(this.own?.floats);
    this.floating.show(this.own?.people);
    this.field.update(this.own?.field);
    const cold = this.own?.cold;
    COLD.value.set(
      cold === undefined ? 0 : 1,
      TUNING.rimHeat * Math.exp(-(cold ?? 0) / TUNING.chills),
    );
    this.chill.lamps.visible = cold !== undefined;
    this.ship.update(t);
    this.bridge.update(t);
    this.fx.uT.value = t;
    this.boats.forEach((b, i) => {
      const boats = this.own?.boats;
      b.visible = mode.view === 'film' && (boats ? follow(b, boats[i]) : flyBoat(b, i, t));
      if (b.visible && PROPOSED.ships && !boats) standOn(b, i, t);
      if (mode.view === 'boat' && i === (mode.boat?.which ?? TUNING.boats - 1)) {
        b.visible = true;
        b.position.copy(TUNING.portrait);
        b.rotation.set(0, 0, 0);
        b.scale.setScalar(1);
      }
      const speck = b.getObjectByName('speck')!;
      const far = b.position.distanceTo(this.camera.position);
      speck.visible = i < TUNING.boats - 1 && far > TUNING.speck.from;
      const craft = craftOf(b);
      if (craft && b.visible) {
        craft.drive(boats?.[i]?.drive ?? 1);
        const lens = 2 * Math.tan((this.camera.fov * Math.PI) / 360);
        craft.detail((this.size.h * BOAT_SCALE * b.scale.x) / (lens * far));
        const leaves =
          i === TUNING.boats - 1 ? WHEN.last - 1 : WHEN.launch + i * TUNING.apart - PARK.runs;
        const stands = mode.view === 'film' && !boats && t < leaves;
        craft.legs(mode.view === 'boat' ? (mode.boat?.legs ?? false) : stands);
        b.getObjectByName('under')!.visible = stands;
      }
      speck.scale.setScalar(
        far * TUNING.speck.size * Math.tan((this.camera.fov * Math.PI) / 360) * 2,
      );
    });
    this.fight?.update(mode.view === 'film' ? t : 0);
    this.lightUp(t, clock);
    // No fire is left that could light the ship.
    if (cold !== undefined) this.dark();
    if (since === undefined) this.debris.update(mode.view === 'film' && !inHisWindow(t) ? t : 0);
    else this.debris.update(WHEN.blast + since, TUNING.scraps);
    this.wreck.update(mode.view === 'film' ? t : 0);
    scorched.value = t >= SHOT.s60 && t < SHOT.s62 ? TUNING.scorched : 0;
    // What burns on something that flies needs its place.
    this.burn(t);
    this.people.update(mode.view === 'film' && !this.own?.isEmpty ? t : 0);
    const isBare = this.own?.isBare ?? false;
    this.ship.group.visible = mode.view !== 'claw' && !isBare;
    this.claw.visible =
      mode.view !== 'home' &&
      (mode.view === 'claw' || t > WHEN.warp + (this.own?.isCalm ? TUNING.calm : 0));

    renderer.setRenderTarget(this.world);
    renderer.clear();
    renderer.render(this.back, camera);
    if (this.claw.visible) renderer.render(this.far, camera);
    if (this.ship.group.visible) renderer.render(this.near, camera);

    const u = this.lay.uniforms;
    u.uUnproject.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    camera.getWorldDirection(u.uAhead.value);
    const inFront = u.uAhead.value.dot(SUN) > 0 ? 1 : 0;
    const p = this.place.copy(camera.position).addScaledVector(SUN, 5000).project(camera);
    u.uSunAt.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, inFront, 0);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    this.corner.uniforms.uTan.value.set(tan * camera.aspect, tan);
    this.corner.render(renderer, this.corners);
    renderer.setRenderTarget(this.softly);
    renderer.clear();
    if (this.jets.instanceCount + this.balls.instanceCount > 0) renderer.render(this.soft, camera);
    if (u.uBlast.value > 0) this.haze.render(renderer, this.rags);
    this.lay.render(renderer, this.light);
    if (mode.view === 'film' && t > WHEN.warn && cold === undefined) {
      renderer.setRenderTarget(this.light);
      renderer.render(this.bright, camera);
    }
    let light = this.light;
    if (this.own?.focus) {
      this.lens ??= new Lens(this.light.texture, this.world.depthTexture!, TUNING.near, TUNING.far);
      light = this.lens.render(renderer, this.light, this.own.focus, camera);
    }
    this.finish.uniforms.tWorld.value = light.texture;
    this.finish.uniforms.uExposure.value = this.own?.exposure ?? 1;
    this.starsBright.value = this.own?.stars ?? 1;
    this.bloom.render(renderer, light);
    this.finish.uniforms.uFrame.value = this.frame++;
    this.finish.uniforms.uWindow.value = mode.window ?? 0;
    this.finish.uniforms.uGlass.value = mode.glass ?? 0;
    this.finish.render(renderer, null);
    if (this.own?.isDepth) {
      this.depths ??= new FullscreenPass(depthGlsl, {
        tDepth: { value: this.world.depthTexture },
        uRange: { value: new Vector2(TUNING.near, TUNING.far) },
      });
      this.depths.render(renderer, null);
    }
  }
}
