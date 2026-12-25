import {
  Color,
  CubeCamera,
  type Group,
  HalfFloatType,
  type Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { BodySpec, FrameInfo, LegSpec, QualitySettings, StarVisual } from '@/contracts';
import { momentum } from '@/sim';
import { createStarView } from '../bodies/star';
import { createMirrored } from '../celestial/lightspeed/mirror';
import { PALETTES } from '../core/palettes';
import { TIERS } from '../core/quality';
import { createRenderer } from '../core/renderer';
import { STAR_LAYER, seeingAll, toFront } from '../core/sharp';
import type { LightInfo } from '../core/types';
import {
  type CruiseSceneView,
  registerCruiseView,
  type SceneSource,
  type ViewHost,
} from '../core/views';
// Brings in the sky and nebula layers.
import '../cruise';
import { createPose, interpolatePose } from '../cruise/pose';
import { StreamBanks } from '../momentum/banks';
import { type CameraValues, FlightCamera } from '../momentum/camera';
import { DressedHull } from '../momentum/dressed';
import { pointOn } from '../momentum/points';
import { attitudeOf, createFlightPose } from '../momentum/pose';
import { TumblingShip } from '../momentum/ship';
import { legFor, StandIn } from '../momentum/stand-in';
import { installRelativityLUTs, setRelativity } from '../relativity/uniforms';
import { Afterglow } from './afterglow';
import { boostOf, dopplerOf, seenDirection } from './boost';
import { Bubble, bubbleLevel } from './bubble';
import { magnification, seenLevel } from './canopy';
import { type Departure, Join, TURN } from './depart';
import { MainDrive } from './drive';
import { Glare } from './glare';
import { GateHold } from './hold';
import { LeftBehind } from './left-behind';
import { levelContext } from './level-context';
import { LightAhead, pointStar } from './light';
import { type CrossingMoment, driveAt, flipAt } from './moment';
import { Shield } from './shield';
import { LevelSky, skyLight } from './sky';
import { Stream } from './stream';

export type { Departure } from './depart';
export type { CrossingMoment } from './moment';

/** A white dwarf. */
export const STAR_LOOK: StarVisual = {
  ...{ type: 'star', tempK: 25_000, lumClass: 'whiteDwarf', activity: 0.2 },
  ...{ coronaScale: 1.5, seed: 5 },
};

const TUNING = {
  /** The ship is never damaged here. Full marks out of this many. */
  hull: 4,
  near: 0.5,
  far: 60_000,
  /** Speed in a system, and so at both ends of a crossing, cu/s. */
  speed: 160,
  /** cu in a light-year, at 25 km to the cu. */
  cuPerLy: 9.4607e12 / 25,
  /** Without another place given: beyond this many light-years no constellation is left. */
  newSkyLy: 100,
  /** Without a star given: a white dwarf like the Lighthouse, so far from the place where the ship arrives, cu. */
  star: { radius: 240, tempK: 25_000, at: 2600 },
  /** Farthest that the star's body is drawn, cu. Beyond it is drawn here, smaller. */
  farStar: 30_000,
  /** The star's glare gives way to its body while its radius grows between these tangents. */
  body: [0.004, 0.03] as const,
  /** Light from ahead on the hull, beside the ship's own lamp of 1. */
  onHull: 5,
  /** The same from the bubble. */
  bubbleOnHull: 2,
  /** Share of a lens's rays round the next star. */
  rays: 0.15,
  /** How much of its light a ship of the look studies shows while it burns. All of it would hide the ring. */
  cruise: 0.35,
  /** The saucer's fire flares up as it is lit, and settles to this share of itself in so long, s, for the same reason. */
  settled: { share: 0.24, in: 0.35 },
  /** The knot takes over from the single stars between these levels. */
  knot: [3, 5.5] as const,
  /** The dust's bar is as long as the patch that holds the front half of the sky. Below this tangent it is a point. */
  bar: { least: 0.0012, most: 0.05 },
  /** Between these levels the point opens into what is inside it, and this much of its glare goes. */
  open: { from: 6, to: 10.5, less: 0.45 },
  /** Between these levels the point of the `dot` view loses the rays that a lens would add. */
  dot: [2, 4.5] as const,
  kick: { ignite: 9, brake: 5, jolt: 0.35 },
  /** The flight's own light along the galaxy's band. It stands still in the view, so it is gone by this level. */
  band: 1.2,
  bloom: { rest: 1, fast: 0.6, level: 3 },
  /** Size in pixels of the pictures that make everything ready. */
  warm: 16,
};

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The star of the system that the ship comes to. */
export interface ArrivalStar {
  /** From the ship to the star at the moment of arrival, world axes, cu. */
  offset: Vector3;
  radius: number;
  look: StarVisual;
}

/**
 * What the crew sees at speed. `bubble`: a clear bubble with a rainbow round it, in red cloud and then in the black.
 * `point`: the same, and the ring goes on closing until it is one point of light. `sky`: the canopy magnifies the point ahead, so that the rings sweep past and the
 * afterglow opens. `dot`: the bare eye, for which it is a black sky, quite still, with one point of light.
 */
export type CrossingLook = 'bubble' | 'point' | 'sky' | 'dot';

export interface CrossingScene {
  /** Light-years. */
  distance: number;
  /** The course that the ship leaves, whose sky it takes along. Without it, one of the model's own. */
  from?: momentum.FlightLeg;
  /** The sky it comes to. Without it: the same constellations a little moved, or other ones after a long way. */
  to?: LegSpec;
  star?: ArrivalStar;
  /** World axes: the ship at the gate, where it arrives in the next system, and the way it flies. */
  start?: Vector3;
  end?: Vector3;
  course?: Vector3;
  /** Its roof at the gate. */
  up?: Vector3;
  /** The same way and roof in the axes of the next system, which was drawn with axes of its own. Without them, as here. */
  arrival?: { course: Vector3; up: Vector3 };
}

export interface CrossingView extends SceneSource {
  load(scene: CrossingScene): Promise<void>;
  update(moment: CrossingMoment, frame: FrameInfo): void;
  /** The next `update` shows another moment: the camera and the ship begin anew. */
  jump(): void;
  /**
   * Where the ship arrives: on a disc `before` cu before the next star, at shares of its `radius` to the right of the line
   * to the star's middle and above it. It may change on every frame of the brake.
   */
  arriveAt(
    mark: Readonly<{ right: number; up: number }>,
    disc: Readonly<{ before: number; radius: number; middle: readonly number[] }>,
  ): void;
  /** Whether the next star's body is drawn, or only its light because something else draws it. */
  hasStar: boolean;
  /** The last picture that `update` made, in the axes of the next system, for a flight there that goes on from it. */
  arrival(): Departure;
  /**
   * The next `update` goes on from the last picture of a flight: at `seconds` 0 ship and camera are where they were
   * there, and in the first second and a half they come onto the crossing's own line. Call it in place of `jump`.
   */
  depart(from: Departure): void;
  /**
   * One frame while something else is drawn: paints a strip of each sky, so that they are finished at the start.
   * `load` has already compiled and uploaded all the rest.
   */
  idle(frame: FrameInfo): void;
  /** The right stick, each -1 to 1, right and pulled back positive. */
  look(x: number, y: number): void;
  setCameraValues(values: Partial<CameraValues>): void;
  /** At any moment, also in the middle of a crossing. It stays until it is set again. `bubble` at first. */
  setLook(look: CrossingLook): void;
  /** A hull of the look studies in place of the saucer, or null for the saucer. Before `load`, which compiles it. */
  setHull(build: (() => Group) | null): void;
  /** How many times larger than life the canopy shows the view ahead now. 1 is not at all. */
  readonly magnification: number;
  dispose(): void;
}

/** Another sky of the same kind, for a ship that has come so far that no star is where it was. */
function elsewhere(spec: LegSpec): LegSpec {
  const { backdrop } = spec;
  const seed = backdrop.seed + 7919;
  return {
    ...spec,
    seed: spec.seed + 7919,
    backdrop: {
      ...backdrop,
      seed,
      paletteFrom: backdrop.paletteTo,
      regionFrom: backdrop.regionTo,
      radiusLyFrom: backdrop.radiusLyTo,
      nebulae: backdrop.nebulae.map((n, i) => ({
        ...n,
        x: -n.x * 0.8,
        y: -n.y * 0.7 + 200 * i,
        seed: n.seed + 53,
      })),
    },
  };
}

/**
 * A crossing between two stars in one shot. The scene follows the ship's clock and its level and nothing else, so any
 * moment of it can be drawn by itself.
 */
export function createCrossingView(host: ViewHost): CrossingView {
  const { post } = host;
  const { ctx, boost, seen: seenBoost } = levelContext(host.ctx);
  if (!ctx.shared.uBlackbodyLUT.value || !ctx.shared.uSpectrumLUT.value)
    installRelativityLUTs(ctx.shared);
  const scene = new Scene();
  const camera = new PerspectiveCamera(70, host.aspect, TUNING.near, TUNING.far);
  const chase = new FlightCamera(camera);
  chase.mode = 'free';
  chase.freeLooks = 'travel';
  const pose = createFlightPose();
  const base = momentum.makeLeg(1);
  const lights = new LightAhead();
  const drive = new MainDrive(ctx);
  const shield = new Shield();
  const hold = new GateHold();
  const ahead = new Glare(ctx, 'light-ahead');
  const afterglow = new Afterglow(ctx);
  const stream = new Stream();
  const starGlare = new Glare(ctx, 'next-star-glare');
  const bubble = new Bubble(host.ctx);
  const banks = new StreamBanks(host.ctx, 0);
  const ship = new TumblingShip(host.ctx, TUNING.hull);
  ship.hasJet = false;
  /** A hull of the look studies in place of the saucer. Its engines are the drive then. */
  let dressed: DressedHull | null = null;
  const mirrored = createMirrored();
  /** What of the scene that hull mirrors. */
  const around = new Set<Object3D>();
  // What is round the ship can be in front of it too.
  for (const { object } of [drive, shield, hold, afterglow, stream]) toFront(object);
  scene.add(
    banks.object,
    ship.object,
    drive.object,
    shield.object,
    hold.object,
    ahead.object,
    afterglow.object,
    stream.object,
    starGlare.object,
    bubble.object,
    mirrored.dome,
  );

  const course = new Vector3(0, 0, -1);
  const roof = new Vector3(0, 1, 0);
  /** The two from the gate on, and as they are from the middle on. */
  const gate = { course: course.clone(), roof: roof.clone() };
  const there = { course: course.clone(), roof: roof.clone() };
  let wasThere = false;
  const start = new Vector3();
  const end = new Vector3();
  const offset = new Vector3();
  const [rest, seen, engine, fire, side] = Array.from({ length: 5 }, () => new Vector3()) as [
    ...[Vector3, Vector3, Vector3, Vector3, Vector3],
  ];
  const onHull: LightInfo = {
    ...{ position: new Vector3(), color: new Color(), intensity: 0, radius: 1 },
  };
  let parts: ReturnType<typeof build> | null = null;
  let level = 0;
  let look: CrossingLook = 'bubble';
  let isDot = false;
  /** One of the two looks with the bubble. */
  let isBubble = true;
  let last: number | null = null;
  let join: Join | null = null;
  const left = new LeftBehind(scene);
  const old = createPose();

  function build(asked: CrossingScene) {
    const leg = asked.from ?? base;
    const spec = legFor(leg);
    const from = new LevelSky(spec, ctx, camera);
    const isFar = asked.distance >= TUNING.newSkyLy;
    const to = asked.to || isFar ? new LevelSky(asked.to ?? elsewhere(spec), ctx, camera) : null;
    if (!to) from.moveOn(asked.distance, course);
    const { star } = TUNING;
    const next: ArrivalStar = asked.star ?? {
      offset: (asked.arrival?.course ?? course).clone().multiplyScalar(star.at),
      radius: star.radius,
      look: STAR_LOOK,
    };
    // At the speed where its body shows, its colour hardly shifts. Its place is worked out here and not in its shader.
    const shared = { ...host.ctx.shared, uRelBeta: { value: 0 }, uRelGamma: { value: 1 } };
    const body = createStarView({ id: -1, radius: next.radius } as BodySpec, next.look, {
      ...host.ctx,
      shared,
    });
    scene.add(from.object, body.object);
    if (to) scene.add(to.object);
    const { rocks: _, ...rocks } = leg;
    const bare: momentum.FlightLeg = { ...rocks, rocks: [] };
    return {
      distance: asked.distance,
      leg: bare,
      from,
      to,
      next,
      body,
      state: momentum.createFlight(bare, 0),
    };
  }
  let standIn: StandIn | null = null;

  function unload(): void {
    left.giveBack();
    parts?.from.dispose();
    parts?.to?.dispose();
    parts?.body.dispose();
    parts = null;
    ctx.shared.uRelEye.value = 1;
  }

  /** The hull sees the plain dome in place of the bubble, which is drawn for one camera only. */
  function reflect(): void {
    if (!dressed || !parts) return;
    around.clear();
    for (const one of [parts.from, parts.to, parts.body]) if (one) around.add(one.object);
    around.add(mirrored.dome);
    mirrored.dome.position.copy(pose.position);
    mirrored.update(level, course);
    mirrored.dome.visible = isBubble && level > 0;
    dressed.reflect(scene, around);
    mirrored.dome.visible = false;
  }

  function placeStar(moment: CrossingMoment, frame: FrameInfo, painted: number): number {
    const { next, body } = parts!;
    const { cuPerLy, farStar, body: grown } = TUNING;
    offset.copy(next.offset).addScaledVector(course, Math.max(0, moment.leftLy) * cuPerLy);
    const away = offset.length();
    rest.copy(offset).divideScalar(away);
    const shift = dopplerOf(rest, course, boost.value);
    seenDirection(rest, course, seenBoost.value, seen);
    // Half the angle of its disc, made smaller by the shift and larger by the canopy.
    const smaller = dopplerOf(rest, course, seenBoost.value);
    const wide = Math.tan(Math.asin(Math.min(0.999, next.radius / away)) / 2) / smaller;
    const tangent = Math.tan(2 * Math.atan(wide));
    const drawn = Math.min(away, farStar);
    body.object.position.copy(pose.position).addScaledVector(seen, drawn);
    const radius = Math.sin(2 * Math.atan(wide)) * drawn;
    body.object.visible = view.hasStar && tangent > grown[0] * 0.25;
    body.object.scale.setScalar(radius / next.radius);
    body.update({ time: frame.time, dt: frame.dt, lights: [], camera, modeBlend: 1 }, next.radius);
    const light = pointStar(next.look.tempK, Math.PI * (next.radius / away) ** 2, shift);
    const isBody = smooth(grown[0], grown[1], tangent);
    const glare = starGlare.update(seen, light, 1 - isBody, 0, painted);
    return Math.max(glare, isBody);
  }

  function lightHull(aheadGlare: number, starShare: number, starSeen: Vector3): void {
    const fromBubble = isBubble ? Bubble.light(level, onHull.color) : 0;
    if (fromBubble > starShare) {
      onHull.position.copy(pose.position).addScaledVector(course, 1000);
      onHull.intensity = TUNING.bubbleOnHull * fromBubble;
      return;
    }
    const isStar = starShare > aheadGlare;
    const share = Math.max(aheadGlare, starShare);
    onHull.position.copy(pose.position).addScaledVector(isStar ? starSeen : course, 1000);
    if (isStar) onHull.color.set(0.72, 0.84, 1);
    else onHull.color.fromArray(lights.at(level).color);
    onHull.intensity = TUNING.onHull * share * share;
  }

  /**
   * Draws everything once where nobody sees it. Most of a crossing appears in the middle of the shot, and a shader
   * that is compiled or a star field that is sent to the graphics card then would hold up a frame.
   */
  function warm(view: CrossingView): void {
    const { renderer, quality } = host.ctx;
    const { from, to } = parts!;
    const frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
    const samples = TIERS[quality.tier].msaaSamples;
    const target = new WebGLRenderTarget(TUNING.warm, TUNING.warm, {
      type: HalfFloatType,
      samples,
    });
    const all = new WebGLCubeRenderTarget(TUNING.warm, { type: HalfFloatType });
    const eye = new CubeCamera(1, TUNING.far, all);
    eye.layers.enable(STAR_LAYER);
    const before = renderer.getRenderTarget();
    const total = 8;
    const still = { total, burn: 3, coast: 2, level: 0, leftLy: 0 };
    // At the gate, and at the end, where the other sky or the moved stars are.
    for (const seconds of [0, total]) {
      view.update({ ...still, seconds }, frame);
      for (const sky of [from, to]) sky?.prepare(frame, 0);
      banks.prepare();
      const hidden: Object3D[] = [];
      for (const root of [
        from,
        to,
        drive,
        shield,
        hold,
        ahead,
        afterglow,
        stream,
        starGlare,
        bubble,
        { object: mirrored.dome },
        parts!.body,
      ])
        root?.object.traverse((o) => {
          if (o.visible) return;
          o.visible = true;
          hidden.push(o);
        });
      renderer.setRenderTarget(target);
      seeingAll(camera, () => renderer.render(scene, camera));
      // The metal of a new ship sees the sky all round, with shaders of its own.
      if (dressed) {
        eye.position.copy(pose.position);
        dressed.object.visible = false;
        eye.update(renderer, scene);
        dressed.object.visible = true;
      }
      for (const o of hidden) o.visible = false;
    }
    renderer.setRenderTarget(before);
    all.dispose();
    target.dispose();
    view.jump();
  }

  const view: CrossingView = {
    scene,
    camera,
    hasStar: true,

    async load(asked) {
      unload();
      course.copy(asked.course ?? course.set(0, 0, -1)).normalize();
      roof.copy(asked.up ?? roof.set(0, 1, 0));
      roof.addScaledVector(course, -roof.dot(course)).normalize();
      gate.course.copy(course);
      gate.roof.copy(roof);
      there.course.copy(asked.arrival?.course ?? course);
      there.roof.copy(asked.arrival?.up ?? roof);
      start.copy(asked.start ?? start.set(0, 0, 0));
      end.copy(asked.end ?? end.set(0, 0, 0));
      parts = build(asked);
      standIn = new StandIn(parts.from.spec);
      ship.settle();
      chase.reset();
      if (isBubble) bubble.ready();
      warm(view);
    },

    update(moment, frame) {
      if (!parts || !standIn) return;
      const { dt, time } = frame;
      const { seconds, total } = moment;
      const closesTo = look === 'point' ? 'point' : 'bubble';
      level = isBubble ? bubbleLevel(moment, closesTo) : Math.max(0, moment.level);
      boost.value = boostOf(level);
      seenBoost.value = boostOf(isDot || isBubble ? level : seenLevel(level));
      const half = total / 2;
      const isThere = seconds > half;
      const now = isThere ? there : gate;
      // Everything that is seen in the middle goes with the ship, so nobody sees the axes change.
      if (isThere !== wasThere && gate.course.distanceToSquared(there.course) > 0) {
        chase.reset();
        chase.snapLook();
      }
      wasThere = isThere;
      course.copy(now.course);
      roof.copy(now.roof);
      // Around the ship lie only things of a system. It leaves one and comes to the other at the same 160 cu/s, and in
      // the middle, where nothing of either is seen, it changes from the one to the other.
      pose.position
        .copy(isThere ? end : start)
        .addScaledVector(course, TUNING.speed * (isThere ? seconds - total : seconds));
      pose.velocity.copy(course).multiplyScalar(TUNING.speed);
      pose.course.copy(course);
      const flip = flipAt(moment);
      pose.nose.copy(course).applyAxisAngle(roof, flip.angle);
      pose.up.copy(roof);
      attitudeOf(pose.nose, pose.up, pose.attitude);
      pose.turn.set(0, flip.rate, 0);
      pose.w = 0;

      const { kick } = TUNING;
      const brakeAt = Math.max(total - moment.burn, half + 0.5);
      if (last !== null && last < 0 && seconds >= 0) {
        chase.punch(kick.ignite);
        chase.jolt(kick.jolt);
        dressed?.boost();
      }
      if (last !== null && last < brakeAt && seconds >= brakeAt) chase.punch(kick.brake);
      last = seconds;
      chase.update(pose, end, dt, time, ctx.quality.shake);
      join?.apply(seconds, pose, camera);

      const beta = Math.tanh(level * Math.LN2);
      const band = 1 - smooth(0, TUNING.band, level);
      banks.update(1, 0, band);
      banks.object.visible = band > 0;
      left.update(moment, course, beta, camera, frame);
      setRelativity(ctx.shared, side.copy(course).multiplyScalar(beta), camera.position, true);
      post.aberration = beta * (1 - smooth(3, 7, level));
      const { bloom } = TUNING;
      post.bloom = bloom.rest + (bloom.fast - bloom.rest) * smooth(0, bloom.level, level);

      const sky = isThere && parts.to ? parts.to : parts.from;
      const other = sky === parts.from ? parts.to : parts.from;
      const state = standIn.follow(parts.leg, pose, parts.state);
      // The sky of the next system is painted strip by strip in the meantime.
      other?.update(state, frame, level, false);
      if (other) other.object.visible = false;
      sky.update(state, frame, level, isThere);
      bubble.object.visible = false;
      if (isBubble) {
        bubble.update(level, moment, { course, roof, camera }, frame);
        if (Bubble.covers(level).isAll) sky.object.visible = false;
      }
      interpolatePose(state, state, 1, old);
      const { paletteFrom, paletteTo } = sky.spec.backdrop;
      post.lift
        .lerpColors(PALETTES[paletteFrom][0]!, PALETTES[paletteTo][0]!, old.progress)
        // The bubble brings its own black. The two skies' differ, and would show as a step in the middle.
        .multiplyScalar(skyLight(level) * (isBubble ? 1 - Bubble.covers(level).share : 1));

      const { knot, bar, open, dot } = TUNING;
      const patch = Math.min(bar.most, 1 / boost.value);
      const painted = isDot ? 1 - smooth(dot[0], dot[1], level) : 1;
      const glare = ahead.update(
        course,
        lights.at(level),
        smooth(knot[0], knot[1], level) *
          (isDot ? 1 : 1 - open.less * smooth(open.from, open.to, level)),
        patch > bar.least ? patch : 0,
        painted,
      );
      afterglow.update(course, roof, level);
      const done = 1 - Math.min(1, Math.max(0, moment.leftLy) / parts.distance);
      stream.update(course, roof, level, done, moment.coast);
      if (isDot || isBubble) for (const part of [afterglow, stream]) part.object.visible = false;
      // The heart of the bubble is the point ahead.
      if (isBubble) ahead.object.visible = false;
      // The bubble's own light needs no lens, and the star that comes out of it has only a trace of its rays.
      const starShare = placeStar(moment, frame, isBubble ? TUNING.rays : painted);
      lightHull(glare, starShare, seen);
      const shine = left.lightOn(pose.position);

      const power = driveAt(moment);
      pointOn(pose, 'engine', engine);
      fire.copy(pose.nose).negate();
      // Seconds since it was lit, at the gate or for the brake.
      const lit = seconds - (seconds < half ? 0 : brakeAt);
      const { settled } = TUNING;
      const size = settled.share + (1 - settled.share) * Math.exp(-Math.max(0, lit) / settled.in);
      drive.update(engine, fire, course, power, time, isBubble ? size : 1);
      shield.update(pose.position, course, level);
      // The shield's haze is an invention, and this view has none.
      if (isDot || isBubble) shield.object.visible = false;
      // The burst of the bubble's own light is reason enough for the ship to come round.
      hold.update(isBubble ? null : join && seconds, TURN, pose, course);
      parts.state.thrusting = power > 0.5;
      const isShone = shine && shine.intensity > onHull.intensity;
      const light = isShone ? shine : onHull;
      ship.update(parts.state, pose, camera, time, dt, light);
      if (!dressed) return;
      drive.object.visible = false;
      dressed.update(pose.position, pose.attitude, TUNING.cruise * power, time, dt, light);
      reflect();
    },

    jump() {
      chase.reset();
      ship.settle();
      last = null;
      wasThere = false;
      view.hasStar = true;
      join = null;
      left.giveBack();
    },
    arriveAt({ right, up }, { before, radius, middle }) {
      if (!parts) return;
      parts.next.offset
        .copy(there.course)
        .multiplyScalar(before)
        .addScaledVector(side.crossVectors(there.course, there.roof), -right * radius)
        .addScaledVector(there.roof, -up * radius);
      // The world's z runs against the map's.
      const [x = 0, y = 0, z = 0] = middle;
      end.set(x, y, -z).sub(parts.next.offset);
    },
    arrival() {
      const { position, velocity, nose, up } = pose;
      return { position, velocity, nose, up, camera };
    },
    depart(from) {
      view.jump();
      join = new Join(from);
      // A pilot who looks back through the gate goes on looking back.
      chase.snapLook();
      left.take(from.bodies ?? []);
      // The drive lights at the gate.
      last = -1;
    },
    idle(frame) {
      if (!parts || !standIn) return;
      pose.position.copy(start);
      const state = standIn.follow(parts.leg, pose, parts.state);
      for (const sky of [parts.from, parts.to]) sky?.update(state, frame, 0, false);
    },
    look: (x, y) => chase.setLook(x, y),
    setCameraValues(values) {
      Object.assign(chase.values, values);
    },
    prepare(frame) {
      const { from, to } = parts ?? {};
      banks.prepare();
      if (from?.object.visible) from.prepare(frame, level);
      if (to?.object.visible) to.prepare(frame, level);
    },
    resize(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    contextRestored() {
      parts?.from.contextRestored();
      parts?.to?.contextRestored();
      banks.contextRestored();
      bubble.contextRestored();
    },
    get magnification() {
      return isDot || isBubble ? 1 : magnification(level);
    },
    setHull(build) {
      dressed?.dispose();
      dressed = build && new DressedHull(build, ctx.renderer);
      ship.object.visible = !dressed;
      if (!dressed) return;
      // Near light speed there is nothing for a trail to lie along.
      dressed.wake.object.visible = false;
      scene.add(dressed.object);
    },
    setLook(next) {
      look = next;
      isDot = look === 'dot';
      isBubble = look === 'bubble' || look === 'point';
    },
    dispose() {
      unload();
      bubble.dispose();
      mirrored.dispose();
      dressed?.dispose();
      for (const part of [banks, ship, drive, shield, hold, ahead, afterglow, stream, starGlare])
        part.dispose();
    },
  };
  return view;
}

/** The game's renderer with a crossing in place of the flight. Call `game.render(frame)`. */
export async function openCrossing(
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  renderer?: WebGLRenderer,
) {
  let bakes: ViewHost['ctx']['bakes'] | undefined;
  registerCruiseView((host) => {
    bakes = host.ctx.bakes;
    return createCrossingView(host) as unknown as CruiseSceneView;
  });
  const game = createRenderer(renderer ? { renderer, dynamicResolution: false } : {});
  await game.init(canvas, quality);
  game.setMode('cruise');
  return {
    game,
    view: game.cruise as unknown as CrossingView,
    /** Paints at once all that a player's first frames paint little by little. */
    paintAll: () => bakes?.finishAll(),
  };
}
