import {
  type Mesh,
  type Object3D,
  PCFShadowMap,
  type PerspectiveCamera,
  Quaternion,
  type Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { QualitySettings } from '@/contracts';
import { defaultQuality } from '../../core/quality';
import { DressedHull } from '../../momentum/dressed';
import { SHAPES } from '../../ship/study/shapes';
import { exhibit } from '../exhibits';
import { openStage } from '../stage';
import { value } from './places/sheet';
import type { Kit, Level, PlaceDef, Shown } from './places/types';
import { borrowVolume } from './volume';

/** The pictures of the look that PG liked, in motion. Each is a place of its own (`places/*.place.ts`), to be timed. */

const TUNING = {
  drag: 2.4,
  /** The sky is waited for no longer than this. */
  strips: 2000,
  /** The flares and the turning have been going on for so long at the start, s. */
  start: 8,
  /** What was painted has faded in after so long, s. */
  fade: 2,
  /** The longest wait for what is painted once, ms. */
  settle: 40000,
  /** For the speed test: frames that wait at the card, those before it counts, the fewest that count, and its end, ms. */
  test: { ahead: 3, warm: 8, fewest: 12, most: 6000 },
};

export type { Level };

const FULL = defaultQuality('high');
/** What the speed test calls these, and the quality without them. */
const LESS: Record<string, QualitySettings> = {
  filter: { ...FULL, painterly: false },
  'high quality': defaultQuality('medium'),
};

/** Lets the page draw itself, between two long sums. */
const rest = () => new Promise((go) => setTimeout(go));

export async function openMoving(canvas: HTMLCanvasElement, places: readonly PlaceDef[]) {
  const renderer = new WebGLRenderer({
    ...{ canvas, antialias: false, alpha: false, depth: false, stencil: false },
    powerPreference: 'high-performance',
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const { game, stage } = await openStage(canvas, FULL, renderer);
  const { scene, camera } = stage as unknown as { scene: Scene; camera: PerspectiveCamera };
  const clock = value(0);
  const kit: Kit = { renderer, ctx: stage.ctx, volume: borrowVolume(), clock };
  const own = new Map<string, Shown>();
  const sky = scene.children.slice();
  let behind = '';
  const hull = new DressedHull(SHAPES.saucer!, renderer);
  scene.add(hull.object);
  const turn = { x: 0, y: 0 };
  let place = places[0]!.id;
  let shown: Shown | null = null;
  let level: Level = 'drawn';
  let time = TUNING.start;
  let height = 1;
  let [isEmpty, hasNoSky] = [false, false];
  const [at, tilt, lean] = [new Vector3(), new Quaternion(), new Quaternion()];
  const still = { position: new Vector3(), nose: new Vector3(0, 0, -1), up: new Vector3(0, 1, 0) };
  const [up, back] = [new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
  const mirrored = new Set<Object3D>();

  function draw(dt: number): void {
    if (!shown) return;
    time += dt;
    clock.value = time;
    shown.move(time, turn, camera);
    camera.updateMatrixWorld();
    // The game's sky, round the camera. It has a camera of its own idea, which is put back.
    const [home, facing] = [camera.position.clone(), camera.quaternion.clone()];
    const frame = { alpha: 1, dt, time };
    still.position.copy(home);
    still.nose.set(0, 0, -1).applyQuaternion(facing);
    still.up.set(0, 1, 0).applyQuaternion(facing);
    for (const o of sky) o.visible = true;
    stage.show({ ...still, speed: 0 }, frame, false);
    camera.position.copy(home);
    camera.quaternion.copy(facing);
    camera.fov = shown.fov;
    camera.near = 0.5;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (stage.system) stage.system.object.visible = shown.system.isSeen && !isEmpty;

    const sway = Math.sin(time * 0.5);
    at.copy(shown.ship);
    at.y += 0.18 * Math.sin(time * 0.8);
    at.applyQuaternion(facing).add(home);
    lean.setFromAxisAngle(up, shown.isStraight ? 0.05 * sway : -0.55 + 0.12 * sway);
    tilt.copy(facing).multiply(lean);
    lean.setFromAxisAngle(back, shown.isStraight ? 0.12 * sway : -0.25 + 0.2 * sway);
    tilt.multiply(lean);
    const light = shown.light && { ...shown.light, intensity: 1, radius: 1 };
    hull.update(at, tilt, false, time, dt, light);
    const { double } = shown;
    if (double) double.visible = true;
    hull.reflect(scene, mirrored);
    if (double) double.visible = false;
    if (!shown.hasSky || hasNoSky) for (const o of sky) o.visible = false;
    const pixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
    for (const part of shown.parts) {
      const m = (part as Mesh).material;
      if (!(m instanceof ShaderMaterial)) continue;
      if (m.uniforms.uPixel) m.uniforms.uPixel.value = pixel;
      if (!m.uniforms.uUnproject) continue;
      m.uniforms.uUnproject.value
        .copy(camera.matrixWorld)
        .setPosition(0, 0, 0)
        .multiply(camera.projectionMatrixInverse);
    }
    shown.update?.({ camera, time, dt, mirror: hull.mirror, ship: at, pixel });
    shown.prepare?.(stage.layers, camera);
    game.render(frame);
  }

  async function go(next: string): Promise<void> {
    place = next;
    const made = own.get(next) ?? (await places.find(({ id }) => id === next)!.make(kit));
    own.set(next, made);
    const { name } = made.system;
    if (behind !== name) {
      behind = name;
      await stage.setSystem(exhibit(name).system());
      // The sky is painted in strips. A coarse one is not what this is for, so all of them come now.
      let strips = 0;
      do {
        stage.show({ ...still, speed: 0 }, { alpha: 1, dt: 0, time }, false);
        if (++strips % 8 === 0) await rest();
      } while (!stage.isReady && strips < TUNING.strips);
    }
    if (place !== next) return;
    hull.setLights(!made.hasSun);
    if (shown) {
      scene.remove(shown.object);
      if (shown.double) scene.remove(shown.double);
    }
    made.setLevel(level);
    shown = made;
    // Where the ship hangs and the camera goes round, a trail would show the way of the camera.
    hull.wake.object.visible = !!made.isStraight;
    scene.add(made.object);
    if (made.double) scene.add(made.double);
    mirrored.clear();
    for (const o of sky) mirrored.add(o);
    if (stage.system) mirrored.add(stage.system.object);
    if (made.double) mirrored.add(made.double);
    turn.x = turn.y = 0;
  }

  const gl = renderer.getContext() as WebGL2RenderingContext;
  /** Lets the browser hear from the graphics card, and comes back as soon as it can. */
  const { port1, port2 } = new MessageChannel();
  const breath = () =>
    new Promise<void>((go) => {
      port1.onmessage = () => go();
      port2.postMessage(0);
    });
  /** Draws until everything on screen is painted, a little in each frame, as in play: at once would be too much. */
  async function settle(): Promise<void> {
    const begin = performance.now();
    do {
      draw(1 / 60);
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
      gl.flush();
      do await breath();
      while (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED);
      gl.deleteSync(sync);
    } while (!stage.ctx.bakes.isIdle && performance.now() - begin < TUNING.settle);
  }
  /**
   * How long a frame takes when one follows the other without a pause, as in play, ms: for the graphics card, and for the
   * page to ask for it. The card always has the next one waiting. If it had to stop after each, it would save power and
   * run at a fraction of its speed.
   */
  async function steady(least: number): Promise<{ frame: number; page: number }> {
    const { ahead, warm, fewest, most } = TUNING.test;
    const waiting: WebGLSync[] = [];
    let [drawn, done, from, page] = [0, 0, 0, 0];
    // What is painted once must not count as a part of each frame.
    await settle();
    const begin = performance.now();
    for (;;) {
      if (waiting.length < ahead) {
        const start = performance.now();
        draw(1 / 60);
        waiting.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!);
        gl.flush();
        renderer.state.reset();
        if (drawn++ >= warm) page += performance.now() - start;
      }
      await breath();
      while (waiting[0] && gl.getSyncParameter(waiting[0], gl.SYNC_STATUS) === gl.SIGNALED) {
        gl.deleteSync(waiting.shift()!);
        if (++done === warm) from = performance.now();
      }
      const now = performance.now();
      const counted = done - warm;
      const isEnough = counted >= fewest && now - from >= least;
      if (!isEnough && now - begin < most) continue;
      for (const sync of waiting) gl.deleteSync(sync);
      return {
        frame: counted > 0 ? (now - from) / counted : now - begin,
        page: page / Math.max(1, drawn - warm),
      };
    }
  }

  /** What the speed test leaves out, one after the other, to see what it costs. */
  function without(what: string): () => void {
    const hide = (all: Object3D[]) => {
      const seen = all.filter((o) => o.visible);
      for (const o of seen) o.visible = false;
      return () => {
        for (const o of seen) o.visible = true;
      };
    };
    if (what === 'all') {
      const undo = hide(shown?.parts ?? []);
      isEmpty = true;
      return () => {
        undo();
        isEmpty = false;
      };
    }
    if (what === 'ship') return hide([hull.object]);
    if (what === 'sky') {
      hasNoSky = true;
      return () => {
        hasNoSky = false;
      };
    }
    const quality = LESS[what];
    if (quality) {
      game.setQuality(quality);
      return () => game.setQuality(FULL);
    }
    return shown!.without![what]!();
  }

  return {
    go,
    draw,
    steady,
    /** Everything on screen is painted now, for a page without a graphics card. */
    finish() {
      draw(0);
      stage.ctx.bakes.finishAll();
      // Some of it fades in.
      draw(TUNING.fade);
      time -= TUNING.fade;
    },
    without,
    /** What `without` can leave out here, besides all of the place. */
    get pieces() {
      return Object.keys(shown?.without ?? {});
    },
    shared: ['ship', 'sky', ...Object.keys(LESS)],
    get place() {
      return place;
    },
    get level() {
      return level;
    },
    setLevel(next: Level) {
      level = next;
      shown?.setLevel(next);
    },
    drag(x: number, y: number) {
      turn.x -= x * TUNING.drag;
      turn.y = Math.max(-1, Math.min(1, turn.y + y * TUNING.drag));
    },
    resize(width: number, high: number, dpr: number) {
      game.resize(width, high, dpr);
      height = game.drawn().world.height;
    },
    drawn: () => game.drawn(),
  };
}
