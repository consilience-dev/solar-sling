import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
import { C_CU, type CruiseState, type FrameInfo, type GameEvent, type LegSpec } from '@/contracts';
import { PALETTES } from '../core/palettes';
import type { CruiseSceneView, ViewHost } from '../core/views';
import { installRelativityLUTs, setRelativity } from '../relativity/uniforms';
import { ChaseCamera } from './camera';
import { CruiseClouds } from './clouds';
import { CruiseEffects } from './effects';
import { LandmarkLights } from './landmarks';
import { type CruiseBuiltin, type CruiseLayer, createCruiseLayers } from './layers';
import { Marks } from './marks';
import { type Mastery, readMastery } from './mastery';
import { CruiseMotes } from './motes';
import { Navigation } from './nav';
import { createPose, interpolatePose } from './pose';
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

  const unload = () => {
    if (!parts) return;
    for (const layer of parts.layers) {
      layer.object.removeFromParent();
      layer.dispose();
    }
    parts.sky?.dispose();
    parts.stars?.dispose();
    parts.clouds?.dispose();
    for (const part of [parts.motes, parts.rogues, parts.solids, parts.effects]) part.dispose();
    parts.sparks.dispose();
    parts.ship.dispose();
    parts.marks.dispose();
    parts = null;
    scene.clear();
  };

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
      if (!ctx.shared.uBlackbodyLUT.value || !ctx.shared.uSpectrumLUT.value)
        installRelativityLUTs(ctx.shared);
      const layers = createCruiseLayers(leg, ctx, camera);
      const taken = new Set<CruiseBuiltin>(layers.flatMap((l) => l.replaces ?? []));
      const marks = new Marks(ctx);
      const nav = new Navigation(marks);
      nav.load(leg);
      const sparks = new Sparks(ctx);
      const solids = new CruiseSolids(ctx, leg);
      parts = {
        layers,
        sky: taken.has('sky') ? null : new CruiseSky(ctx, leg.backdrop),
        stars: taken.has('stars') ? null : new CruiseStars(ctx, leg.backdrop),
        motes: new CruiseMotes(ctx, leg.seed),
        clouds: taken.has('clouds') ? null : new CruiseClouds(ctx, leg),
        rogues: new CruiseRogues(ctx, leg),
        solids,
        sparks,
        effects: new CruiseEffects(ctx, sparks, solids, leg.seed),
        landmarks: new LandmarkLights(leg),
        ship: new ShipRig(ctx),
        marks,
        nav,
      };
      if (parts.sky) scene.add(parts.sky.object);
      if (parts.stars) scene.add(parts.stars.object);
      for (const layer of layers) scene.add(layer.object);
      if (parts.clouds) scene.add(parts.clouds.object);
      scene.add(parts.rogues.object, parts.solids.object, sparks.object);
      scene.add(parts.effects.vignette);
      scene.add(parts.motes.object, parts.ship.object, marks.object);
      lift[0].copy(PALETTES[leg.backdrop.paletteFrom][0]!);
      lift[1].copy(PALETTES[leg.backdrop.paletteTo][0]!);
      chase.reset();
      pace = 1;
    },

    update(prev: CruiseState, curr: CruiseState, frame: FrameInfo, events: readonly GameEvent[]) {
      if (!parts) return;
      interpolatePose(prev, curr, frame.alpha, pose);
      readMastery(curr, mastery);
      react(events, curr);

      const { speedFloor, steerRate, steerMassK } = curr.balance.cruise;
      const simSpeed = C_CU * (speedFloor + (1 - speedFloor) * pose.beta);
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
      parts.clouds?.update(pose, camera);
      parts.rogues.update(camera, pose.heading, ctx.shared.uRelBeta.value, pose.t, time, dt);
      parts.solids.update(curr, pose, time, dt);
      parts.sparks.begin(pose.heading);
      parts.rogues.halos(parts.sparks, camera);
      parts.effects.update(curr, pose, mastery, camera, speed, dt);
      parts.landmarks.draw(parts.sparks, pose, camera, time);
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
      installRelativityLUTs(ctx.shared);
      parts?.sky?.bake();
      for (const layer of parts?.layers ?? []) layer.contextRestored?.();
    },

    dispose: unload,
  };
}
