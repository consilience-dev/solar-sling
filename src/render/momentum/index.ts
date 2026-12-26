import {
  type Group,
  type Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';
import type { FrameInfo, QualitySettings } from '@/contracts';
import { PALETTES } from '../core/palettes';
import { createRenderer } from '../core/renderer';
import { toFront } from '../core/sharp';
import {
  type CruiseSceneView,
  registerCruiseView,
  type SceneSource,
  type ViewHost,
} from '../core/views';
// Brings in the sky and nebula layers. This file then puts its own view in place of today's.
import '../cruise';
import { map, type momentum } from '@/sim';
import type { Gate } from '../celestial/gate';
import type { RenderContext } from '../core/types';
import { type Departure, Join } from '../crossing/depart';
import { cruiseLayerMakers } from '../cruise/layers';
import { Marks } from '../cruise/marks';
import { CruiseMotes } from '../cruise/motes';
import { createPose, interpolatePose } from '../cruise/pose';
import { Sparks } from '../cruise/sparks';
import { installRelativityLUTs, setRelativity } from '../relativity/uniforms';
import { FIRST_STYLE, type StyleId } from '../ship/engines/styles';
import { AheadRims, type Taken } from './ahead';
import type { Aim } from './aim';
import { type Approach, ApproachRim } from './approach';
import { StreamBanks } from './banks';
import { behindStars } from './behind-stars';
import {
  type CameraMode,
  type CameraValues,
  FlightCamera,
  type FreeLooks,
  type UpRule,
} from './camera';
import { CourseRocks } from './course-rocks';
import { DressedHull } from './dressed';
import { BellyField, StallDish } from './field';
import { FlatFloor } from './flat-floor';
import { FlowingGas } from './flowing';
import { FlightFx } from './fx';
import { type GhostShip, GhostShips } from './ghosts';
import { Giants } from './giants';
import type { GrooveSign } from './groove-sign';
import { GuideLine } from './guide';
import { Haze } from './haze';
import { heatUniforms } from './heat';
import type { HeldWay } from './held-way';
import { FlightHud, type Landing, type Picked } from './hud';
import { Hulls } from './hulls';
import { hasKeel, Keel, keelOut } from './keel';
import { Labels, signFont } from './labels';
import { LandmarkStar, landmarkOf, stationOf } from './landmark';
import { LandmarkBody } from './landmark-body';
import { LandmarkSystem, systemOf } from './landmark-system';
import { LandmarkWorld, type WorldLandmark } from './landmark-world';
import type { CourseBody } from './leaving';
import { MistThreads } from './mist';
import { hasGate, NewGate } from './new-gate';
import { createFlightPose, interpolateFlight } from './pose';
import { RingDust } from './ring-dust';
import { firstRing, isFree, isLight } from './rings';
import { Scars } from './scars';
import { DodgeShell } from './shell';
import { TumblingShip } from './ship';
import { Shutter } from './shutter';
import { Sight } from './sight';
import { Sling } from './sling';
import { SolidRings } from './solid-rings';
import { drawnRocks, legFor, StandIn } from './stand-in';
import { StarHold } from './star-hold';
import type { ThrowAhead } from './throw-ahead';
import { BoostTrail } from './trail';
import { shineOfCaps, WhirlpoolView } from './whirlpool';

type FlightEvent = momentum.FlightEvent;
type FlightLeg = momentum.FlightLeg;
type FlightState = momentum.FlightState;

export { CAMERA_RANGES, CAMERA_VALUES } from './camera';
export { nearHull } from './flat-floor';
export { DESTINATION } from './rings';
export type {
  Aim,
  Approach,
  CameraMode,
  CameraValues,
  CourseBody,
  FreeLooks,
  Landing,
  Taken,
  UpRule,
};

export interface FlightView extends SceneSource {
  load(leg: FlightLeg, maxHull?: number): Promise<void>;
  /** `prev` and `curr` are the last two ticks, `frame.alpha` the share between them. */
  update(
    prev: FlightState,
    curr: FlightState,
    frame: FrameInfo,
    events: readonly FlightEvent[],
  ): void;
  setCamera(mode: CameraMode): void;
  /** Buoys flown past on the way in to a ring since `load`: six for a whole approach. For a tick at each. */
  buoysPassed(): number;
  /** Which side of the picture their ring is on, from -1, left, to 1, right. 0 where none is counted. */
  buoySide(): number;
  /** Which buoy of its ring was passed last, 0 for the farthest out to 5. */
  buoyStep(): number;
  /** The other ships that are drawn, as `GhostShips.update` takes them. Give it before every `update`. */
  setShips(ships: readonly (GhostShip | null)[]): void;
  /** Where the free camera looks. */
  setFreeLooks(looks: FreeLooks): void;
  /**
   * The star and the big bodies of the course, for a view that goes on from this one. A black hole is not among them:
   * it bends the sky of this view.
   */
  bodies(): readonly CourseBody[];
  /**
   * The next `update` goes on from the last picture of a crossing: ship and camera are where they were there, and come
   * round to the flight's own within a second. Call it in place of `jump`.
   */
  enter(from: Departure): void;
  /** The next `update` shows another moment of a flight: the camera, the trails and the sparks begin anew. */
  jump(): void;
  /** What the ship takes in the next seconds with hands off. It gets a white rim. Call it whenever that changes. */
  setAhead(taken: Taken): void;
  /** Whether the ship will make the locked ring. It shows on the ring's rim and in the colour of its number. */
  setApproach(state: Approach): void;
  /** Where the ship crosses the plane of the next ring with hands off. The ring shows it until the next call. */
  setAim(aim: Aim | null): void;
  /** The way with the sling held on, drawn in place of the next quarter of its circle until the next call. */
  setHeld(way: HeldWay | null): void;
  /** How the ship lies to the plane where a star can hold it, beside the ship until the next call. */
  setGroove(sign: GrooveSign | null): void;
  /** Where a sling thrown now would grip gas that moves, until the next call. */
  setThrow(ahead: ThrowAhead | null): void;
  /** The gas has flung the ship by so much, cu/s, or below 0 held it back. */
  flung(by: number): void;
  /** Turns the velocity marker amber: the engine alone can no longer bring the ship to the ring. */
  setDriftWarning(on: boolean): void;
  /**
   * The ring that the ring camera looks at and that is marked: its index in `leg.gates`, or -1 for the
   * destination. Until the first call it is the first ring that is still to be taken.
   */
  setLock(ring: number): void;
  /** The model's `landingAhead`, or null. It shows as an arc under the ship until the next call. */
  setLanding(landing: Landing | null): void;
  /** The right stick, each -1 to 1, right and pulled back positive. The view springs back at 0, 0. */
  look(x: number, y: number): void;
  /** Any of `CAMERA_VALUES`, within `CAMERA_RANGES`. */
  setCameraValues(values: Partial<CameraValues>): void;
  /** What the view's up follows, for each camera. */
  setRoofRules(rules: Readonly<Record<CameraMode, UpRule>>): void;
  /** "A big world becomes down", for the bodies that a course allows it for. On unless it is turned off. */
  setWorldIsDown(on: boolean): void;
  /** Whether the saucer shows the wheels that it turns against. At the start it does. */
  setWheels(on: boolean): void;
  /** A hull of the look studies in place of the saucer, or null for the saucer. It stays on from flight to flight. */
  setHull(build: (() => Group) | null): void;
  /** How the engines of such a hull look, and the trail they leave. */
  setEngines(style: StyleId): void;
  /** A gate of the new look in place of the one with blades, or null. It stays on from flight to flight. */
  setGate(build: ((ctx: RenderContext) => Gate) | null): void;
  /** Whether the line of the ship's computer is drawn, on a course that has one. It is, until this says no. */
  setGuide(on: boolean): void;
  /** The mark for where the nose has to go to get to the ring. Only a lesson shows it. It is off at the start. */
  setPushMark(on: boolean): void;
  /** Before `load`. For a page to practise on: no meters round the ship, and a hook and a line of the sling that are easy to see. */
  setPlain(on: boolean): void;
  /** Keeps the camera on a place of the leg, or lets go of it and of a look that stayed. */
  setWatch(at: momentum.FlightPickup | null): void;
  /** An outline round what the camera would stay on, or stays on: faint before, clear once it does. */
  setPick(what: Picked | null): void;
  /** The look stays where the right stick leaves it, instead of springing back. */
  setLookStays(on: boolean): void;
  /** How hot the star has made the ship, 0 to 1. Burnt up it is gone until the next `jump`. For a hull put on after `setPlain`. */
  setHeat(heat: number, isBurnt: boolean): void;
  /** The stream rushing by, far out at its edge. */
  setEdgeRush(on: boolean): void;
  /** What the player sees as right and up, in the axes of the leg, for aiming the dodge. */
  cameraAxes(): { right: momentum.Dir; up: momentum.Dir };
  /** A rock has the red ring: the present drift leads into it. */
  rockAhead(): string | null;
  /** What stands in the system or drifts there, but for `bodies`, the sky, the ship and its marks. */
  things(): Object3D[];
  /** `things` and the star, for a ship that comes in: the system as it is at the start of the flight. */
  arriving(): Object3D[];
  /** Turns the glare of the stars in `arriving` to a camera in the axes of this system, which draws them elsewhere. */
  faceStars(camera: PerspectiveCamera, time: number, dt: number): void;
  /** The marks round the ship and on what it aims at. The next `update` draws them in full again. */
  marks(): Object3D[];
  /** What is left of the marks as they were drawn last, 0 to 1. */
  fadeMarks(left: number): void;
  dispose(): void;
}

const TUNING = {
  /** Cosines of the angle to straight ahead where the eye begins to open and is fully open, by how much, and 1/s. */
  eye: { from: 0.5, full: -0.6, most: 3, rate: 2.5 },
  /** How fast the sky follows a new speed, 1/s. */
  skyRate: 3,
  /** A ship that comes out of a crossing flies as in every flight after this long, s. */
  enter: 1.4,
  near: 0.5,
  /** On a plain page the line of the sling is so many times as wide. */
  plainLine: 2,
  /** The camera stands so far over the skin of a star at least, cu. */
  clear: 4,
  far: 60_000,
  /** On a plain page a star stands where it is, however far that is. */
  farPlain: 500_000,
  /** More than any screen, in reference pixels from its centre. */
  screen: 10_000,
  bloom: { rest: 1, fast: 0.45, fullW: 2.5 },
  jolt: { hit: 1 },
  punch: { gate: 8, dodge: 5, boost: 9 },
};

/** The momentum flight as a scene for the game's own renderer: sky, bloom and overlay included. */
export function createFlightView(host: ViewHost): FlightView {
  const { ctx, post } = host;
  const scene = new Scene();
  const camera = new PerspectiveCamera(70, host.aspect, TUNING.near, TUNING.far);
  const chase = new FlightCamera(camera);
  const pose = createFlightPose();
  const old = createPose();
  /** From the crossing's last picture to the flight's own, and how long ago that was, s. */
  let join: Join | null = null;
  let entered = 0;
  const velocity = new Vector3();
  const target = new Vector3();
  /** What the page asked for, and what the camera last looked at. */
  let asked: number | null = null;
  let mode: CameraMode = 'ring';
  let late = false;
  let others: readonly (GhostShip | null)[] = [];
  let lock: number | null = null;
  const sight = new Sight();
  /** What the ring camera last looked at: a ring, or null for the ship's course. */
  let sawAt: number | null | undefined;
  let landing: Landing | null = null;
  let aim: Aim | null = null;
  let groove: GrooveSign | null = null;
  let throwAhead: ThrowAhead | null = null;
  let held: HeldWay | null = null;
  let told: Approach = null;
  let edgeRush = true;
  let hasWheels = true;
  let worldIsDown = true;
  let hasGuide = true;
  let loads = 0;
  let hasPushMark = false;
  let isPlain = false;
  const heat = heatUniforms();
  let isBurnt = false;
  let watched: Vector3 | null = null;
  let pick: Picked | null = null;
  // Kept from one flight to the next: their shaders would be compiled again if nothing used them for a moment.
  const labels = new Labels();
  const ghosts = new GhostShips(ctx);
  const haze = new Haze();
  const ahead = new AheadRims();
  const approach = new ApproachRim();
  let eye = 1;
  const look = new Vector3();
  const kick = new Vector3();
  /** Rapidity that the sky shows. It eases after a ring or a hit, so that the change is seen. */
  let skyW: number | null = null;
  let parts: Awaited<ReturnType<typeof build>> | null = null;
  let dressed: DressedHull | null = null;
  let engineStyle: StyleId = FIRST_STYLE;
  let newGate: NewGate | null = null;
  /** What the metal of a dressed hull mirrors. */
  const sky = new Set<Object3D>();

  function putGate(): void {
    if (!parts) return;
    const isNew = !!newGate && hasGate(parts.leg);
    parts.rings.isLastHidden = isNew;
    parts.shutter.isHidden = isNew;
    if (!newGate) return;
    newGate.load(parts.leg);
    scene.add(newGate.object);
  }

  function putOn(): void {
    if (!parts) return;
    parts.ship.wear(dressed);
    // A dressed hull leaves a trail of its own.
    parts.trail.object.visible = parts.fx.hasFire = dressed === null;
    if (dressed) scene.add(dressed.object);
    sky.clear();
    const { layers, star, system, body, world } = parts;
    for (const one of [...layers, star, system, body, world]) if (one) sky.add(one.object);
  }

  function build(
    leg: FlightLeg,
    maxHull: number,
    system: LandmarkSystem | null,
    rocks: CourseRocks | null,
    scars: Scars,
  ) {
    if (!ctx.shared.uBlackbodyLUT.value || !ctx.shared.uSpectrumLUT.value)
      installRelativityLUTs(ctx.shared);
    const spec = legFor(leg);
    const sparks = new Sparks(ctx);
    const marks = new Marks(ctx);
    const own = new Marks(ctx);
    const landmark = landmarkOf(leg);
    const star = landmark?.kind === 'star' ? new LandmarkStar(ctx, landmark, leg) : null;
    const isWorld = landmark?.kind === 'planet' || landmark?.kind === 'hole';
    const world = isWorld ? new LandmarkWorld(ctx, landmark as WorldLandmark, leg.seed) : null;
    const body =
      landmark && !star && !world ? new LandmarkBody(ctx, landmark, leg.seed, scars) : null;
    const berth = stationOf(leg);
    const station = berth ? new LandmarkBody(ctx, berth, leg.seed, scars) : null;
    const made = {
      leg,
      spec,
      standIn: new StandIn(spec),
      layers: cruiseLayerMakers(spec, ctx, camera).map((make) => make()),
      motes: new CruiseMotes(ctx, leg.seed, true),
      rocks,
      rings: new SolidRings(ctx, leg),
      mist: new MistThreads(ctx, leg),
      gas: new FlowingGas(ctx, leg, star ?? system),
      ringDust: new RingDust(ctx, leg),
      whirlpool: new WhirlpoolView(ctx, leg),
      star,
      system,
      body,
      station,
      world,
      flat: isPlain ? new FlatFloor(leg.surfaces, landmarkOf(leg)) : null,
      hulls: new Hulls(ctx, leg, scars),
      shutter: new Shutter(ctx, leg),
      giants: new Giants(ctx, leg, star?.object.position ?? system?.middle),
      guide: new GuideLine(ctx, leg),
      field: new BellyField(ctx),
      dish: new StallDish(ctx),
      keel: new Keel(ctx),
      sling: new Sling(ctx),
      hold: new StarHold(ctx),
      shell: new DodgeShell(ctx),
      scars,
      drawn: drawnRocks(leg),
      banks: new StreamBanks(ctx, leg.seed),
      ship: new TumblingShip(ctx, maxHull),
      trail: new BoostTrail(ctx),
      sparks,
      fx: new FlightFx(sparks, leg.seed),
      marks,
      own,
      hud: new FlightHud(marks, own, labels),
    };
    for (const layer of made.layers) scene.add(layer.object);
    if (rocks) scene.add(rocks.object);
    scene.add(sparks.object, made.motes.object, made.ship.object);
    scene.add(
      made.banks.object,
      made.mist.object,
      made.gas.object,
      made.ringDust.object,
      made.whirlpool.object,
      made.hulls.object,
      made.giants.object,
      made.shutter.object,
      made.guide.object,
      made.field.object,
      made.dish.object,
      made.keel.object,
      made.sling.object,
      made.hold.object,
      made.shell.object,
      made.rings.object,
      made.trail.object,
      ghosts.object,
      marks.object,
      own.object,
      labels.object,
    );
    // What can be between the camera and the ship, or lies round it.
    for (const near of [
      ...[made.motes, made.mist, made.gas, made.ringDust, made.field, made.dish, made.keel],
      ...[made.sling, made.shell, made.trail, sparks],
    ])
      toFront(near.object);
    if (star) scene.add(star.object);
    if (system) scene.add(system.object);
    if (body) scene.add(body.object);
    if (station) scene.add(station.object);
    if (world) scene.add(world.object);
    if (isPlain)
      for (const solid of [rocks, made.giants, made.hulls, station])
        if (solid) behindStars(solid.object);
    return made;
  }

  function unload(): void {
    if (!parts) return;
    for (const layer of parts.layers) layer.dispose();
    parts.motes.dispose();
    parts.rocks?.dispose();
    parts.rings.dispose();
    parts.mist.dispose();
    parts.gas.dispose();
    parts.ringDust.dispose();
    parts.whirlpool.dispose();
    parts.hulls.dispose();
    parts.giants.dispose();
    parts.shutter.dispose();
    parts.guide.dispose();
    parts.field.dispose();
    parts.dish.dispose();
    parts.keel.dispose();
    parts.sling.dispose();
    parts.hold.dispose();
    parts.shell.dispose();
    parts.star?.dispose();
    parts.system?.dispose();
    parts.body?.dispose();
    parts.station?.dispose();
    parts.world?.dispose();
    parts.banks.dispose();
    parts.ship.dispose();
    parts.sparks.dispose();
    parts.trail.dispose();
    parts.marks.dispose();
    parts.own.dispose();
    scene.clear();
    // The sky is shared with the other views, which look at it with a plain eye.
    ctx.shared.uRelEye.value = eye = 1;
    parts = null;
  }

  return {
    scene,
    camera,

    async load(leg, maxHull = 4) {
      const own = systemOf(leg);
      const turn = ++loads;
      const scars = new Scars();
      const [system, rocks] = await Promise.all([
        own && LandmarkSystem.load(ctx, own),
        CourseRocks.load(ctx, leg, scars),
      ]);
      // Another course was asked for while this one was fetched.
      if (turn !== loads) {
        system?.dispose();
        rocks?.dispose();
        return;
      }
      unload();
      ghosts.reset();
      haze.reset();
      ahead.clear();
      approach.clear();
      parts = build(leg, maxHull, system, rocks, scars);
      parts.ship.setWheels(hasWheels);
      putOn();
      putGate();
      chase.reset();
      join = null;
      asked = lock = skyW = null;
      sight.reset();
      sawAt = undefined;
      chase.keepOut = (place) => {
        parts?.star?.keepOut(place, TUNING.clear);
        parts?.system?.keepOut(place, pose.t, TUNING.clear);
      };
    },

    update(prev, curr, frame, events) {
      if (!parts) return;
      const {
        leg,
        standIn,
        layers,
        rings,
        motes,
        mist,
        gas,
        star,
        hulls,
        field,
        dish,
        banks,
        rocks,
        ship,
        sparks,
        trail,
        fx,
        hud,
      } = parts;
      const { dt, time } = frame;
      interpolateFlight(prev, curr, frame.alpha, pose);
      for (const e of events) {
        if (e.type === 'hit') {
          chase.jolt(TUNING.jolt.hit);
          // A plain rock gives way. What has a picture of its own stays, with a scar.
          const rock = e.index;
          if (rock !== undefined && !parts.drawn.has(rock)) rocks?.burst(leg.rocks[rock]!, pose);
        } else if (e.type === 'break') rocks?.burst(leg.rocks[e.index!]!, pose);
        else if (e.type === 'slingEnd' && e.cause === 'parted') {
          parts.sling.parted();
          parts.shell.parted();
        } else if (e.type === 'gate') chase.punch(TUNING.punch.gate);
        else if (e.type === 'dodge') {
          chase.punch(TUNING.punch.dodge);
          ship.kicked(kick.set(e.x ?? 0, e.y ?? 0, -(e.z ?? 0)), pose);
          haze.dodge(kick);
          parts.shell.wrap();
        } else if (e.type === 'stall') haze.stall();
        else if (e.type === 'flipReset') ship.restored();
        else if (e.type === 'boost') {
          trail.boost();
          if (!pose.gravity) dressed?.boost();
          chase.punch(TUNING.punch.boost);
        }
      }
      // Without rings there is nothing for the ring camera to look at, and round a star the pilot has to see the way.
      const inFlight = isFree(leg) || curr.hold ? 'free' : mode;
      chase.mode = watched ? 'ring' : inFlight;
      chase.isWatching = watched !== null;
      const wanted = asked ?? firstRing(leg, curr);
      lock = wanted;
      const looksAt = sight.update(leg, curr, pose, lock, target);
      if (sawAt !== undefined && sawAt !== looksAt && chase.mode === 'ring') chase.swing('ring');
      sawAt = looksAt;
      if (watched) target.copy(watched);
      const world = (worldIsDown && parts.world?.floorAt(pose.position)) || null;
      chase.floor =
        parts.hold.floorAt(pose.position, curr) ?? parts.flat?.under(pose.position) ?? world;
      chase.hasStar = curr.hold !== null;
      chase.isSwinging = (curr.sling !== null || curr.hold !== null) && (isPlain || hasKeel(curr));
      chase.update(pose, target, dt, time, ctx.quality.shake);
      if (join) {
        entered += dt;
        join.apply(entered, pose, camera);
        if (entered > TUNING.enter) join = null;
      }

      // The sky bends along the stream that carries everything, not along the ship's own way in it.
      skyW ??= pose.w;
      skyW += (pose.w - skyW) * (1 - Math.exp(-TUNING.skyRate * dt));
      const beta = Math.tanh(skyW);
      setRelativity(
        ctx.shared,
        velocity.set(0, 0, -beta),
        camera.position,
        ctx.quality.exactBeaming,
      );
      // Turned away from the bright patch ahead, the eye opens for the dark, as a camera would.
      camera.getWorldDirection(look);
      const { from, full, most, rate } = TUNING.eye;
      const dark = Math.min(1, Math.max(0, (from + look.z) / (from - full))) * beta;
      eye += (1 + (most - 1) * dark - eye) * (dt > 0 ? 1 - Math.exp(-rate * dt) : 1);
      ctx.shared.uRelEye.value = eye;
      banks.update(eye, beta);
      post.aberration = beta;
      const { rest, fast, fullW } = TUNING.bloom;
      post.bloom = rest + (fast - rest) * Math.min(1, pose.w / fullW);

      const state = standIn.follow(leg, pose, curr);
      interpolatePose(state, state, 1, old);
      const { paletteFrom, paletteTo } = parts.spec.backdrop;
      post.lift.lerpColors(PALETTES[paletteFrom][0]!, PALETTES[paletteTo][0]!, old.progress);
      // The dust stands still among the rocks, so it shows the ship's own way.
      old.heading.copy(pose.course);
      ahead.update(dt);
      // The ring says more than its rim: with an aim, a turn that still helps is told on one side of it.
      const seen = told === 'fast' ? told : null;
      approach.set(aim ? (aim.isThrough ? 'line' : seen) : told);
      approach.aimed = aim && (aim.isThrough ? 'through' : 'beside');
      const ringTold = aim?.ring ?? lock;
      approach.update(ringTold, dt);
      rings.update(
        leg,
        curr,
        { ship: pose.position, eye: camera.position },
        lock,
        hud.chainShare(curr),
        ahead,
        approach,
        ringTold,
      );
      motes.setRing(rings.lamps[0]?.middle);
      mist.update(pose.position);
      gas.update(pose.position, dt);
      parts.giants.update(dt);
      parts.guide.isOn = hasGuide;
      parts.guide.update(pose.position);
      parts.shutter.update(leg, curr, dt);
      newGate?.tell(parts.shutter.state, lock, approach, dressed?.mirror ?? null);
      newGate?.update(camera, time);
      parts.ringDust.update(pose.velocity, camera.fov);
      star?.update(camera, time, dt);
      parts.body?.update(camera, time, dt);
      parts.station?.update(camera, time, dt);
      parts.world?.update(camera, time, dt);
      parts.system?.update(camera, pose.t, dt);
      parts.scars.update(leg, curr.scars, pose.t);
      hulls.update(pose.position, curr.fieldPress);
      field.update(pose, curr.fieldPress, dt);
      dish.update(pose, curr.stall, curr.gas);
      parts.keel.update(pose, curr.keel, keelOut(curr), curr.gas, dt);
      parts.sling.bold = isPlain ? TUNING.plainLine : 1;
      parts.sling.update(pose, curr, camera, dt);
      parts.hold.update(pose, curr, camera, dt);
      parts.shell.update(pose, dt);
      motes.update(old, pose.velocity.length(), camera);
      for (const layer of layers) layer.update(state, state, frame, []);
      const hot = heat.uHeat.value;
      ship.heat = hot;
      fx.heat = isBurnt ? 0 : hot;
      if (star && hot > 0) {
        fx.fromStar.copy(pose.position).sub(star.object.position).normalize();
        heat.uHeatWay.value.copy(fx.fromStar).negate();
      }
      if (isPlain) {
        ship.object.visible = !isBurnt && dressed === null;
        if (dressed) dressed.object.visible = !isBurnt;
        // Marks round a ship that is gone would say that it still flies.
        for (const { object } of [parts.marks, parts.own, labels]) object.visible = !isBurnt;
      }
      sparks.begin(pose.course);
      fx.handle(events, pose);
      fx.draw(leg, curr, pose, time, dt, edgeRush);
      sparks.end();
      trail.update(pose, curr.thrusting, camera.position, dt);
      ghosts.update(others, pose.position, camera, dt);
      const one = (star ?? parts.world)?.lightOn(pose.position);
      if (one && leg.whirlpool) shineOfCaps(one, map.capLightAt(leg.whirlpool, curr));
      const shine = one ? [one] : parts.system?.lightsOn(pose.position);
      rocks?.update(camera, pose, curr.rockHit, shine?.[0], rings.lamps, dt);
      const asks = leg.gates.some(isLight) ? map.asksOf(leg) : 0;
      ship.update(curr, pose, camera, time, dt, shine, asks);
      dressed?.reflect(scene, sky);
      parts.whirlpool.update((curr as Partial<momentum.Flight>).isMired === true, dt, time);
      haze.update(pose, camera, time, dt, ctx.quality.shake);
      hud.isLate = late;
      hud.landing = landing;
      hud.ringAim = aim;
      hud.held = held;
      hud.groove = groove;
      hud.throwAhead = throwAhead;
      hud.hasPushMark = hasPushMark;
      hud.isPlain = isPlain;
      hud.pick = pick;
      hud.isPaying = parts.sling.isPaying;
      hud.handle(events, curr, dt, leg);
      hud.draw(leg, curr, pose, camera, time, lock, ahead, approach, dt);
    },

    enter(from) {
      this.jump();
      join = new Join(from);
      entered = 0;
    },

    jump() {
      join = null;
      chase.reset();
      sight.reset();
      sawAt = undefined;
      parts?.trail.clear();
      dressed?.wake.clear();
      parts?.hud.dial.reset();
      parts?.fx.clear();
      ghosts.reset();
      haze.clear();
      ahead.clear();
      approach.clear();
      parts?.keel.settle();
      parts?.sling.clear();
      parts?.rocks?.clear();
      parts?.hold.clear();
      parts?.shell.settle();
      parts?.shutter.settle();
      parts?.ship.settle();
      lock = skyW = landing = aim = held = groove = throwAhead = told = null;
    },

    bodies() {
      const { star, body, world } = parts ?? {};
      const gate = newGate?.object.visible ? newGate : null;
      return [star, body, world?.isHole ? null : world, gate].filter((b) => !!b);
    },
    buoysPassed: () => parts?.rings.passed ?? 0,
    buoyStep: () => parts?.rings.last ?? 0,
    buoySide: () => parts?.rings.side(camera) ?? 0,
    setDriftWarning(on) {
      late = on;
    },
    setAhead: (taken) => ahead.set(taken),
    setApproach(state) {
      told = state;
    },
    setAim(next) {
      aim = next;
    },
    setHeld(next) {
      held = next;
    },
    setGroove(next) {
      groove = next;
    },
    setThrow(next) {
      throwAhead = next;
    },
    flung: (by) => parts?.hud.flung(by),
    setShips(ships) {
      others = ships;
    },
    setCamera(next) {
      mode = next;
    },
    setLanding(next) {
      landing = next;
    },
    setLock(ring) {
      asked = ring;
    },
    look: (x, y) => chase.setLook(x, y),
    setCameraValues(values) {
      Object.assign(chase.values, values);
    },
    setRoofRules(rules) {
      Object.assign(chase.roof, rules);
    },
    setFreeLooks(looks) {
      chase.freeLooks = looks;
    },
    setWheels(on) {
      hasWheels = on;
      parts?.ship.setWheels(on);
    },
    setHull(build) {
      dressed?.dispose();
      dressed = build && new DressedHull(build, ctx.renderer, isPlain ? heat : undefined);
      dressed?.setStyle(engineStyle);
      putOn();
    },
    setEngines(style) {
      engineStyle = style;
      dressed?.setStyle(style);
    },
    setGate(build) {
      newGate?.dispose();
      newGate = build && new NewGate(ctx, build(ctx));
      putGate();
    },
    setGuide(on) {
      hasGuide = on;
    },
    setWorldIsDown(on) {
      worldIsDown = on;
    },
    setPushMark(on) {
      hasPushMark = on;
    },
    setPlain(on) {
      isPlain = on;
      camera.far = on ? TUNING.farPlain : TUNING.far;
    },
    setWatch(at) {
      if (at && watched) chase.swing('ring');
      watched = at && new Vector3(at.x, at.y, -at.z);
      chase.lookAhead();
    },
    setPick(what) {
      pick = what;
    },
    setLookStays(on) {
      chase.lookStays = on;
      chase.lookAhead();
    },
    setHeat(next, burnt) {
      heat.uHeat.value = next;
      if (burnt && !isBurnt) parts?.fx.burnUp(pose);
      isBurnt = burnt;
    },
    setEdgeRush(on) {
      edgeRush = on;
    },
    cameraAxes: () => chase.axes(),
    rockAhead: () => parts?.hud.threatName ?? null,
    things() {
      if (!parts) return [];
      const { rocks, motes, mist, gas, ringDust, hulls, giants, rings, sparks, world } = parts;
      const { system, whirlpool } = parts;
      // They go on being drawn from places where the flight's own camera never was.
      rocks?.seenBy(camera);
      const all = [
        rocks,
        motes,
        mist,
        gas,
        ringDust,
        whirlpool,
        hulls,
        giants,
        rings,
        sparks,
        system,
      ];
      return [...all, world?.isHole ? world : null].flatMap((thing) => thing?.object ?? []);
    },
    arriving() {
      const star = parts?.star;
      return [...this.things(), ...(star ? [star.object] : [])];
    },
    faceStars(eyeAt, time, dt) {
      parts?.star?.update(eyeAt, time, dt);
      parts?.system?.update(eyeAt, 0, dt);
      parts?.rocks?.seenBy(eyeAt);
    },
    marks: () => (parts ? [parts.marks.object, parts.own.object] : []),
    fadeMarks(left) {
      for (const marks of [parts?.marks, parts?.own]) marks?.keepClear(0, 0, TUNING.screen, left);
    },
    prepare(frame) {
      for (const layer of parts?.layers ?? []) layer.prepare?.(frame);
      parts?.banks.prepare();
      parts?.rocks?.prepare();
      parts?.world?.prepare(parts.layers, camera);
      parts?.system?.prepare(parts.layers, camera);
    },
    resize(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    contextRestored() {
      for (const layer of parts?.layers ?? []) layer.contextRestored?.();
      parts?.banks.contextRestored();
      parts?.rocks?.contextRestored();
    },
    dispose() {
      loads++;
      unload();
      dressed?.dispose();
      haze.clear();
      newGate?.dispose();
      labels.dispose();
      ghosts.dispose();
    },
  };
}

/** The game's renderer with the momentum flight in place of today's. Call `game.render(frame)`. */
export async function openFlight(
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  renderer?: WebGLRenderer,
) {
  // The renderer only ever calls the scene part. The page calls the rest, with its own types.
  registerCruiseView((host) => createFlightView(host) as unknown as CruiseSceneView);
  await signFont();
  const game = createRenderer(renderer ? { renderer, dynamicResolution: false } : {});
  await game.init(canvas, quality);
  game.setMode('cruise');
  return {
    game,
    view: game.cruise as unknown as FlightView,
    /** Smoothed time between frames, ms. */
    frameMs: () => 1000 / Math.max(1, game.stats().fps),
  };
}
