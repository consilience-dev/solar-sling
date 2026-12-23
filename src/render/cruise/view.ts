import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { CruiseState, FrameInfo, GameEvent, LegSpec } from '@/contracts';
import { PALETTES } from '../core/palettes';
import type { CruiseSceneView, ViewHost } from '../core/views';
import { installRelativityLUTs, setRelativity } from '../relativity/uniforms';
import { ChaseCamera } from './camera';
import { type CruiseBuiltin, type CruiseLayer, createCruiseLayers } from './layers';
import { Marks } from './marks';
import { type CruiseFxEvent, type Mastery, readMastery } from './mastery';
import { CruiseMotes } from './motes';
import { Navigation } from './nav';
import { createPose, interpolatePose } from './pose';
import { ShipRig } from './rig';
import { CruiseSky } from './sky';
import { CruiseStars } from './stars';

const TUNING = {
  near: 0.5,
  far: 60_000,
  punch: { boost: 9, dodge: 6 },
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
  const lift: [Color, Color] = [new Color(), new Color()];
  let parts: {
    layers: CruiseLayer[];
    sky: CruiseSky | null;
    stars: CruiseStars | null;
    motes: CruiseMotes;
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
    parts.motes.dispose();
    parts.ship.dispose();
    parts.marks.dispose();
    parts = null;
    scene.clear();
  };

  const react = (events: readonly CruiseFxEvent[]) => {
    if (!parts) return;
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
      const layers = createCruiseLayers(leg, ctx);
      const taken = new Set<CruiseBuiltin>(layers.flatMap((l) => l.replaces ?? []));
      const marks = new Marks(ctx);
      const nav = new Navigation(marks);
      nav.load(leg);
      parts = {
        layers,
        sky: taken.has('sky') ? null : new CruiseSky(ctx, leg.backdrop),
        stars: taken.has('stars') ? null : new CruiseStars(ctx, leg.backdrop),
        motes: new CruiseMotes(ctx, leg.seed),
        ship: new ShipRig(ctx),
        marks,
        nav,
      };
      if (parts.sky) scene.add(parts.sky.object);
      if (parts.stars) scene.add(parts.stars.object);
      for (const layer of layers) scene.add(layer.object);
      scene.add(parts.motes.object, parts.ship.object, marks.object);
      lift[0].copy(PALETTES[leg.backdrop.paletteFrom][0]!);
      lift[1].copy(PALETTES[leg.backdrop.paletteTo][0]!);
      chase.reset();
    },

    update(prev: CruiseState, curr: CruiseState, frame: FrameInfo, events: readonly GameEvent[]) {
      if (!parts) return;
      interpolatePose(prev, curr, frame.alpha, pose);
      readMastery(curr, mastery);
      react(events as readonly CruiseFxEvent[]);

      parts.nav.targetPosition(curr, target);
      chase.update(pose, targetCam ? target : null, frame.dt, frame.time, ctx.quality.shake);
      setRelativity(
        ctx.shared,
        velocity.copy(pose.heading).multiplyScalar(pose.beta),
        camera.position,
        ctx.quality.exactBeaming,
      );
      post.aberration = pose.beta;
      post.lift.lerpColors(lift[0], lift[1], pose.progress);

      parts.sky?.update(pose.progress);
      parts.stars?.update();
      parts.motes.update(pose, curr.balance.cruise.speedFloor, camera);
      for (const layer of parts.layers) layer.update(prev, curr, frame, events);
      parts.ship.update(curr, pose, camera, frame.time, frame.dt);
      parts.nav.draw(curr, pose, mastery, camera, frame.time, frame.dt);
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
