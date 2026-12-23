import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { CruiseState, FrameInfo, GameEvent, LegSpec } from '@/contracts';
import { PALETTES } from '../core/palettes';
import { type CruiseSceneView, loadInParts, type Parts, type ViewHost } from '../core/views';
import { installRelativityLUTs, setRelativity } from '../relativity/uniforms';
import { ChaseCamera } from './camera';
import { CruiseClouds } from './clouds';
import { CruiseEffects } from './effects';
import { LandmarkLights } from './landmarks';
import { type CruiseBuiltin, type CruiseLayer, cruiseLayerMakers } from './layers';
import { Marks } from './marks';
import { type Mastery, readMastery } from './mastery';
import { CruiseMotes } from './motes';
import { Navigation } from './nav';
import { createPose, interpolatePose, simSpeedOf } from './pose';
import { ShipRig } from './rig';
import { CruiseRogues } from './rogues';
import { CruiseSky } from './sky';
import { CruiseSolids } from './solids';
import { Sparks } from './sparks';
import { CruiseStars } from './stars';

const TUNING = {
  near: 0.5,
  far: 60_000,
  punch: { boost: 11, dodge: 7 },
  /** The app runs the sim faster as the ship speeds up. Limits and easing of the measured rate. */
  maxPace: 4,
  /** Bloom at rest and near light speed, where the crowd of stars ahead would melt into white. */
  bloom: { rest: 1, fast: 0.45, fullW: 2.5 },
  paceRate: 5,
  jolt: { damage: 1, bumper: 0.6 },
};

export interface CruiseGameView extends CruiseSceneView {
  /** Keep the chosen destination centred instead of looking along the velocity. View state only. */
  setTargetCam(on: boolean): void;
}

