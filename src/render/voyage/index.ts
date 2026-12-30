import {
  Color,
  HalfFloatType,
  type Object3D,
  PerspectiveCamera,
  Scene,
  type Texture,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { FrameInfo, LegSpec, QualitySettings } from '@/contracts';
import { ground, momentum, voyage } from '@/sim';
import { PALETTES } from '../core/palettes';
import { TIERS } from '../core/quality';
import { createRenderer } from '../core/renderer';
import type { LightInfo } from '../core/types';
import {
  type CruiseSceneView,
  registerCruiseView,
  type SceneSource,
  type ViewHost,
} from '../core/views';
import { boostOf } from '../crossing/boost';
import { MainDrive } from '../crossing/drive';
import { Glare } from '../crossing/glare';
import { levelContext } from '../crossing/level-context';
import { LightAhead } from '../crossing/light';
import { Shield } from '../crossing/shield';
import { LevelSky, skyLight } from '../crossing/sky';
// Brings in the sky and its stars.
import '../cruise';
import { type CameraValues, FlightCamera } from '../momentum/camera';
import type { Floor } from '../momentum/landmark-world';
import { pointOn } from '../momentum/points';
import { attitudeOf, createFlightPose, type FlightPose } from '../momentum/pose';
import { TumblingShip } from '../momentum/ship';
import { legFor, StandIn } from '../momentum/stand-in';
import { installRelativityLUTs, setRelativity } from '../relativity/uniforms';
import { type AirUniforms, registerAir } from './air';
import { Planet, type Sight, Star } from './bodies';
import { CloudKit } from './clouds';
import { depthNumbers } from './depth';
import { GROUND_LOOKS } from './looks';
import { METRES } from './scale';
import type { TileSource, Wish } from './source';

export { type Built, OwnTiles, type Planetary, sunOf, type TileSource, type Wish } from './source';

const TUNING = {
  near: 0.5,
  far: 60_000,
  hull: 4,
  /** The light from ahead takes over from the single stars between these levels. */
  knot: [3, 5.5] as const,
  bar: { least: 0.0012, most: 0.05 },
  bloom: { rest: 1, fast: 0.6, level: 3 },
  /** Pieces of ground that go to the graphics card in one frame, and that are asked for at once. */
  uploads: 3,
  wishes: 48,
  /** The camera stays this far off the ground, in units of the scene. */
  clear: 2.2,
  /** Light of the star and of the sunlit ground on the hull, beside the ship's own lamp of 1. */
  onHull: { star: 2.6, ground: 0.9, ahead: 5 },
  /** By day the eye closes, and the stars are gone. How much the lit ground in view counts, and the lit air round the ship. */
  day: { ground: 7, air: 60, rate: 1.6 },
  /** The fire of a hand on the engine, beside the main drive's 1. */
  hand: 0.34,
  /** Size in pixels of the picture that makes everything ready. */
  warm: 16,
};

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Another ship in place of the saucer. Its fire is its own. */
export interface VoyageHull {
  readonly object: Object3D;
  update(s: {
    pose: FlightPose;
    camera: PerspectiveCamera;
    time: number;
    dt: number;
    /** Metres over the ground, and unit vectors straight up and to the star. */
    height: number;
    up: Vector3;
    toStar: Vector3;
    /** The star's light where the ship is, after air, hills and planet, in the picture's own units. */
    star: Color;
    air: AirUniforms | null;
    /** Of the engine, 0 to 1, and how much the eye has closed. */
    power: number;
    eye: number;
    /** How wide the planet is, as the sine of half its angle. */
    wide: number;
  }): void;
  dispose(): void;
}
export type HullMaker = (ctx: ViewHost['ctx']) => VoyageHull;

export interface VoyageView extends SceneSource {
  /** `heightAt` is the ground's height under a direction from a body's middle, for the camera. */
  load(parts: {
    tiles: TileSource;
    maps: Readonly<Record<string, Texture>>;
    /** The measured heights of the bodies that have some. */
    heights?: Readonly<Record<string, readonly ground.HeightMap[]>>;
    grounds: voyage.Grounds;
  }): void;
  update(state: voyage.Voyage, frame: FrameInfo, target: string | null): void;
  /** The next `update` shows another place: camera and ship begin anew. */
  jump(): void;
  /** Draws everything once where nobody sees it, so that no shader has to be made ready in the middle of the flight. */
  warm(): void;
  look(x: number, y: number): void;
  /** With an eye there is no ship: the picture is what an eye at the ship's place sees along its nose, `fov` degrees high. */
  setEye(eye: { fov: number; exposure: number; contrast: number } | null): void;
  /** Clouds in the picture or not. */
  setClouds(isOn: boolean): void;
  setCameraValues(values: Partial<CameraValues>): void;
  punch(degrees: number): void;
  jolt(amount: number): void;
  /** Which way the player sees as right and up. */
  axes(): ReturnType<FlightCamera['axes']>;
  /** Where a body is on the screen, -1 to 1 to the right and up, and whether it is in front. */
  spotOf(body: string, out: Vector3): boolean;
  readonly status: { drawn: number; missing: number; waiting: number };
  dispose(): void;
}

/** The sky without its painted clouds: from a planet's ground it is stars and the Milky Way. */
function clearSky(leg: momentum.FlightLeg): LegSpec {
  const spec = legFor(leg);
  return { ...spec, backdrop: { ...spec.backdrop, nebulae: [] } };
}

/** The whole way from the ground of a planet to the ground of another star's planet, drawn in one space. */
export function createVoyageView(host: ViewHost, makeHull?: HullMaker): VoyageView {
  const { post } = host;
  const { ctx, boost } = levelContext(host.ctx);
  if (!ctx.shared.uBlackbodyLUT.value || !ctx.shared.uSpectrumLUT.value)
    installRelativityLUTs(ctx.shared);
  registerAir(ctx);
  const scene = new Scene();
  const camera = new PerspectiveCamera(70, host.aspect, TUNING.near, TUNING.far);
  const chase = new FlightCamera(camera);
  chase.mode = 'free';
  const depth = { value: depthNumbers(TUNING.near, TUNING.far, new Vector4()) };
  const pose = createFlightPose();
  pose.position.set(0, 0, 0);
  const lights = new LightAhead();
  const drive = new MainDrive(ctx);
  const shield = new Shield();
  const ahead = new Glare(ctx, 'light-ahead');
  const kit = new CloudKit(ctx);
  const ship = new TumblingShip(host.ctx, TUNING.hull);
  ship.hasJet = false;
  const hull = makeHull?.(host.ctx) ?? null;
  if (hull) scene.add(hull.object);
  scene.add(ship.object, drive.object, shield.object, ahead.object);

  const { rocks: _, ...rest } = momentum.makeLeg(1);
  const leg: momentum.FlightLeg = { ...rest, rocks: [] };
  const flight = momentum.createFlight(leg, 0);
  const spec = clearSky(leg);
  const standIn = new StandIn(spec);
  const sky = new LevelSky(spec, ctx, camera);
  const next = voyage.SYSTEMS[1];
  if (next) {
    const toNext = new Vector3(...next.at);
    sky.moveOn(toNext.length() / voyage.LIGHT_YEAR, toNext.normalize());
  }
  scene.add(sky.object);

  const course = new Vector3(0, 0, -1);
  const velocity = new Vector3();
  const [engine, fire, side, up, spot] = Array.from({ length: 5 }, () => new Vector3()) as [
    ...[Vector3, Vector3, Vector3, Vector3, Vector3],
  ];
  const floor: Floor = { middle: new Vector3(), radius: 1, width: 0 };
  const starLight: LightInfo = {
    ...{ position: new Vector3(), color: new Color(), intensity: 0, radius: 1 },
  };
  const groundLight: LightInfo = {
    ...{ position: new Vector3(), color: new Color(), intensity: 0, radius: 1 },
  };
  const through = new Color();
  const hullLight = new Color();
  let stars: Star[] = [];
  let planets: Planet[] = [];
  let tiles: TileSource | null = null;
  let grounds: voyage.Grounds = () => undefined;
  let eye = 1;
  let isNew = true;
  let isTurned = false;
  let bare: Parameters<VoyageView['setEye']>[0] = null;
  const aim = new Vector3();
  let level = 0;
  const status = { drawn: 0, missing: 0, waiting: 0 };

  const roof = new Vector3();
  /** Keeps the camera out of the hills behind the ship. */
  function liftCamera(near: Planet, at: Readonly<voyage.Vec>): void {
    const { body } = near;
    const ground = grounds(body.id);
    if (!ground || near.away - body.radius > 60_000) return;
    for (const [k, axis] of (['x', 'y', 'z'] as const).entries())
      roof[axis] = at[k]! - body.at[k]! + camera.position[axis] * METRES;
    const far = roof.length();
    roof.divideScalar(far);
    const over = far - body.radius - ground.height(roof.x, roof.y, roof.z, 2);
    const lack = TUNING.clear - over / METRES;
    if (lack <= 0) return;
    camera.position.addScaledVector(roof, lack);
    camera.updateMatrixWorld();
  }

  /** The share of a star that no hill and no planet hides from the ship. */
  function freeOf(near: Planet, state: voyage.Voyage): number {
    const { body, toStar } = near;
    const ground = grounds(body.id);
    spot.set(state.at[0] - body.at[0], state.at[1] - body.at[1], state.at[2] - body.at[2]);
    const r = spot.length();
    const rise = spot.dot(toStar) / r;
    const h = r - body.radius;
    // How far below level the edge of the smooth ball lies.
    const dip = Math.sqrt(Math.max(0, 1 - (body.radius / r) ** 2));
    let free = smooth(-0.006, 0.006, rise + dip);
    if (!ground || h > 40_000 || free === 0) return free;
    for (let d = 60; d < 200_000; d *= 1.5) {
      roof.copy(spot).addScaledVector(toStar, d);
      const far = roof.length();
      roof.divideScalar(far);
      const over = far - body.radius - ground.height(roof.x, roof.y, roof.z, d * 0.02 + 1);
      free = Math.min(free, smooth(-0.004, 0.005, over / d));
      if (free === 0) break;
    }
    return free;
  }

  const wishes: { wish: Wish; score: number }[] = [];
  function askForGround(): void {
    if (!tiles) return;
    wishes.length = 0;
    for (const { terrain, trees } of planets) {
      if (terrain) wishes.push(...terrain.wanted());
      if (trees) wishes.push(...trees.wanted());
    }
    wishes.sort((a, b) => a.score - b.score);
    status.waiting = wishes.length;
    tiles.want(wishes.slice(0, TUNING.wishes).map((w) => w.wish));
  }
  function takeGround(): void {
    for (let i = 0; i < (tiles?.perFrame ?? TUNING.uploads); i++) {
      const got = tiles?.take();
      if (!got) return;
      const planet = planets.find((p) => p.body.id === got.body);
      if (got.tile) planet?.terrain?.add(got.key, got.tile);
      if (got.grove) planet?.trees?.add(got.key, got.grove);
    }
  }

  const sight: Sight = {
    ...{ at: [0, 0, 0], v: [0, 0, 0], ground: 0, camera, frame: { alpha: 1, dt: 0, time: 0 } },
    ...{ course, boost: 1, pixel: 0.001 },
  };

  const view: VoyageView = {
    scene,
    camera,
    status,

    load(parts) {
      for (const body of [...stars, ...planets]) body.dispose();
      ({ tiles, grounds } = parts);
      stars = [];
      planets = [];
      for (const system of voyage.SYSTEMS) {
        const star = system.bodies.find((b) => b.kind === 'star')!;
        stars.push(new Star(ctx, star));
        for (const body of system.bodies) {
          if (body === star) continue;
          const url = GROUND_LOOKS[body.id]?.map?.url;
          const forest = ground.groundFor(body)?.paint.forest;
          const map = (url && parts.maps[url]) || null;
          const heights = parts.heights?.[body.id];
          planets.push(new Planet(ctx, body, star, map, depth, heights, forest, kit));
        }
      }
      for (const body of [...stars, ...planets]) scene.add(...(body.parts as Object3D[]));
    },

    update(state, frame, target) {
      const { dt, time } = frame;
      takeGround();
      const speed = voyage.lengthOf(state.v);
      const gear = voyage.gearAt(state.gearHeight);
      if (speed > 0.5) course.set(...state.v).normalize();
      // The picture knows the ship's speeds as the hands feel them, and those are the same everywhere.
      velocity.set(...state.v).divideScalar(gear);
      if (state.order) velocity.clampLength(0, 600);
      pose.velocity.copy(velocity);
      if (speed > 0.5) pose.course.copy(course);
      pose.nose.set(...state.nose);
      pose.up.set(...state.up);
      attitudeOf(pose.nose, pose.up, pose.attitude);
      pose.w = 0;

      const { near } = state;
      const beside = planets.find((p) => p.body === near) ?? null;
      const wide = near.radius / Math.max(near.radius, voyage.lengthOf(fromMiddle(state)));
      floor.middle.set(...(fromMiddle(state).map((x) => -x / METRES) as voyage.Vec));
      floor.radius = (near.radius + state.ground) / METRES;
      floor.width = near.kind === 'star' ? 0 : 2 * Math.asin(Math.min(1, wide));
      chase.floor = floor;
      chase.freeLooks = state.order ? 'travel' : 'nose';
      if (isTurned !== state.isTailFirst) isTurned = state.isTailFirst;
      if (isNew) chase.reset();
      // A new flight begins with the ground down, and not turned the way that the galaxy lies.
      chase.roof.free = isNew ? 'always' : 'galaxy';
      chase.update(pose, spot.copy(course).multiplyScalar(1e4), dt, time, ctx.quality.shake);
      if (bare !== null) {
        camera.position.set(0, 0, 0);
        camera.up.copy(pose.up);
        camera.lookAt(aim.copy(pose.nose));
        if (camera.fov !== bare.fov) {
          camera.fov = bare.fov;
          camera.updateProjectionMatrix();
        }
        camera.updateMatrixWorld();
      } else if (beside) liftCamera(beside, state.at);

      level = voyage.levelOf(speed);
      boost.value = boostOf(level);
      const beta = voyage.shareOfLight(speed);
      setRelativity(ctx.shared, side.copy(course).multiplyScalar(beta), camera.position, true);
      post.aberration = beta * (1 - smooth(3, 7, level));
      const { bloom } = TUNING;
      post.bloom = bloom.rest + (bloom.fast - bloom.rest) * smooth(0, bloom.level, level);

      const lines = ctx.shared.uResolution.value.y || 1080;
      sight.at = state.at;
      sight.v = state.v;
      sight.ground = state.ground;
      sight.frame = frame;
      sight.boost = boost.value;
      sight.pixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / lines;
      const { bodies } = voyage.SYSTEMS[state.system]!;
      const own = planets.filter((p) => bodies.includes(p.body)).sort((a, b) => b.away - a.away);
      for (const planet of planets) {
        const isHere = own.includes(planet);
        for (const part of planet.parts) part.visible = isHere;
        if (isHere) planet.update(sight, own.indexOf(planet), target === planet.body.id);
        else if (target === planet.body.id) planet.prepare(sight, voyage.wayTo(state, target));
        else planet.rest();
      }
      through.set(1, 1, 1);
      const free = beside ? freeOf(beside, state) : 1;
      beside?.through(through);
      for (const [i, star] of stars.entries()) {
        const isHere = i === state.system;
        for (const part of star.parts) part.visible = isHere;
        if (isHere) star.update(sight, through, free);
      }
      askForGround();
      status.drawn = own.reduce((n, p) => n + (p.terrain?.drawn ?? 0), 0);
      status.missing = own.reduce(
        (n, p) => n + (p.terrain?.missing ?? 0) + (p.trees?.missing ?? 0),
        0,
      );

      // How bright the picture is with day in it.
      up.set(...fromMiddle(state)).normalize();
      const noon = beside ? up.dot(beside.toStar) : 0;
      let day = 0;
      if (beside) {
        const share = wide * wide;
        const lit = beside.terrain || near.kind === 'gas' ? smooth(-0.35, 0.5, noon) : 0;
        const thick = voyage.airAt(near, state.height + state.ground);
        day = TUNING.day.ground * share * lit + TUNING.day.air * thick * smooth(-0.16, 0.1, noon);
      }
      const wanted = 1 / (1 + day * day);
      eye += (wanted - eye) * (isNew ? 1 : 1 - Math.exp(-TUNING.day.rate * dt));
      ctx.shared.uRelEye.value = Math.max(0.002, eye);

      const isThere = state.system === 1;
      const follow = standIn.follow(leg, pose, flight);
      sky.update(follow, frame, level, isThere);
      const { paletteFrom } = sky.spec.backdrop;
      post.lift.copy(PALETTES[paletteFrom][0]!).multiplyScalar(skyLight(level) * eye);

      if (bare) {
        // As a camera sees it: one exposure from orbit to the ground, and black where nothing is.
        post.autoExposure = 0;
        post.exposure = bare.exposure;
        post.contrast = bare.contrast;
        post.lift.setRGB(0, 0, 0);
        post.vignette = 0;
      }

      const { knot, bar, onHull } = TUNING;
      const patch = Math.min(bar.most, 1 / boost.value);
      const glare = ahead.update(
        course,
        lights.at(level),
        smooth(knot[0], knot[1], level),
        patch > bar.least ? patch : 0,
      );
      const star = stars[state.system]!;
      const isAhead = glare > star.shine;
      starLight.position.copy(isAhead ? course : star.seen).multiplyScalar(1000);
      if (isAhead) starLight.color.fromArray(lights.at(level).color);
      else starLight.color.copy(beside?.air.uAirLight.value ?? through).multiply(through);
      const most = Math.max(starLight.color.r, starLight.color.g, starLight.color.b, 1e-6);
      starLight.color.multiplyScalar(1 / most);
      const strength = Math.min(1, most);
      starLight.intensity = isAhead
        ? onHull.ahead * glare * glare
        : onHull.star * strength * free * Math.min(1, star.shine * 1.6);
      groundLight.position.copy(up).multiplyScalar(-200);
      groundLight.color.set(1, 0.72, 0.5);
      groundLight.intensity = onHull.ground * wide * wide * Math.max(0, noon) * (beside ? 1 : 0);

      if (beside)
        beside.shadow(bare === null ? state.height : Number.POSITIVE_INFINITY, up, pose.nose);
      const byHand = state.ship.thrusting ? TUNING.hand : 0;
      const isBack = !state.order && state.ship.reverse > 0;
      const power = state.order ? state.drive : isBack ? TUNING.hand * 0.6 : byHand;
      pointOn(pose, isBack ? 'nose' : 'engine', engine);
      fire.copy(pose.nose).multiplyScalar(isBack ? 1 : -1);
      drive.update(engine, fire, course, power, time);
      shield.update(pose.position, course, level);
      flight.thrusting = power > 0.2;
      if (hull) {
        hull.update({
          ...{ pose, camera, time, dt, height: state.height, up, power, eye, wide },
          toStar: beside?.toStar ?? star.seen,
          star: hullLight.copy(through).multiplyScalar(free),
          air: beside?.air ?? null,
        });
        ship.object.visible = drive.object.visible = false;
      } else if (bare !== null)
        ship.object.visible = drive.object.visible = shield.object.visible = false;
      else ship.update(flight, pose, camera, time, dt, [starLight, groundLight]);
      isNew = false;
    },

    jump() {
      isNew = true;
      ship.settle();
    },
    warm() {
      for (const planet of planets) planet.readyClouds();
      const { renderer, quality } = host.ctx;
      const samples = TIERS[quality.tier].msaaSamples;
      const target = new WebGLRenderTarget(TUNING.warm, TUNING.warm, {
        type: HalfFloatType,
        samples,
      });
      const before = renderer.getRenderTarget();
      const hidden: Object3D[] = [];
      scene.traverse((o) => {
        if (o.visible) return;
        o.visible = true;
        hidden.push(o);
      });
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      for (const o of hidden) o.visible = false;
      renderer.setRenderTarget(before);
      target.dispose();
    },
    look: (x, y) => chase.setLook(x, y),
    setEye(eye) {
      bare = eye;
    },
    setClouds(isOn) {
      for (const planet of planets) planet.hasClouds = isOn;
    },
    setCameraValues(values) {
      Object.assign(chase.values, values);
    },
    punch: (degrees) => chase.punch(degrees),
    jolt: (amount) => chase.jolt(amount),
    axes: () => chase.axes(),
    spotOf(id, out) {
      const [x, y, z] = voyage.wayTo({ at: [...sight.at] as voyage.Vec, system: systemNow() }, id);
      const l = Math.hypot(x, y, z);
      out.set(x / l, y / l, z / l);
      out.multiplyScalar(1000).add(camera.position);
      out.applyMatrix4(camera.matrixWorldInverse);
      const isFront = out.z < 0;
      out.applyMatrix4(camera.projectionMatrix);
      return isFront;
    },
    prepare(frame) {
      sky.prepare(frame, level);
      for (const planet of planets) {
        planet.prepareClouds();
        planet.prepareShade();
      }
    },
    resize(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    contextRestored() {
      sky.contextRestored();
      kit.lost();
      for (const planet of planets) planet.readyClouds(true);
    },
    dispose() {
      for (const body of [...stars, ...planets]) body.dispose();
      for (const part of [sky, ship, drive, shield, ahead, kit]) part.dispose();
      hull?.dispose();
    },
  };

  let lastSystem = 0;
  const systemNow = () => lastSystem;
  const out: voyage.Vec = [0, 0, 0];
  function fromMiddle(state: voyage.Voyage): voyage.Vec {
    lastSystem = state.system;
    for (let k = 0; k < 3; k++) out[k] = state.at[k]! - state.near.at[k]!;
    return out;
  }
  return view;
}

/** The game's renderer with this flight in place of the race. Call `game.render(frame)`. */
export async function openVoyage(
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  renderer?: WebGLRenderer,
  hull?: HullMaker,
  /** Off for a speed test: the picture keeps its size however slow it is. */
  isDynamic = !renderer,
) {
  registerCruiseView((host) => createVoyageView(host, hull) as unknown as CruiseSceneView);
  const game = createRenderer({ renderer, dynamicResolution: isDynamic });
  await game.init(canvas, quality);
  game.setMode('cruise');
  return { game, view: game.cruise as unknown as VoyageView };
}
