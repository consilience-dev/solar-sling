import { Scene, Vector3 } from 'three';
import type { FrameInfo, SystemSpec, TransitState } from '@/contracts';
import { SHIP_RADIUS_SU } from '@/contracts';
import { clamp } from '@/core/dmath';
import { createPlanetView } from '@/render/bodies/planet';
import { createBodyView, registerBodyView } from '@/render/bodies/registry';
import { createStarView, starTint } from '@/render/bodies/star';
import { PALETTES } from '@/render/core/palettes';
import type { BodyView, BodyViewFrame, LightInfo } from '@/render/core/types';
import type { TransitSceneView, ViewHost } from '@/render/core/views';
import { createShip, type ShipView, type ShipVisualState } from '@/render/ship';
import { type Backdrop, createBackdrop } from '@/render/transit/backdrop';
import '@/render/transit/hazards';
import { createTransitLayers, LAYER_Z, type TransitLayer } from '@/render/transit/layers';
import { SpinPower } from '@/render/transit/power';
import { createShipShade } from '@/render/transit/shipShade';
import { StageFrame } from '@/render/transit/stage';
import { SlingCamera, type Subject } from './camera';
import { SlingEffects } from './effects';
import { SlingMarks } from './marks';
import type { Cue, Picture } from './picture';

const TUNING = {
  maxLights: 4,
  /** Distant starlight, so planets of a dark system still show their shape. */
  starlight: { x: 0, y: 4000, z: 1500, tempK: 7500, intensity: 0.45 },
  daylight: 2.3,
  exposure: 0.78,
  /** Drawn width of the saucer on a 1080 line screen, at least. */
  shipMinPx: 58,
  shadeSize: 1.5,
  shipWidthSu: 2 * SHIP_RADIUS_SU,
  maxDt: 0.1,
  /** System seconds between two frames that count as a cut instead of motion. */
  skipped: 1.5,
  referencePx: 1080,
  /** Space the camera keeps around the middle of the gate, su. */
  gateRoom: 22,
};

/** The hazard layer's batch of fields. The prototype has none but the haze of its belts. */
const DUST = 'hazard-field';

registerBodyView('star', createStarView);
registerBodyView('planet', createPlanetView);

interface Loaded {
  spec: SystemSpec;
  frame: StageFrame;
  bodies: BodyView[];
  lights: LightInfo[];
  planetLights: LightInfo[];
  lightBodies: number[];
  backdrop: Backdrop;
  ship: ShipView;
  layers: TransitLayer[];
}

function collectLights(spec: SystemSpec): Pick<Loaded, 'lights' | 'lightBodies'> {
  const stars = spec.bodies.flatMap(({ id, visual, radius }) =>
    visual.type === 'star' ? [{ id, tempK: visual.tempK, intensity: 1, radius }] : [],
  );
  stars.length = Math.min(stars.length, TUNING.maxLights);
  const { x, y, z, tempK, intensity } = TUNING.starlight;
  if (stars.length === 0) stars.push({ id: -1, tempK, intensity, radius: 1 });
  return {
    lightBodies: stars.map((s) => s.id),
    lights: stars.map((s) => ({
      position: new Vector3(x, y, z),
      color: starTint(s.tempK),
      intensity: s.intensity,
      radius: s.radius,
    })),
  };
}

/** The slingshot stage by the new rules: the game's own planets, sky and ship with the prototype's marks. */
export class SlingScene implements TransitSceneView {
  readonly scene = new Scene();
  private readonly rig = new SlingCamera();
  private readonly marks: SlingMarks;
  private readonly effects = new SlingEffects();
  private readonly power = new SpinPower();
  private readonly shade = createShipShade();
  private loaded: Loaded | null = null;
  private heightPx = TUNING.referencePx;
  private aspect: number;
  private lastT = Number.NaN;
  private readonly heading = new Vector3();
  private readonly tetherDir = new Vector3();
  private readonly shipState: ShipVisualState;
  private readonly bodyFrame: BodyViewFrame;