/** The 3D flight between systems, as the crew would really see it. */
export function createCruiseView(host: ViewHost): CruiseGameView {
  const { ctx, post } = host;
  const scene = new Scene();
  const camera = new PerspectiveCamera(70, host.aspect, TUNING.near, TUNING.far);
  const chase = new ChaseCamera(camera);
  const pose = createPose();
  const mastery: Mastery = { dodgeReady: 1, dodging: false, flow: false };
  const velocity = new Vector3();
  const target = new Vector3();
  const dash = new Vector3();
  const lastPosition = new Vector3();
  const step = new Vector3();
  /** Sim seconds per real second, measured from the movement on screen. */
  let pace = 1;
  const lift: [Color, Color] = [new Color(), new Color()];
  let parts: {
    layers: CruiseLayer[];
    sky: CruiseSky | null;
    stars: CruiseStars | null;
    motes: CruiseMotes;
    clouds: CruiseClouds | null;
    rogues: CruiseRogues;
    solids: CruiseSolids;
    sparks: Sparks;
    effects: CruiseEffects;
    landmarks: LandmarkLights;
    ship: ShipRig;
    marks: Marks;
    nav: Navigation;
  } | null = null;
  let targetCam = false;
  post.autoExposure = 1;

  /** What was made for the flight so far, also while it is still loading. */
  const made: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(part: T): T => {
    made.push(part);
    return part;
  };
  let loading: Parts | null = null;

  const unload = () => {
    loading?.return();
    loading = null;
    for (const layer of parts?.layers ?? []) layer.object.removeFromParent();
    for (const part of made.splice(0)) part.dispose();
    parts = null;
    scene.clear();
  };

  function* assemble(leg: LegSpec): Parts {
    if (!ctx.shared.uBlackbodyLUT.value || !ctx.shared.uSpectrumLUT.value)
      installRelativityLUTs(ctx.shared);
    const layers: CruiseLayer[] = [];
    for (const make of cruiseLayerMakers(leg, ctx, camera)) {
      layers.push(keep(make()));
      // Layers paint skies and clouds while they are made.
      yield 'frame';
    }
    const taken = new Set<CruiseBuiltin>(layers.flatMap((l) => l.replaces ?? []));
    const marks = keep(new Marks(ctx));
    const nav = new Navigation(marks);
    nav.load(leg);
    const sparks = keep(new Sparks(ctx));
    yield;
    const solids = keep(new CruiseSolids(ctx, leg));
    yield;
    const sky = taken.has('sky') ? null : keep(new CruiseSky(ctx, leg.backdrop));
    const stars = taken.has('stars') ? null : keep(new CruiseStars(ctx, leg.backdrop));
    const motes = keep(new CruiseMotes(ctx, leg.seed));
    yield;
    const clouds = taken.has('clouds') ? null : keep(new CruiseClouds(ctx, leg));
    yield;
    const rogues = keep(new CruiseRogues(ctx, leg));
    yield;
    const effects = keep(new CruiseEffects(ctx, sparks, solids, leg.seed));
    const ship = keep(new ShipRig(ctx));
    if (sky) scene.add(sky.object);
    if (stars) scene.add(stars.object);
    for (const layer of layers) scene.add(layer.object);
    if (clouds) scene.add(clouds.object);
    scene.add(rogues.object, solids.object, sparks.object);
    scene.add(effects.vignette);
    scene.add(motes.object, ship.object, marks.object);
    lift[0].copy(PALETTES[leg.backdrop.paletteFrom][0]!);
    lift[1].copy(PALETTES[leg.backdrop.paletteTo][0]!);
    chase.reset();
    pace = 1;
    parts = {
      layers,
      sky,
      stars,
      motes,
      clouds,
      rogues,
      solids,
      sparks,
      effects,
      landmarks: new LandmarkLights(leg),
      ship,
      marks,
      nav,
    };
  }

  const react = (events: readonly GameEvent[], s: CruiseState) => {
    if (!parts) return;
    parts.effects.handle(events, s, pose);
    parts.nav.handle(events);
    for (const e of events) {
      switch (e.type) {
        case 'boost':
          chase.punch(TUNING.punch.boost);
          parts.ship.startBoost();
          break;
        case 'dodge':
          chase.punch(TUNING.punch.dodge);
          parts.ship.startFlip(dash.set(e.x, e.y, -e.z), pose.heading);
          break;
        case 'damage':
          chase.jolt(TUNING.jolt.damage);
          break;
        case 'bumper':
          chase.jolt(TUNING.jolt.bumper);
          break;
      }
    }
  };

  return {
    scene,
    camera,

    async load(leg: LegSpec) {
      unload();
      const job = assemble(leg);
      loading = job;
      await loadInParts(job, host.nextFrame, () => loading === job);
    },

    update(prev: CruiseState, curr: CruiseState, frame: FrameInfo, events: readonly GameEvent[]) {
      if (!parts) return;
      interpolatePose(prev, curr, frame.alpha, pose);
      readMastery(curr, mastery);
      react(events, curr);

      const { steerRate, steerMassK } = curr.balance.cruise;
      const simSpeed = simSpeedOf(curr, pose.beta);
      if (frame.dt > 0) {
        const seen = step.subVectors(pose.position, lastPosition).dot(pose.heading) / frame.dt;
        const want = Math.min(TUNING.maxPace, Math.max(1, seen / simSpeed));
        pace += (want - pace) * (1 - Math.exp(-TUNING.paceRate * frame.dt));
      }
      lastPosition.copy(pose.position);
      const speed = simSpeed * pace;
      const fullTurn = (steerRate * curr.stats.steerRateMul * pace) / (1 + steerMassK * pose.w);
      chase.fullTurn = fullTurn;
      parts.ship.fullTurn = fullTurn;
      parts.nav.targetPosition(curr, target);
      chase.update(pose, targetCam ? target : null, frame.dt, frame.time, ctx.quality.shake);
      setRelativity(
        ctx.shared,
        velocity.copy(pose.heading).multiplyScalar(pose.beta),
        camera.position,
        ctx.quality.exactBeaming,
      );
      post.aberration = pose.beta;
      const { rest, fast, fullW } = TUNING.bloom;
      post.bloom = rest + (fast - rest) * Math.min(1, pose.w / fullW);
      post.lift.lerpColors(lift[0], lift[1], pose.progress);

      parts.sky?.update(pose.progress);
      parts.stars?.update();
      parts.motes.update(pose, speed, camera);
      const { time, dt } = frame;
      parts.clouds?.update(pose, camera, speed);
      parts.rogues.update(camera, pose, ctx.shared.uRelBeta.value, speed, time, dt);
      parts.solids.update(curr, pose, time, dt);
      parts.sparks.begin(pose.heading);
      parts.rogues.halos(parts.sparks, camera);
      parts.effects.update(curr, pose, mastery, camera, speed, dt);
      parts.landmarks.draw(parts.sparks, pose, camera, speed, time);
      parts.sparks.end();
      parts.ship.showTrail(parts.effects.flow < 0.5);
      for (const layer of parts.layers) layer.update(prev, curr, frame, events);
      parts.ship.update(curr, pose, camera, time, dt);
      parts.nav.draw(curr, pose, mastery, camera, speed, time, dt);
    },

    prepare(frame: FrameInfo) {
      for (const layer of parts?.layers ?? []) layer.prepare?.(frame);
    },

    resize(aspect: number) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },

    setTargetCam(on: boolean) {
      targetCam = on;
    },

    contextRestored() {
      parts?.sky?.bake();
      for (const layer of parts?.layers ?? []) layer.contextRestored?.();
    },

    dispose: unload,
  };
}
