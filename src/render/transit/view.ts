import { Scene, Vector3 } from 'three';
import type { FrameInfo, GameEvent, ReleasePreview, SystemSpec, TransitState } from '@/contracts';
import { C_SU } from '@/contracts';
import { roughStarColor } from '../bodies/placeholder';
import { createBodyView } from '../bodies/registry';
import { PALETTES } from '../core/palettes';
import type { BodyView, BodyViewFrame, LightInfo } from '../core/types';
import type { TransitSceneView, ViewHost } from '../core/views';
import { createShip, type ShipView, type ShipVisualState } from '../ship';
import { type CameraFollow, TransitCamera } from './camera';
import { TransitEffects } from './effects';
import { createTransitLayers, LAYER_Z, type TransitLayer } from './layers';
import { TransitMarks } from './marks';
import { type Backdrop, createStageBackdrop } from './parts';
import { StageFrame } from './stage';

const TUNING = {
  maxLights: 4,
  /** Kelvin equivalents for light that does not come from a normal star. */
  neutronTemp: 25000,
  /** Distant starlight from the coreward side, so planets of a dark system still show their shape. */
  starlight: { x: 0, y: 4000, z: 1500, tempK: 7500, intensity: 0.45 },
  defaultHeightPx: 1080,
};

interface Stage {
  spec: SystemSpec;
  frame: StageFrame;
  bodies: BodyView[];
  lights: LightInfo[];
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
      color: roughStarColor(tempK),
      intensity,
      radius,
    })),
  };
}

export function createTransitView(host: ViewHost): TransitSceneView {
  const { ctx } = host;
  const scene = new Scene();
  const rig = new TransitCamera(C_SU);
  const marks = new TransitMarks(ctx.shared.uTime);
  scene.add(marks.object);
  let stage: Stage | null = null;
  let heightPx = TUNING.defaultHeightPx;
  rig.resize(host.aspect);

  const heading = new Vector3();
  const tetherDir = new Vector3();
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
  const held = { x: 0, y: 0, vx: 0, vy: 0, ring: 0, id: 0 };
  const follow: CameraFollow = { x: 0, y: 0, vx: 0, vy: 0, tether: null };
  const bodyFrame = {
    time: 0,
    dt: 0,
    lights: [] as readonly LightInfo[],
    camera: rig.camera,
    modeBlend: 0,
  } satisfies BodyViewFrame;

  const unload = () => {
    if (!stage) return;
    for (const b of stage.bodies) {
      b.object.removeFromParent();
      b.dispose();
    }
    for (const l of stage.layers) {
      l.object.removeFromParent();
      l.dispose();
    }
    stage.backdrop.object.removeFromParent();
    stage.backdrop.dispose();
    stage.ship.object.removeFromParent();
    stage.ship.dispose();
    stage = null;
  };

  const moveCamera = (f: StageFrame, curr: TransitState, info: FrameInfo) => {
    follow.x = f.ship.x;
    follow.y = f.ship.y;
    follow.vx = f.heading.x * f.beta;
    follow.vy = f.heading.y * f.beta;
    follow.tether = null;
    const body = f.spec.bodies[curr.tBody];
    if (f.tethered && body) {
      const at = f.bodies[body.id]!;
      held.x = at.x;
      held.y = at.y;
      held.vx = at.vx;
      held.vy = at.vy;
      held.ring = f.ringRadius(body, curr);
      held.id = body.id;
      follow.tether = held;
    }
    rig.update(follow, info.dt, info.time, ctx.quality.shake);
    f.setView(rig.viewHeight, heightPx);
  };

  const drawShip = ({ frame: f, ship, effects }: Stage, curr: TransitState) => {
    ship.object.position.set(f.ship.x, f.ship.y, LAYER_Z.ship);
    ship.object.visible = curr.outcome !== 'destroyed' && curr.outcome !== 'swallowed';
    heading.set(f.heading.x, f.heading.y, 0);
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
    ship.update(shipState, bodyFrame);
  };

  return {
    scene,
    camera: rig.camera,

    async load(spec: SystemSpec) {
      unload();
      host.post.lift.copy(PALETTES[spec.backdrop.palette][0]!);
      const bodies = spec.bodies.map((b) => createBodyView(b, ctx));
      const backdrop = createStageBackdrop(spec.backdrop, ctx);
      const ship = createShip(ctx);
      const layers = createTransitLayers(spec, ctx);
      const { lights, lightBodies } = collectLights(spec);
      backdrop.object.position.z = LAYER_Z.backdrop;
      scene.add(backdrop.object, ship.object);
      for (const { object } of [...bodies, ...layers]) scene.add(object);
      stage = {
        spec,
        frame: new StageFrame(spec),
        bodies,
        lights,
        lightBodies,
        backdrop,
        ship,
        layers,
        effects: new TransitEffects(),
      };
      rig.reset();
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
      const { frame: f, bodies, lights, lightBodies, backdrop, layers, effects } = stage;
      f.update(prev, curr, info.alpha);
      effects.handle(events, f, info.dt);
      rig.addShake(effects.shake);
      moveCamera(f, curr, info);
      backdrop.update(rig.camera.position, rig.viewHeight, info.time);

      lightBodies.forEach((id, i) => {
        const at = f.bodies[id];
        if (at) lights[i]!.position.set(at.x, at.y, LAYER_Z.bodies);
      });
      bodyFrame.time = info.time;
      bodyFrame.dt = info.dt;
      bodyFrame.lights = lights;
      bodyFrame.modeBlend = host.modeBlend;
      for (let i = 0; i < bodies.length; i++) {
        const at = f.bodies[i]!;
        bodies[i]!.object.position.set(at.x, at.y, LAYER_Z.bodies);
        bodies[i]!.update(bodyFrame, at.radius);
      }
      drawShip(stage, curr);
      for (const layer of layers) layer.update(prev, curr, info, events);

      marks.begin(f);
      marks.draw(f, curr, info.time, preview, path, pathCount);
      effects.draw(marks, f, ctx.quality.reducedFlashing);
      marks.end();
    },

    resize(aspect: number, height: number) {
      heightPx = height;
      rig.resize(aspect);
    },

    dispose() {
      unload();
      marks.dispose();
    },
  };
}