  constructor(private readonly host: ViewHost) {
    this.marks = new SlingMarks(host.ctx.shared.uTime);
    this.aspect = host.aspect;
    this.rig.resize(host.aspect);
    host.post.exposure = TUNING.exposure;
    this.shade.position.z = LAYER_Z.shade;
    this.shade.visible = false;
    this.scene.add(this.marks.object, this.shade);
    this.bodyFrame = { time: 0, dt: 0, lights: [], camera: this.rig.camera, modeBlend: 0 };
    this.shipState = {
      beta: 0,
      w: 0,
      heading: this.heading,
      steer: 0,
      boosting: false,
      tethered: false,
      tetherDir: null,
      heat: 0,
      invuln: false,
      hullFraction: 1,
      mode: 'transit',
    };
  }

  get camera() {
    return this.rig.camera;
  }
  /** This instant as last drawn, or null before the first system. */
  get frame(): StageFrame | null {
    return this.loaded?.frame ?? null;
  }

  async load(spec: SystemSpec): Promise<void> {
    this.unload();
    const { ctx, post } = this.host;
    post.lift.copy(PALETTES[spec.backdrop.palette][0]!);
    const { lights, lightBodies } = collectLights(spec);
    const loaded: Loaded = {
      spec,
      frame: new StageFrame(spec),
      bodies: spec.bodies.map((b) => createBodyView(b, ctx)),
      lights,
      planetLights: lights.map((l) => ({
        ...l,
        color: l.color.clone().multiplyScalar(TUNING.daylight),
      })),
      lightBodies,
      backdrop: createBackdrop(spec.backdrop, ctx),
      ship: createShip(ctx),
      layers: createTransitLayers(spec, ctx),
    };
    loaded.backdrop.object.position.z = LAYER_Z.backdrop;
    // These rocks stand in the open. Dust along their whole orbit would show danger where there is none.
    for (const { object } of loaded.layers)
      object.traverse((part) => {
        if (part.name.startsWith(DUST)) part.visible = false;
      });
    this.scene.add(loaded.backdrop.object, loaded.ship.object);
    for (const { object } of [...loaded.bodies, ...loaded.layers]) this.scene.add(object);
    this.loaded = loaded;
    this.cut();
  }

  /** The next picture starts afresh: another system, or the same one again. */
  cut(): void {
    this.rig.reset();
    this.power.reset();
    this.effects.reset();
    this.lastT = Number.NaN;
  }

  private unload(): void {
    const { loaded } = this;
    if (!loaded) return;
    for (const part of [...loaded.bodies, ...loaded.layers, loaded.backdrop, loaded.ship]) {
      part.object.removeFromParent();
      part.dispose();
    }
    this.loaded = null;
  }

  /** The contract's update has no place for the prototype's state. The page calls `show`. */
  update(): void {}

  show(
    prev: TransitState,
    curr: TransitState,
    picture: Picture,
    cues: readonly Cue[],
    info: FrameInfo,
    /** Seconds for the camera, which still moves while the world stands. */
    viewDt = info.dt,
  ): void {
    const { loaded, bodyFrame, power, effects, rig, host } = this;
    if (!loaded) return;
    const { frame: f, bodies, lights, planetLights, lightBodies, backdrop, layers } = loaded;
    f.update(prev, curr, info.alpha);
    const passed = Number.isNaN(this.lastT) ? info.dt : f.t - this.lastT;
    const flown = clamp(passed, 0, TUNING.maxDt);
    if (passed > TUNING.skipped) rig.reset();
    this.lastT = f.t;
    const moving = curr.outcome ? info.dt : flown;
    power.update(prev, curr, f, null, moving);
    effects.handle(cues, f, info.dt);
    rig.shake(effects.shake);
    rig.punch(effects.punch * host.ctx.quality.shake);
    this.moveCamera(f, curr, picture, info.time, viewDt, flown);
    backdrop.update(rig.camera.position, rig.viewHeight, info.time);

    lightBodies.forEach((id, i) => {
      const at = f.bodies[id];
      if (at) lights[i]!.position.set(at.x, at.y, LAYER_Z.bodies);
    });
    bodyFrame.time = info.time;
    bodyFrame.dt = info.dt;
    bodies.forEach((view, i) => {
      const at = f.bodies[i]!;
      view.object.position.set(at.x, at.y, LAYER_Z.bodies);
      bodyFrame.lights = loaded.spec.bodies[i]!.visual.type === 'planet' ? planetLights : lights;
      view.update(bodyFrame, at.radius);
    });
    bodyFrame.lights = lights;
    bodyFrame.dt = moving;
    this.drawShip(loaded, curr, picture);
    for (const layer of layers) layer.update(prev, curr, info, curr.events);

    this.marks.begin(f);
    this.marks.draw(f, curr, picture, power, info.time);
    effects.draw(this.marks, f, host.ctx.quality.reducedFlashing);
    this.marks.end();
  }

