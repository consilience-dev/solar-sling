import {
  type Camera,
  ConstantAlphaFactor,
  HalfFloatType,
  type Material,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import type {
  CruiseState,
  FrameInfo,
  GameEvent,
  LegSpec,
  SystemSpec,
  TransitState,
} from '@/contracts';
import { TIERS } from '../core/quality';
import { seeingAll } from '../core/sharp';
import type { RenderContext } from '../core/types';
import type { CruiseSceneView, ViewHost } from '../core/views';
import { type CruisePose, createPose, interpolatePose } from '../cruise/pose';
import { defaultPostParams, type PostParams } from '../post/params';
import { setRelativity } from '../relativity/uniforms';
import type { StageView } from '../transit';
import { PaintedFloor } from './floor';
import pictureFrag from './glsl/picture.frag.glsl?raw';
import { clamp01, mix } from './path';
import { BEHIND, FLOOR, IN_FRONT, ScreenQuad } from './screen';

const TUNING = {
  /** Seconds in which gameplay marks appear after the picture has settled. */
  marksIn: 0.35,
  maxDt: 0.1,
};

export type ViewName = 'transit' | 'cruise';

/** Draws the picture in place of the views, once per frame. Ends itself through `Stagecraft.end`. */
export interface Take {
  /** Views this take needs. Loading one of them again ends the take. */
  readonly holds: readonly ViewName[];
  frame(frame: FrameInfo, dt: number, shown: ViewName): void;
  /** Called once, however the take ends. Everything borrowed goes back. */
  end(): void;
}

interface Slot<V> {
  view: V;
  host: ViewHost;
  /** What the view itself asks for. The host's own copy is what gets drawn. */
  post: PostParams;
  /** Loaded and drawn at least once since. */
  live: boolean;
}

interface StageArgs {
  prev: TransitState;
  curr: TransitState;
  frame: FrameInfo;
}

const NO_PATH = new Float32Array(0);
const NO_EVENTS: readonly GameEvent[] = [];

function copyPost(from: PostParams, to: PostParams): void {
  const { lift } = to;
  Object.assign(to, from);
  to.lift = lift.copy(from.lift);
}

/**
 * Stands between the renderer and the two game views. In ordinary play it only passes calls through.
 * During a take it hands the renderer a different scene and camera, and draws one view into the other.
 */
export class Stagecraft {
  stage: Slot<StageView> | null = null;
  flight: Slot<CruiseSceneView> | null = null;
  /** Where the flight's ship was in the last picture of the flight. */
  readonly pose: CruisePose = createPose();
  flightState: CruiseState | null = null;
  stageArgs: StageArgs | null = null;
  paused = false;

  private take: Take | null = null;
  private picture: { scene: Scene; camera: Camera } | null = null;
  private target: WebGLRenderTarget | null = null;
  private events: GameEvent[] = [];
  private marks = 1;
  /** Clock of the last picture drawn for a viewer, or null when the stage is in its own hands. */
  private viewedAt: number | null = null;
  private readonly velocity = new Vector3();
  private readonly unculled: Object3D[] = [];
  private readonly slots = new Map<Object3D, number>();
  private zone: { mesh: Mesh; material: Material; blendSrc: Material['blendSrc'] } | null = null;
  private readonly under = this.quad('flight-sky', BEHIND);
  private readonly over = this.quad('flight-over', IN_FRONT);

  /** The stage's painted sky as a plane under it, for cameras that do not look straight down. */
  readonly floor = new PaintedFloor(FLOOR);

  private quad(name: string, order: number) {
    const uniforms = { tPicture: { value: null as Texture | null }, uOpacity: { value: 0 } };
    return new ScreenQuad(name, pictureFrag, uniforms, order);
  }

  /** What it draws over the views, for a rehearsal. */
  get quads(): readonly Object3D[] {
    return [this.under.object, this.over.object, this.floor.object];
  }

  get ctx(): RenderContext {
    return this.stage!.host.ctx;
  }
  get current(): Take | null {
    return this.take;
  }

  wrapStage(create: (host: ViewHost) => StageView, host: ViewHost): StageView {
    const post = defaultPostParams();
    const view = create(innerHost(host, post, 0));
    const slot: Slot<StageView> = { view, host, post, live: false };
    const craft = this;
    this.drop();
    this.stage = slot;
    this.stageArgs = null;
    return {
      ...view,
      get scene() {
        return craft.picture?.scene ?? view.scene;
      },
      get camera() {
        return craft.picture?.camera ?? view.camera;
      },
      load(spec: SystemSpec) {
        craft.reload('transit');
        slot.live = false;
        craft.stageArgs = null;
        return view.load(spec);
      },
      update(prev, curr, frame, events, preview, path, count) {
        craft.stageArgs = { prev, curr, frame };
        if (craft.take) {
          craft.events.push(...events);
          return;
        }
        slot.live = true;
        view.update(prev, curr, frame, events, preview, path, count);
      },
      prepare(frame) {
        craft.prepare('transit', frame);
      },
      dispose() {
        craft.drop();
        if (craft.stage === slot) craft.stage = null;
        view.dispose();
      },
    };
  }

  wrapFlight(create: (host: ViewHost) => CruiseSceneView, host: ViewHost): CruiseSceneView {
    const post = defaultPostParams();
    const view = create(innerHost(host, post, 1));
    const slot: Slot<CruiseSceneView> = { view, host, post, live: false };
    const craft = this;
    this.drop();
    this.flight = slot;
    this.flightState = null;
    return {
      ...view,
      get scene() {
        return craft.picture?.scene ?? view.scene;
      },
      get camera() {
        return craft.picture?.camera ?? view.camera;
      },
      load(leg: LegSpec) {
        craft.reload('cruise');
        slot.live = false;
        craft.flightState = null;
        return view.load(leg);
      },
      update(prev, curr, frame, events) {
        slot.live = true;
        craft.flightState = curr;
        interpolatePose(prev, curr, frame.alpha, craft.pose);
        view.update(prev, curr, frame, events);
      },
      prepare(frame) {
        craft.prepare('cruise', frame);
      },
      dispose() {
        craft.drop();
        if (craft.flight === slot) craft.flight = null;
        view.dispose();
      },
    };
  }

  start(take: Take): void {
    this.end();
    this.take = take;
  }

  /** Ends the take and returns to the views. `marksIn` lets the gameplay marks appear gently. */
  end(marksIn = false): void {
    const { take } = this;
    if (!take) return;
    this.take = null;
    this.picture = null;
    this.under.object.removeFromParent();
    this.over.object.removeFromParent();
    this.floor.end();
    this.stage?.view.setViewer(null);
    if (this.viewedAt !== null) this.drawStage({ alpha: 1, dt: 0, time: this.viewedAt }, 0);
    this.viewedAt = null;
    for (const o of this.unculled) o.frustumCulled = true;
    this.unculled.length = 0;
    for (const [mesh, z] of this.slots) mesh.position.z = z;
    this.slots.clear();
    if (this.zone) {
      this.zone.mesh.visible = true;
      this.zone.material.blendSrc = this.zone.blendSrc;
      this.zone = null;
    }
    this.events.length = 0;
    this.marks = marksIn ? 0 : 1;
    take.end();
  }

  /** What the take asked the renderer to draw. */
  get shownPicture(): { scene: Scene; camera: Camera } | null {
    return this.picture;
  }

  show(scene: Scene, camera: Camera): void {
    this.picture = { scene, camera };
  }

  /** Draws the stage for its present viewer. Events that came in during the take go along. */
  drawStage(frame: FrameInfo, dt: number): void {
    const { stage, stageArgs: args } = this;
    if (!stage || !args) return;
    const info = { alpha: args.frame.alpha, dt, time: frame.time };
    const events = this.events.length > 0 ? this.events : NO_EVENTS;
    stage.view.update(args.prev, args.curr, info, events, null, NO_PATH, 0);
    this.events.length = 0;
    stage.live = true;
    this.viewedAt = frame.time;
  }

  /**
   * The map stacks glows and jets in depth slots, which only looks right from straight above. This sinks them into
   * the plane of the bodies as the view tilts: 0 = as the map has them, 1 = flat.
   */
  flatten(amount: number): void {
    const hazards = this.stage?.view.scene.getObjectByName('transit-hazards');
    hazards?.traverse((o) => {
      const slot = this.slots.get(o) ?? o.position.z;
      if (slot === 0) return;
      this.slots.set(o, slot);
      o.position.z = slot * (1 - amount);
    });
  }

  /** Fades the warning zones around bodies, which are gameplay marks and look like planet rings in a film. */
  hideZones(amount: number): void {
    const hazards = this.stage?.view.scene.getObjectByName('transit-hazards');
    const mesh = hazards?.getObjectByName('hazard-zone-world') as Mesh | undefined;
    if (!mesh) return;
    const material = mesh.material as Material;
    if (!this.zone) this.zone = { mesh, material, blendSrc: material.blendSrc };
    mesh.visible = amount < 1;
    material.blendSrc = ConstantAlphaFactor;
    material.blendAlpha = 1 - amount;
  }

  /** three.js culls by where things are, not by where aberration shows them. */
  stopCulling(): void {
    this.stage?.view.scene.traverse((o) => {
      if (!o.frustumCulled) return;
      o.frustumCulled = false;
      this.unculled.push(o);
    });
  }

  /** Observer for the flight's own world, at `share` of the ship's real speed. */
  observeFlight(camera: PerspectiveCamera, share = 1): void {
    const { shared, quality } = this.ctx;
    this.velocity.copy(this.pose.heading).multiplyScalar(this.pose.beta * share);
    setRelativity(shared, this.velocity, camera.position, quality.exactBeaming);
  }

  /** Observer for the stage's world, with a velocity in map axes. */
  observeMap(velocity: Vector3, camera: Camera): void {
    const { shared, quality } = this.ctx;
    setRelativity(shared, velocity, camera.position, quality.exactBeaming);
  }

  /** Draws the flight's world into a texture with the flight's own camera, as it stands. */
  filmFlight(frame: FrameInfo, withShip: boolean): Texture {
    const { flight } = this;
    const { scene, camera, prepare } = flight!.view;
    const ship = scene.getObjectByName('ship-rig');
    const shipShown = ship?.visible ?? false;
    if (ship) ship.visible = withShip && shipShown;
    prepare?.(frame);
    const texture = this.film(scene, camera);
    if (ship) ship.visible = shipShown;
    return texture;
  }

  /** Draws the world layer of a scene into a texture at the render resolution, linear HDR. */
  film(scene: Scene, camera: Camera): Texture {
    const { renderer, shared, quality } = this.ctx;
    const { x, y } = shared.uResolution.value;
    const samples = TIERS[quality.tier].msaaSamples;
    if (this.target?.samples !== samples) {
      this.target?.dispose();
      this.target = new WebGLRenderTarget(2, 2, { type: HalfFloatType, samples });
    }
    this.target.setSize(Math.max(2, x), Math.max(2, y));
    const before = renderer.getRenderTarget();
    const { mask } = camera.layers;
    camera.layers.set(0);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    seeingAll(camera, () => renderer.render(scene, camera));
    renderer.setRenderTarget(before);
    camera.layers.mask = mask;
    return this.target.texture;
  }

  /** Lays a filmed picture into the stage: behind its bodies, or over everything. */
  lay(texture: Texture | null, opacity: number, behind: boolean): void {
    const quad = behind ? this.under : this.over;
    const { scene } = this.stage!.view;
    if (!texture || opacity <= 0) {
      quad.object.removeFromParent();
      return;
    }
    quad.uniforms.tPicture.value = texture;
    quad.uniforms.uOpacity.value = clamp01(opacity);
    if (quad.object.parent !== scene) scene.add(quad.object);
  }

  /** Mixes the two views' looks: 0 = stage, 1 = flight. */
  grade(look: number, aberration: number, overlay: number): PostParams {
    const a = this.stage!.post;
    const b = this.flight?.post ?? a;
    const out = this.stage!.host.post;
    for (const key of ['exposure', 'autoExposure', 'bloom', 'vignette', 'overlayGlow'] as const)
      out[key] = mix(a[key], b[key], look);
    out.lift.lerpColors(a.lift, b.lift, look);
    out.aberration = aberration;
    out.overlay = overlay;
    this.share(out);
    return out;
  }

  /** The renderer reads the look of whichever view the game mode names, so both get the same. */
  share(post: PostParams): void {
    for (const slot of [this.stage, this.flight])
      if (slot && slot.host.post !== post) copyPost(post, slot.host.post);
  }

  private prepare(shown: ViewName, frame: FrameInfo): void {
    const dt = this.paused ? 0 : Math.min(Math.max(frame.dt, 0), TUNING.maxDt);
    this.take?.frame(frame, dt, shown);
    if (this.take) return;
    // Nothing to show yet: a view that is loading, or waiting for the player to pick a lane.
    // The last picture of the other one stays up instead.
    const isFlight = shown === 'cruise';
    const own = isFlight ? this.flight : this.stage;
    const other = isFlight ? this.stage : this.flight;
    const hold = !own?.live && other?.live;
    const slot = hold ? other! : own!;
    this.picture = hold ? { scene: slot.view.scene, camera: slot.view.camera } : null;
    this.marks = hold ? 1 : Math.min(1, this.marks + dt / TUNING.marksIn);
    if (slot === this.stage) slot.host.ctx.shared.uRelBeta.value = 0;
    else if (hold) this.observeFlight(this.flight!.view.camera as PerspectiveCamera);
    slot.view.prepare?.(frame);
    const { post } = own!.host;
    copyPost(slot.post, post);
    post.overlay = slot.post.overlay * this.marks;
  }

  private reload(name: ViewName): void {
    if (this.take?.holds.includes(name)) this.end();
  }

  private drop(): void {
    this.end();
    this.picture = null;
    this.under.dispose();
    this.over.dispose();
    this.floor.dispose();
    this.target?.dispose();
    this.target = null;
  }

  /** Forgets the last pictures, so the next stage does not open on the previous run. */
  forget(): void {
    this.end();
    for (const slot of [this.stage, this.flight]) if (slot) slot.live = false;
  }
}

/**
 * The same host with a private look, so that mixing never reads back its own result. `modeBlend` is fixed per view:
 * while a transition plays, the game mode already names the other one.
 */
function innerHost(host: ViewHost, post: PostParams, modeBlend: number): ViewHost {
  return {
    ctx: host.ctx,
    post,
    modeBlend,
    get aspect() {
      return host.aspect;
    },
    nextFrame: host.nextFrame,
  };
}

type Uniforms = Record<string, { value: number } | undefined>;

/** Uniforms of a named part of the ship model. */
export function shipUniforms(ship: Object3D | undefined, part: string): Uniforms {
  const mesh = ship?.getObjectByName(part) as { material?: { uniforms?: Uniforms } } | undefined;
  return mesh?.material?.uniforms ?? {};
}

/** The saucer is drawn larger than life on small screens. */
export const shipScale = (ship: Object3D | undefined): number =>
  shipUniforms(ship, 'hull').uScale?.value ?? 1;
