import { type Camera, type Object3D, Scene, Vector3 } from 'three';
import type { FrameInfo, GameEvent, ReleasePreview, SystemSpec, TransitState } from '@/contracts';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts';
import { clamp } from '@/core/dmath';

import { createPlanetView } from '../bodies/planet';
import { createBodyView, registerBodyView } from '../bodies/registry';
import { createStarView, starTint } from '../bodies/star';
import { PALETTES } from '../core/palettes';
import type { BodyView, BodyViewFrame, LightInfo } from '../core/types';
import { loadInParts, type Parts, type TransitSceneView, type ViewHost } from '../core/views';
import { createShip, type ShipView, type ShipVisualState } from '../ship';
import { type Backdrop, createUnpaintedBackdrop } from './backdrop';
import { type CameraFollow, TransitCamera } from './camera';
import { TransitEffects } from './effects';
import { createTransitLayers, LAYER_Z, type TransitLayer } from './layers';
import { TransitMarks } from './marks';
import { SpinPower } from './power';
import { createShipShade } from './shipShade';
import { StageFrame } from './stage';

const TUNING = {
  maxLights: 4,
  /** Kelvin equivalents for light that does not come from a normal star. */
  neutronTemp: 25000,
  /** Distant starlight from the coreward side, so planets of a dark system still show their shape. */
  starlight: { x: 0, y: 4000, z: 1500, tempK: 7500, intensity: 0.45 },
  /** Extra sunlight on planets only, so their day side holds up against a bright sky. */
  daylight: 2.3,
  defaultHeightPx: 1080,
  /** The saucer is drawn at least this wide on a 1080 line screen. Its collision size stays the same. */
  shipMinPx: 42,
  /** Radius of the dark pool under the ship, in drawn ship widths. */
  shadeSize: 1.5,
  /** Slightly under neutral, so the painted sky stays behind the gameplay marks. */
  exposure: 0.8,
  /** The dock is drawn at least this tall, as a share of the view height. */
  dockShare: 0.06,
  shipWidthSu: 2 * SHIP_RADIUS_SU,
  /** Longest step taken in one frame, s. */
  maxDt: 0.1,
  /** Sim seconds between two frames that count as a cut instead of motion. */
  skipped: 0.6,
  /** Effects run on the game clock, but never faster than this against the wall clock, so they can be seen. */
  effectRate: 2,
};

registerBodyView('star', createStarView);
registerBodyView('planet', createPlanetView);

/** A pulsar's view. Its look has to turn with the beam hazard that hits the player. */
type SpinningView = BodyView & { setSpin(angle: number): void };
const canSpin = (view: BodyView | undefined): view is SpinningView =>
  view !== undefined && 'setSpin' in view;

/**
 * Takes the picture over from the map camera, for transitions and cinematic cameras.
 * The view keeps flying its own camera underneath, so handing back is seamless.
 */
export interface StageViewer {
  /** Bodies and the ship are drawn for this camera instead of the map camera. */
  camera: Camera;
  /** 0 = lit like the map, 1 = lit like the flight. */
  modeBlend: number;
  /** Opacity of the dark pool under the ship, 0..1. */
  shade: number;
  /** What the painted sky takes for the map camera, which moves it on screen. */
  backdrop: { x: number; y: number; viewHeight: number };
  ship: {
    visible: boolean;
    position: Vector3;
    heading: Vector3;
    scale: number;
    /** 0 = tilted toward the map camera, 1 = level with the map plane. */
    level: number;
    beta: number;
    /** A light that belongs to no body, and its share of the light on the ship, 0..1. */
    light: LightInfo | null;
    lightShare: number;
  };
}
export type StageView = TransitSceneView & {
  /** null returns the picture to the map camera. */
  setViewer(viewer: StageViewer | null): void;
};

interface Stage {
  spec: SystemSpec;
  frame: StageFrame;
  bodies: BodyView[];
  /** Bodies with a beam hazard. Beam 0 points at phase0 + angVel * t. */
  spinners: Array<{ view: SpinningView; phase0: number; angVel: number }>;
  lights: LightInfo[];
  /** The same lights at `daylight` strength. They share their positions with `lights`. */
  planetLights: LightInfo[];
  /** Body each light sits on, -1 for the distant starlight. */
  lightBodies: number[];
  backdrop: Backdrop;
  ship: ShipView;
  layers: TransitLayer[];
  effects: TransitEffects;
}

