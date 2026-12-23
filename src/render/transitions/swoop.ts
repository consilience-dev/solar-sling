import { type OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import type { FrameInfo } from '@/contracts';
import { C_CU, C_SU } from '@/contracts';
import type { LightInfo } from '../core/types';
import { SHIP_LIGHT } from '../cruise/rig';
import type { StageViewer } from '../transit';
import {
  aim,
  aimInFlight,
  blendAt,
  blendPoses,
  clamp01,
  createCameraPose,
  distanceLeft,
  distanceOut,
  ease,
  flightToMap,
  mix,
  poseOfFlight,
  poseOfMap,
  UNITS_PER_SU,
} from './path';
import { type Stagecraft, shipScale, shipUniforms, type Take, type ViewName } from './stagecraft';

const TUNING = {
  seconds: { depart: 2.2, arrive: 2 },
  quickSeconds: 0.5,
  reducedSeconds: 0.4,
  /** A skipped transition still glides to its end, in at most this long. */
  skipSeconds: 0.25,
  /** The flight's gameplay marks fade out before an arrival starts moving. */
  leadSeconds: 0.12,
  /** Give up on a view that never becomes ready. */
  patienceSeconds: 5,
  /** Extra distance covered on leaving, and where an arrival starts, su. */
  rush: 420,
  approach: 9000,
  /** The flight's sky is filmed with at least this share of the chase lens, so its stars do not rush by. */
  skyLens: 0.7,
  /** And from at most this many chase distances away. */
  skyDistance: 2.5,
  /** Picture height of the view of the whole system, in stage radii. */
  vista: 1.75,
  /** The painted sky is far away: it follows the zoom and the ship only a little. */
  floorZoom: 0.14,
  floorSlide: 0.00035,
  maxSlide: 700,
};

export type SwoopKind = 'depart' | 'arrive';
export interface SwoopOptions {
  /** About half a second, for players who have seen it a few times. */
  quick?: boolean;
  reducedMotion?: boolean;
}

/** The move from the map to the chase camera, or back. One continuous shot: the lens shortens while the view tilts. */
export class Swoop implements Take {
  readonly holds: readonly ViewName[] = [];
  readonly done: Promise<void>;
  /** 0..1. Slightly negative before an arrival starts to move. */
  progress = 0;
  /** The camera of the shot, map axes. Only meaningful while 0 < progress < 1. */
  readonly camera = new PerspectiveCamera();

  private resolve: () => void = () => {};
  private begun = false;
  private waited = 0;
  private rate: number;
  readonly seconds: number;
  private readonly mapPose = createCameraPose();
  private readonly flightPose = createCameraPose();
  private readonly pose = createCameraPose();
  private readonly skyPose = createCameraPose();
  private readonly probe = new PerspectiveCamera();
  private readonly saved = new PerspectiveCamera();
  /** The ship in the map's own picture. */
  private readonly mapShip = new Vector3();
  private readonly mapHeading = new Vector3(0, 1, 0);
  private mapScale = 1;
  private mapBeta = 0;
  /** The exhaust fades close to the camera, at a distance counted in the units of its world. */
  private nearFade: { value: number } | null = null;
  private ownFade = 0;
  private readonly flightHeading = new Vector3();
  private readonly flightShip = new Vector3();
  private readonly velocity = new Vector3();
  private readonly light: LightInfo = {
    position: new Vector3(),
    color: SHIP_LIGHT.color,
    intensity: 1,
    radius: 5,
  };
  private readonly viewer: StageViewer;

  constructor(
    private readonly craft: Stagecraft,
    readonly kind: SwoopKind,
    private readonly options: SwoopOptions = {},
  ) {
    this.done = new Promise((resolve) => {
      this.resolve = resolve;
    });
    this.seconds = options.reducedMotion
      ? TUNING.reducedSeconds
      : options.quick
        ? TUNING.quickSeconds
        : TUNING.seconds[kind];
    this.rate = 1 / this.seconds;
    if (kind === 'arrive' && !options.reducedMotion)
      this.progress = -TUNING.leadSeconds * this.rate;
    this.viewer = {
      camera: this.camera,
      modeBlend: 0,
      shade: 1,
      backdrop: { x: 0, y: 0, viewHeight: 1 },
      ship: {
        visible: true,
        position: new Vector3(),
        heading: new Vector3(0, 1, 0),
        scale: 1,
        level: 0,
        beta: 0,
        light: this.light,
        lightShare: 0,
      },
    };
  }

  /** Hurries to the end from wherever the camera is now. */
  skip(): void {
    this.rate = Math.max(this.rate, (1 - this.progress) / TUNING.skipSeconds);
  }

  end(): void {
    if (this.nearFade) this.nearFade.value = this.ownFade;
    this.resolve();
  }

  frame(frame: FrameInfo, dt: number): void {
    const { craft } = this;
    if (!this.begun) {
      if (!this.isReady) {
        this.waited += dt;
        if (this.waited > TUNING.patienceSeconds) craft.end();
        else this.showSource(frame, 1);
        return;
      }
      this.begin(frame);
    } else this.progress += dt * this.rate;

    if (this.progress >= 1) craft.end(this.kind === 'depart');
    else if (this.options.reducedMotion) this.crossFade(frame, dt);
    else if (this.progress <= 0) {
      const lead = TUNING.leadSeconds / this.seconds;
      this.showSource(frame, this.kind === 'arrive' ? clamp01(-this.progress / lead) : 1);
    } else this.fly(frame, dt);
  }

  private get isReady(): boolean {
    const { stage, flight, stageArgs } = this.craft;
    return !!stage && !!stageArgs && !!flight?.live;
  }

  /** The untouched picture that the transition starts from. */
  private showSource(frame: FrameInfo, overlay: number): void {
    const { craft } = this;
    const { stage, flight } = craft;
    if (this.kind === 'depart') {
      if (!stage) return;
      craft.ctx.shared.uRelBeta.value = 0;
      craft.show(stage.view.scene, stage.view.camera);
      craft.grade(0, stage.post.aberration, overlay);
    } else {
      if (!flight?.live) return;
      const camera = flight.view.camera as PerspectiveCamera;
      craft.observeFlight(camera);
      flight.view.prepare?.(frame);
      craft.show(flight.view.scene, camera);
      if (stage) craft.grade(1, flight.post.aberration, overlay);
    }
  }

  private begin(frame: FrameInfo): void {
    const { craft } = this;
    const { view } = craft.stage!;
    this.begun = true;
    // On an arrival the stage has a new state that it has never drawn: let it place its own camera.
    if (this.kind === 'arrive') craft.drawStage(frame, 0);
    const { curr } = craft.stageArgs!;
    const p = Math.hypot(curr.px, curr.py);
    if (p > 0) this.mapHeading.set(curr.px / p, curr.py / p, 0);
    this.mapBeta = p / Math.sqrt(1 + p * p);
    const ship = view.scene.getObjectByName('ship');
    if (ship) this.mapShip.copy(ship.position);
    this.mapScale = shipScale(ship);
    this.nearFade = shipUniforms(ship, 'trail').uNearFade ?? null;
    this.ownFade = this.nearFade?.value ?? 0;
    if (!this.options.reducedMotion) {
      view.setViewer(this.viewer);
      craft.stopCulling();
      craft.floor.begin(view.scene, craft.ctx);
    }
  }

  private fly(frame: FrameInfo, dt: number): void {
    const { craft, viewer, camera, pose, kind, progress: t, seconds } = this;
    const stage = craft.stage!;
    const flight = craft.flight!;
    const chase = flight.view.camera as PerspectiveCamera;
    const b = blendAt(kind, t);

    poseOfMap(stage.view.camera as OrthographicCamera, this.mapShip, this.mapPose);
    poseOfFlight(chase, craft.pose.position, this.flightPose);
    const { radius } = craft.stageArgs!.curr.spec;
    blendPoses(this.mapPose, this.flightPose, b, TUNING.vista * radius, pose);
    flightToMap(this.flightHeading.copy(craft.pose.heading));

    const { ship } = viewer;
    const { balance } = craft.flightState!;
    const { speedFloor } = balance.cruise;
    const flightSpeed = C_CU * (speedFloor + (1 - speedFloor) * craft.pose.beta);
    const mapSpeed = C_SU * this.mapBeta;
    ship.heading.lerpVectors(this.mapHeading, this.flightHeading, b.turn).normalize();
    const away =
      kind === 'depart'
        ? distanceOut(t, seconds, mapSpeed, flightSpeed / UNITS_PER_SU, TUNING.rush)
        : -distanceLeft(t, seconds, mapSpeed, TUNING.approach);
    ship.position.copy(this.mapShip).addScaledVector(ship.heading, away);
    ship.position.z -= this.mapShip.z * b.sink;
    // On screen the saucer only ever grows or only shrinks, also while the camera is far away.
    const height = Math.exp(pose.logHeight);
    const share = Math.log(this.mapScale) - this.mapPose.logHeight;
    ship.scale = Math.exp(mix(share, -this.flightPose.logHeight, b.zoom)) * height;
    ship.level = b.look;
    ship.beta = mix(this.mapBeta, craft.pose.beta, b.look);
    ship.lightShare = b.look;
    flightToMap(this.light.position.copy(SHIP_LIGHT.offset)).add(ship.position);
    viewer.modeBlend = b.look;
    viewer.shade = 1 - ease(0, 0.3, Math.max(b.vista, b.tilt));
    aim(pose, ship.position, stage.host.aspect, camera);

    if (this.nearFade) this.nearFade.value = this.ownFade / UNITS_PER_SU ** b.look;
    craft.flatten(b.tilt);
    this.layFloor(b.tilt, b.sky);

    const beta = craft.pose.beta * b.relativity;
    if (b.sky > 0 || b.tilt > 0) {
      // The flight's own ship keeps moving at its real speed, so dust and stars stream past on time.
      const along = kind === 'depart' ? (t - 1) * seconds : t * seconds;
      this.flightShip
        .copy(craft.pose.position)
        .addScaledVector(craft.pose.heading, along * flightSpeed);
      this.filmSky(frame, chase, b.relativity);
    } else craft.lay(null, 0, true);

    craft.observeMap(this.velocity.copy(ship.heading).multiplyScalar(beta), camera);
    craft.drawStage(frame, dt);
    craft.show(stage.view.scene, camera);
    craft.grade(b.look, flight.post.aberration * b.relativity, b.marks);
  }

  /** Both skies are seen through one lens of their own, wide enough from the start for the horizon to come in. */
  private layFloor(tilt: number, gone: number): void {
    const { craft, pose, skyPose, mapPose, flightPose, viewer, camera } = this;
    Object.assign(skyPose, pose);
    const wide = clamp01(pose.lens / flightPose.lens);
    skyPose.lens = flightPose.lens * mix(TUNING.skyLens, 1, wide);
    const zoom = Math.exp(TUNING.floorZoom * (pose.logHeight - mapPose.logHeight));
    const moved = this.velocity.copy(viewer.ship.position).sub(this.mapShip);
    // Levels off, because an arrival starts from very far away.
    moved.multiplyScalar(TUNING.floorSlide / (1 + moved.length() / TUNING.maxSlide));
    craft.floor.update(camera, skyPose.lens, zoom, moved.x, moved.y, tilt, 1 - gone);
  }

  private filmSky(frame: FrameInfo, chase: PerspectiveCamera, share: number): void {
    const { craft, pose, skyPose, probe, flightPose, saved } = this;
    const { ship } = this.viewer;
    const near = Math.exp(flightPose.logHeight) / (2 * flightPose.lens);
    const distance = Math.min(
      Math.exp(pose.logHeight) / (2 * pose.lens),
      TUNING.skyDistance * near,
    );
    skyPose.logHeight = Math.log(2 * distance * skyPose.lens);
    aim(skyPose, ship.position, chase.aspect, probe);

    saved.copy(chase, false);
    aimInFlight(probe, ship.position, this.flightShip, chase);
    chase.fov = probe.fov;
    chase.zoom = 1;
    chase.updateProjectionMatrix();
    chase.updateMatrixWorld();
    craft.observeFlight(chase, share);
    const picture = craft.filmFlight(frame, false);
    chase.position.copy(saved.position);
    chase.quaternion.copy(saved.quaternion);
    chase.fov = saved.fov;
    chase.zoom = saved.zoom;
    chase.updateProjectionMatrix();
    chase.updateMatrixWorld();
    craft.lay(picture, 1, true);
  }

  /** Reduced motion: neither camera moves, one picture dissolves into the other. */
  private crossFade(frame: FrameInfo, dt: number): void {
    const { craft } = this;
    const stage = craft.stage!;
    const flight = craft.flight!;
    const share = ease(0, 1, this.progress);
    const look = this.kind === 'depart' ? share : 1 - share;
    const camera = flight.view.camera as PerspectiveCamera;
    craft.observeFlight(camera);
    craft.lay(craft.filmFlight(frame, true), look, false);
    craft.ctx.shared.uRelBeta.value = 0;
    craft.drawStage(frame, dt);
    craft.show(stage.view.scene, stage.view.camera);
    craft.grade(look, flight.post.aberration * look, 1 - look);
  }
}
