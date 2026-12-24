import {
  type DataTexture,
  DirectionalLight,
  HalfFloatType,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  type Texture,
  WebGPURenderer,
} from 'three/webgpu';
import { Ground, type GroundSpec } from '@/sim/ground';
import { shared } from './common';
import { Dust } from './dust';
import { Final } from './final';
import { Flight, type Hand, upAt } from './flight';
import { GroundDraw, reliefTexture, stuffTexture } from './ground';
import type { Helpers } from './helpers';
import { Herd, patchTexture } from './herd';
import { PIECES, Pieces, POINTS } from './pieces';
import { groundAt, onDots, PLACE, SUN, toPlanet, type Vec } from './place';
import { Rocks } from './rocks';
import { Ship } from './ship';
import { Sky } from './sky';
import { shadow as shadowNode } from './tsl';

const TUNING = {
  fov: 52,
  near: 0.4,
  far: 4e7,
  /** Half the width of the ground that near shadows cover, and the size of their picture. */
  shadow: { half: 260, ahead: 170, size: 4096, far: 1700, bias: 0.00025 },
  /** Height of the air, km, what it takes, 1/km, and the light of its sky on level ground at this hour. */
  air: { high: 11.1, take: [0.00886, 0.00914, 0.0095], sky: [0.052, 0.043, 0.03] },
  /** Seconds ahead for which ground is asked for. */
  ahead: 2.5,
  /** The sharpness that the ground's detail is chosen for. */
  steady: 0.7,
};

/** Bytes of all places for ground. More than a graphics card has to take without being asked. */
const ROOM = PIECES.keep * POINTS * PIECES.stride * 4;

/** The parts whose cost can be told by leaving them out. */
export const PARTS = ['ground', 'dust', 'animals', 'stones', 'shadows'] as const;
export type Part = (typeof PARTS)[number];

/** Everything that is drawn, and the one order in which it is. */
export class World {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(TUNING.fov, 1, TUNING.near, TUNING.far);
  readonly sun = new DirectionalLight('#ffffff', 1);
  readonly pieces: Pieces;
  readonly ground: Ground;
  readonly flight: Flight;
  readonly final: Final;
  readonly draw: GroundDraw;
  readonly herd: Herd;
  readonly dust: Dust;
  readonly rocks: Rocks;
  private readonly ship: Ship;
  private readonly patch: DataTexture;
  private readonly sky = new Sky();
  private past = 0;
  /** When the materials and the height picture are here. */
  readonly ready: Promise<unknown>;
  time = 0;
  /** Parts that are left out, to find what each costs. */
  readonly off = new Set<Part>();

  constructor(
    readonly renderer: WebGPURenderer,
    spec: GroundSpec,
    colors: Texture,
    private readonly helpers: Helpers,
  ) {
    const { device } = renderer.backend as unknown as { device: GPUDevice };
    const isRoomy = device.limits.maxStorageBufferBindingSize >= ROOM;
    this.pieces = new Pieces(isRoomy ? PIECES.keep : PIECES.few);
    this.ground = new Ground(spec);
    this.flight = new Flight(this.ground);
    const { half, size, far, bias } = TUNING.shadow;
    const { shadow } = this.sun;
    this.sun.castShadow = true;
    shadow.mapSize.set(size, size);
    Object.assign(shadow.camera, {
      left: -half,
      right: half,
      top: half,
      bottom: -half,
      near: 1,
      far,
    });
    shadow.bias = bias;
    shadow.autoUpdate = false;
    // One node for all: each node of its own would draw the whole picture of the shadows once more in every frame.
    const sunShadow = shadowNode(this.sun);
    Object.assign(shadow, { shadowNode: sunShadow });
    this.scene.add(this.sun, this.sun.target);
    const stuff = stuffTexture();
    const [mars, valles] = spec.maps;
    const reliefs = [
      reliefTexture(mars!.columns, mars!.rows, true),
      reliefTexture(valles!.columns, valles!.rows, false),
    ] as const;
    this.draw = new GroundDraw(this.pieces, stuff, sunShadow, colors, reliefs);
    this.rocks = new Rocks(this.pieces, this.draw, sunShadow);
    this.patch = patchTexture();
    this.herd = new Herd(this.patch, sunShadow);
    this.ship = new Ship(this.scene);
    this.scene.add(this.draw.mesh, this.rocks.object, this.herd.object, this.sky.mesh);
    this.ready = Promise.all([
      helpers.stuff.then((made) => {
        stuff.image.data = made.stuff;
        stuff.needsUpdate = true;
        this.dust.noise.image.data = made.noise;
        this.dust.noise.needsUpdate = true;
      }),
      helpers.reliefs.then((made) => {
        made.forEach(({ data }, i) => {
          reliefs[i]!.image.data = data;
          reliefs[i]!.needsUpdate = true;
        });
      }),
      helpers.patch.then((heights) => {
        this.patch.image.data = heights;
        this.patch.needsUpdate = true;
      }),
    ]);
    this.final = new Final((scene) => this.dust.over(scene));
    this.dust = new Dust(this.final.target, this.patch, this.sky.half, this.sky.axes);
    this.final.build();
  }

  resize(width: number, height: number, sharp: number): void {
    const [w, h] = [
      Math.max(2, Math.round(width * sharp)),
      Math.max(2, Math.round(height * sharp)),
    ];
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.final.resize(w, h);
    this.dust.resize(w, h);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    // Counted at a fixed share of the full height, or the ground's detail would come and go with the sharpness.
    shared.pixel.value =
      (2 * Math.tan((TUNING.fov * Math.PI) / 360)) / Math.max(1, height * TUNING.steady);
  }