function collectLights(spec: SystemSpec): Pick<Stage, 'lights' | 'lightBodies'> {
  const found: Array<{ id: number; tempK: number; intensity: number; radius: number }> = [];
  for (const { id, visual, radius } of spec.bodies) {
    if (visual.type === 'star') {
      const intensity = visual.lumClass === 'brownDwarf' ? 0.3 : 1;
      found.push({ id, tempK: visual.tempK, intensity, radius });
    } else if (visual.type === 'neutronStar') {
      found.push({ id, tempK: TUNING.neutronTemp, intensity: 0.8, radius });
    } else if (visual.type === 'blackHole' && visual.disk) {
      found.push({ id, tempK: visual.disk.tempK, intensity: 0.9, radius: visual.disk.outer });
    }
  }
  found.sort((a, b) => b.intensity - a.intensity || b.radius - a.radius);
  found.length = Math.min(found.length, TUNING.maxLights);
  if (found.length === 0) {
    const { tempK, intensity } = TUNING.starlight;
    found.push({ id: -1, tempK, intensity, radius: 1 });
  }
  const { x, y, z } = TUNING.starlight;
  return {
    lightBodies: found.map((l) => l.id),
    lights: found.map(({ tempK, intensity, radius }) => ({
      position: new Vector3(x, y, z),
      color: starTint(tempK),
      intensity,
      radius,
    })),
  };
}

/** The ship shader takes three lights, so the extra one replaces the third body. */
function shipLights(
  lights: readonly LightInfo[],
  { light, lightShare }: StageViewer['ship'],
): readonly LightInfo[] {
  if (!light || lightShare <= 0) return lights;
  const own = lights.slice(0, 2).map((l) => ({ ...l, intensity: l.intensity * (1 - lightShare) }));
  return [...own, { ...light, intensity: light.intensity * lightShare }];
}