  private moveCamera(
    f: StageFrame,
    curr: TransitState,
    picture: Picture,
    time: number,
    dt: number,
    flown: number,
  ): void {
    const ringOf = (id: number) => {
      const body = f.spec.bodies[id];
      const at = f.bodies[id];
      return body && at ? { x: at.x, y: at.y, ring: f.ringRadius(body, curr) } : null;
    };
    const subject: Subject = {
      x: f.ship.x,
      y: f.ship.y,
      vx: f.heading.x * f.beta,
      vy: f.heading.y * f.beta,
      held: null,
      overview: picture.isOverview ? f.spec.radius : 0,
      next: ringOf(picture.next) ?? this.gateRing(f, picture),
      ways: picture.ways.map((id) => ringOf(id) ?? this.gateRing(f, picture)),
    };
    const at = f.tethered ? f.bodies[curr.tBody] : undefined;
    const ring = ringOf(curr.tBody)?.ring;
    if (at && ring) subject.held = { x: at.x, y: at.y, vx: at.vx, vy: at.vy, ring, id: curr.tBody };
    this.rig.update(subject, dt, flown, time, this.host.ctx.quality.shake);
    f.setView(this.rig.viewHeight, this.heightPx);
    const { position } = this.rig.camera;
    f.setCentre(position.x, position.y, this.aspect);
  }

  /** With no world left to go for, the gate is what the picture has to show. */
  private gateRing({ spec }: StageFrame, { gate }: Picture) {
    const r = spec.radius;
    return { x: r * Math.sin(gate.bearing), y: r * Math.cos(gate.bearing), ring: TUNING.gateRoom };
  }

  private drawShip({ frame: f, ship }: Loaded, curr: TransitState, p: Picture): void {
    const { shipState: s, shade } = this;
    ship.object.position.set(f.ship.x, f.ship.y, LAYER_Z.ship);
    ship.object.visible = curr.outcome !== 'destroyed';
    this.heading.set(f.heading.x, f.heading.y, 0);
    const scale = Math.max(1, f.px(TUNING.shipMinPx) / TUNING.shipWidthSu);
    f.shipRadius = (scale * TUNING.shipWidthSu) / 2;
    shade.position.set(f.ship.x, f.ship.y, LAYER_Z.shade);
    shade.scale.setScalar(scale * TUNING.shipWidthSu * TUNING.shadeSize);
    shade.visible = ship.object.visible;
    const at = f.tethered ? f.bodies[curr.tBody] : undefined;
    s.scale = scale;
    s.beta = f.beta;
    s.w = f.w;
    s.steer = f.steer;
    s.boosting = p.boosting;
    s.tethered = f.tethered;
    s.tetherDir = at ? this.tetherDir.set(at.x - f.ship.x, at.y - f.ship.y, 0).normalize() : null;
    s.invuln = p.invuln > 0;
    s.hullFraction = p.hull;
    ship.update(s, this.bodyFrame);
  }

  /** Where a point of the stage is on the screen, in shares of its width and height from the top left. */
  project(x: number, y: number): { x: number; y: number } {
    const view = this.loaded?.frame.view;
    if (!view) return { x: 0.5, y: 0.5 };
    return {
      x: 0.5 + (x - view.x) / (2 * view.halfWidth),
      y: 0.5 - (y - view.y) / (2 * view.halfHeight),
    };
  }

  resize(aspect: number, heightPx: number): void {
    this.aspect = aspect;
    this.heightPx = heightPx;
    this.rig.resize(aspect);
  }

  dispose(): void {
    this.unload();
    this.marks.dispose();
    this.shade.geometry.dispose();
    this.shade.material.dispose();
  }
}