  /** Moves everything on by `dt` seconds. */
  step(dt: number, hand: Hand | null): void {
    this.time += dt;
    this.past = dt;
    const { flight, camera } = this;
    flight.step(dt, hand);
    const { right, up, back } = flight.look;
    camera.matrixAutoUpdate = false;
    camera.matrix.set(
      ...[right[0], up[0], back[0], 0],
      ...[right[1], up[1], back[1], 0],
      ...[right[2], up[2], back[2], 0],
      ...[0, 0, 0, 1],
    );
    camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
    camera.matrixWorldNeedsUpdate = true;
    camera.updateMatrixWorld(true);

    const { eye, at, speed, look } = flight;
    shared.time.value = this.time;
    shared.eye.value.set(...eye);
    shared.eyeOn.value.set(...(eye.map((v) => v % PIECES.period) as Vec));
    shared.airEye.value.set(eye[0] / 1000, (eye[1] + PLACE.radius) / 1000, eye[2] / 1000);
    const next = [0, 1, 2].map((i) => eye[i]! + speed[i]! * TUNING.ahead) as Vec;
    this.pieces.update(toPlanet(eye), toPlanet(next), camera, this.time);
    this.draw.update();
    this.rocks.update(eye, camera, (at, reach) => this.pieces.sees(at, reach));
    this.sky.update(camera);
    this.setLight();
    this.ship.update(flight, shared.light.value);

    // The shadows lie round a place ahead of the ship, where most of the picture is.
    const { target, shadow } = this.sun;
    const { half, ahead, size, far } = TUNING.shadow;
    const flat = Math.hypot(look.back[0], look.back[2]);
    const way = flat > 0.2 ? ahead / flat : 0;
    const middle = onDots(
      [at[0] - look.back[0] * way, at[1], at[2] - look.back[2] * way],
      SUN,
      (2 * half) / size,
    );
    const place = middle.map((v, i) => v - eye[i]!) as Vec;
    shared.shade.value.set(...place, half);
    target.position.set(...place);
    this.sun.position.set(...(place.map((v, i) => v + SUN[i]! * far * 0.5) as Vec));
    target.updateMatrixWorld();
    this.sun.updateMatrixWorld();
    shadow.needsUpdate = !this.off.has('shadows');
  }

  /** Takes the pieces that are ready and asks for those that are not there. */
  feed(most = PIECES.perFrame): void {
    for (let i = 0; i < most; i++) {
      const made = this.helpers.take();
      if (!made) break;
      const slot = this.pieces.add(made.key, made.tile);
      if (slot >= 0) this.draw.added(slot);
    }
    this.helpers.want(this.pieces.wanted());
  }

  /** The work of the graphics card between two pictures. */
  compute(): void {
    const { at, high } = this.flight;
    const { off } = this;
    this.draw.mesh.visible &&= !off.has('ground');
    if (off.has('animals')) this.herd.object.visible = false;
    else this.herd.update(this.renderer, this.camera, at, high, this.past);
    if (off.has('stones')) this.rocks.object.visible = false;
    else this.rocks.compute(this.renderer);
    const y = (dx: number, dz: number) => groundAt(this.ground, at[0] + dx, at[2] + dz, 8).y;
    const [here, d] = [y(0, 0), 14];
    const slope = [(y(d, 0) - y(-d, 0)) / (2 * d), (y(0, d) - y(0, -d)) / (2 * d)] as const;
    this.dust.update(this.renderer, this.flight, [here, ...slope], this.past, off.has('dust'));
  }

  /** What the sun and the sky send to the ship's place: the same sums as in air.wgsl. */
  private setLight(): void {
    const { at } = this.flight;
    const up = upAt(at);
    const rise = up[0] * SUN[0] + up[1] * SUN[1] + up[2] * SUN[2];
    const { high: tall, take, sky } = TUNING.air;
    const r = Math.hypot(at[0], at[1] + PLACE.radius, at[2]) / 1000;
    const k = Math.sqrt((r / tall) * 1.5708);
    const thin = Math.exp(Math.min(1, (PLACE.radius / 1000 - r) / tall));
    const way = (tall * thin * k) / (k * Math.max(0, rise) + 1);
    const light = shared.light.value;
    const open = Math.min(1, thin);
    shared.sunHere.value.set(...(take.map((t) => light * Math.exp(-t * way)) as Vec));
    shared.skyHere.value.set(...(sky.map((s) => light * s * open) as Vec));
    const { x, y, z } = shared.sunHere.value;
    this.sun.color.setRGB(x, y, z);
  }

  async done(): Promise<void> {
    const { device } = this.renderer.backend as unknown as { device: GPUDevice };
    await device.queue.onSubmittedWorkDone();
  }

  render(): void {
    const { renderer, final } = this;
    renderer.setRenderTarget(final.target);
    renderer.render(this.scene, this.camera);
    this.dust.render(renderer);
    final.show(renderer);
  }
}

export async function makeRenderer(canvas: HTMLCanvasElement): Promise<WebGPURenderer> {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  const most = adapter?.limits;
  const isRoomy = most && Math.min(most.maxStorageBufferBindingSize, most.maxBufferSize) >= ROOM;
  const requiredLimits: Record<string, number> = isRoomy
    ? { maxStorageBufferBindingSize: ROOM, maxBufferSize: Math.max(ROOM, 2 ** 28) }
    : {};
  const renderer = new WebGPURenderer({
    requiredLimits,
    ...{ canvas, antialias: false, reversedDepthBuffer: true },
    ...{ powerPreference: 'high-performance', outputBufferType: HalfFloatType },
  });
  await renderer.init();
  if (!(renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend)
    throw new Error('no-webgpu');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  return renderer;
}