export function createTransitView(host: ViewHost): StageView {
  const { ctx } = host;
  const scene = new Scene();
  const rig = new TransitCamera(C_SU);
  const marks = new TransitMarks(ctx.shared.uTime);
  const shade = createShipShade();
  shade.position.z = LAYER_Z.shade;
  shade.visible = false;
  scene.add(marks.object, shade);
  host.post.exposure = TUNING.exposure;
  let stage: Stage | null = null;
  const power = new SpinPower();
  let lastT = Number.NaN;
  let heightPx = TUNING.defaultHeightPx;
  rig.resize(host.aspect);
  let viewer: StageViewer | null = null;

  const heading = new Vector3();
  const tetherDir = new Vector3();
  const paintingAt = new Vector3();
  const shipState: ShipVisualState = {
    beta: 0,
    w: 0,
    heading,
    steer: 0,
    boosting: false,
    tethered: false,
    tetherDir: null,
    heat: 0,
    invuln: false,
    hullFraction: 1,
    mode: 'transit',
  };
  const nextRing = { x: 0, y: 0, ring: 0 };
  const held: NonNullable<CameraFollow['tether']> = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    ring: 0,
    id: 0,
    beta: 0,
  };
  const follow: CameraFollow = { x: 0, y: 0, vx: 0, vy: 0, next: null, tether: null };
  const bodyFrame: BodyViewFrame = {
    time: 0,
    dt: 0,
    lights: [],
    camera: rig.camera,
    modeBlend: 0,
  };

  /** What was made for the stage so far, also while it is still loading. */
  const made: Array<{ object: Object3D; dispose(): void }> = [];
  let loading: Parts | null = null;

  const unload = () => {
    loading?.return();
    loading = null;
    for (const part of made.splice(0)) {
      part.object.removeFromParent();
      part.dispose();
    }
    stage = null;
  };

  const moveCamera = (f: StageFrame, curr: TransitState, info: FrameInfo, simDt: number) => {
    follow.x = f.ship.x;
    follow.y = f.ship.y;
    follow.vx = f.heading.x * f.beta;
    follow.vy = f.heading.y * f.beta;
    follow.tether = null;
    const goal = f.spec.bodies[f.next];
    follow.next = goal ? nextRing : null;
    if (goal) {
      nextRing.x = f.bodies[f.next]!.x;
      nextRing.y = f.bodies[f.next]!.y;
      nextRing.ring = f.ringRadius(goal, curr);
    }
    const body = f.spec.bodies[curr.tBody];
    if (f.tethered && body) {
      const at = f.bodies[body.id]!;
      held.x = at.x;
      held.y = at.y;
      held.vx = at.vx;
      held.vy = at.vy;
      held.ring = f.ringRadius(body, curr);
      held.id = body.id;
      held.beta = Math.tanh(curr.tWIn);
      follow.tether = held;
    }
    rig.update(follow, info.dt, info.time, ctx.quality.shake, simDt);
    f.setView(rig.viewHeight, heightPx);
    f.setCentre(rig.camera.position.x, rig.camera.position.y, rig.camera.right / rig.camera.top);
  };

  const drawShip = ({ frame: f, ship, effects }: Stage, curr: TransitState) => {
    ship.object.position.set(f.ship.x, f.ship.y, LAYER_Z.ship);
    ship.object.visible = curr.outcome !== 'destroyed' && curr.outcome !== 'swallowed';
    heading.set(f.heading.x, f.heading.y, 0);
    const scale = Math.max(1, f.px(TUNING.shipMinPx) / TUNING.shipWidthSu);
    shipState.scale = scale;
    f.shipRadius = (scale * TUNING.shipWidthSu) / 2;
    shade.position.set(f.ship.x, f.ship.y, LAYER_Z.shade);
    shade.scale.setScalar(scale * TUNING.shipWidthSu * TUNING.shadeSize);
    shade.visible = ship.object.visible;
    shipState.beta = f.beta;
    shipState.w = f.w;
    shipState.steer = f.steer;
    shipState.boosting = effects.boosting;
    shipState.tethered = f.tethered;
    shipState.tetherDir = null;
    const at = f.tethered ? f.bodies[curr.tBody] : undefined;
    if (at) shipState.tetherDir = tetherDir.set(at.x - f.ship.x, at.y - f.ship.y, 0).normalize();
    shipState.heat = curr.heat;
    shipState.invuln = curr.invuln > 0;
    shipState.hullFraction = curr.res.hull / Math.max(curr.stats.maxHull, 1);
    shipState.level = undefined;
    shade.material.uniforms.uStrength!.value = 1;
    if (!viewer) {
      ship.update(shipState, bodyFrame);
      return;
    }
    const { ship: pose } = viewer;
    ship.object.visible = pose.visible;
    ship.object.position.copy(pose.position);
    heading.copy(pose.heading);
    shipState.scale = pose.scale;
    shipState.level = pose.level;
    shipState.beta = pose.beta;
    shipState.w = Math.atanh(pose.beta);
    const under = pose.position.z - LAYER_Z.ship + LAYER_Z.shade;
    shade.position.set(pose.position.x, pose.position.y, under);
    shade.visible = pose.visible && viewer.shade > 0;
    shade.scale.setScalar(pose.scale * TUNING.shipWidthSu * TUNING.shadeSize);
    shade.material.uniforms.uStrength!.value = viewer.shade;
    ship.update(shipState, { ...bodyFrame, lights: shipLights(bodyFrame.lights, pose) });
  };

  const keep = <T extends (typeof made)[number]>(part: T): T => {
    made.push(part);
    return part;
  };

  function* assemble(spec: SystemSpec): Parts {
    host.post.lift.copy(PALETTES[spec.backdrop.palette][0]!);
    const bodies: BodyView[] = [];
    for (const b of spec.bodies) {
      bodies.push(keep(createBodyView(b, ctx)));
      yield;
    }
    const ship = keep(createShip(ctx));
    yield;
    const layers = createTransitLayers(spec, ctx).map(keep);
    yield;
    const backdrop = keep(createUnpaintedBackdrop(spec.backdrop, ctx));
    yield* backdrop.painting();
    const { lights, lightBodies } = collectLights(spec);
    backdrop.object.position.z = LAYER_Z.backdrop;
    scene.add(backdrop.object, ship.object);
    for (const { object } of [...bodies, ...layers]) scene.add(object);
    stage = {
      spec,
      frame: new StageFrame(spec),
      bodies,
      spinners: spec.hazards.flatMap((h) => {
        const view = h.kind === 'beam' ? bodies[h.body] : undefined;
        return h.kind === 'beam' && canSpin(view)
          ? [{ view, phase0: h.phase0, angVel: h.angVel }]
          : [];
      }),
      lights,
      planetLights: lights.map((l) => ({
        ...l,
        color: l.color.clone().multiplyScalar(TUNING.daylight),
      })),
      lightBodies,
      backdrop,
      ship,
      layers,
      effects: new TransitEffects(marks.wound),
    };
    rig.reset();
    power.reset();
    lastT = Number.NaN;
  }

  return {
    scene,
    camera: rig.camera,

    async load(spec: SystemSpec) {
      unload();
      const parts = assemble(spec);
      loading = parts;
      await loadInParts(parts, host.nextFrame, () => loading === parts);
    },

    update(
      prev: TransitState,
      curr: TransitState,
      info: FrameInfo,
      events: readonly GameEvent[],
      preview: ReleasePreview | null,
      path: Float32Array,
      pathCount: number,
    ) {
      if (!stage) return;
      const {
        frame: f,
        bodies,
        lights,
        planetLights,
        lightBodies,
        backdrop,
        layers,
        effects,
      } = stage;
      f.update(prev, curr, info.alpha);
      // The game clock runs up to several times faster than the wall clock, and stops when paused.
      const passed = Number.isNaN(lastT) ? info.dt : f.t - lastT;
      const simDt = clamp(passed, 0, TUNING.maxDt);
      // Nothing was drawn for a while (a hidden tab, a test that skips ahead): start on the ship.
      if (passed > TUNING.skipped) rig.reset();
      lastT = f.t;
      // After the last tick the sim stands still, but the crash or the docking still has to play out.
      const effectDt = curr.outcome ? info.dt : Math.min(simDt, TUNING.effectRate * info.dt);
      power.update(prev, curr, f, preview, curr.outcome ? info.dt : simDt);
      effects.handle(events, f, power, effectDt);
      rig.addShake(effects.shake);
      rig.punch(effects.punch * ctx.quality.shake);
      moveCamera(f, curr, info, simDt);
      if (viewer) {
        const { x, y, viewHeight } = viewer.backdrop;
        backdrop.update(paintingAt.set(x, y, 0), viewHeight, info.time);
      } else backdrop.update(rig.camera.position, rig.viewHeight, info.time);

      lightBodies.forEach((id, i) => {
        const at = f.bodies[id];
        if (at) lights[i]!.position.set(at.x, at.y, LAYER_Z.bodies);
      });
      bodyFrame.time = info.time;
      bodyFrame.dt = info.dt;
      bodyFrame.modeBlend = viewer?.modeBlend ?? host.modeBlend;
      for (const { view, phase0, angVel } of stage.spinners) view.setSpin(phase0 + angVel * f.t);
      bodyFrame.camera = viewer?.camera ?? rig.camera;
      for (let i = 0; i < bodies.length; i++) {
        const at = f.bodies[i]!;
        bodies[i]!.object.position.set(at.x, at.y, LAYER_Z.bodies);
        bodyFrame.lights = stage.spec.bodies[i]!.visual.type === 'planet' ? planetLights : lights;
        const docks = stage.spec.dock?.body === i;
        const least = docks ? 0.5 * TUNING.dockShare * f.viewHeight : 0;
        bodies[i]!.update(bodyFrame, Math.max(at.radius, least));
      }
      bodyFrame.lights = lights;
      bodyFrame.dt = curr.outcome ? info.dt : simDt;
      drawShip(stage, curr);
      for (const layer of layers) layer.update(prev, curr, info, events);

      marks.begin(f);
      marks.draw(f, curr, power, info.time, preview, path, pathCount);
      effects.draw(marks, f, ctx.quality.reducedFlashing);
      marks.end();
    },

    setViewer(next: StageViewer | null) {
      viewer = next;
    },

    resize(aspect: number, height: number) {
      heightPx = height;
      rig.resize(aspect);
    },

    dispose() {
      unload();
      marks.dispose();
      shade.geometry.dispose();
      shade.material.dispose();
    },
  };
}
