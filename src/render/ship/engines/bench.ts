import {
  Matrix4,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
  type Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { exhibit } from '../../celestial/exhibits';
import { openStage } from '../../celestial/stage';
import { defaultQuality } from '../../core/quality';
import { DressedHull } from '../../momentum/dressed';
import { SHAPES } from '../study/shapes';
import { FIRST_STYLE, type StyleId } from './styles';

/** A ship that flies itself through the game's sky, to look at its engines: the page of the engines and its stills. */

const TUNING = {
  system: 'white-star',
  /** The middle of its way, in sizes of the system, as in the stills of the ships. */
  middle: [2.6, -0.6, 6.4],
  /** Its way: a wide slow weave, cu and rad/s, with a speed adrift and under thrust, cu/s. */
  weave: { side: 90, high: 38, rate: 0.42 },
  speed: { drift: 60, push: 130, boost: 260 },
  /** How it leans into its turns, and once in a while rolls right round. */
  lean: 0.6,
  roll: { every: 16, seconds: 2.6 },
  /** The turn of the views: adrift, under thrust, then a boost in the middle of it, s. */
  show: { drift: 4, push: 7, boost: 7.5 },
  /** From where it is seen, rad and cu, and the frame, degrees. */
  eye: { round: 0.62, high: 0.46, far: 11, fov: 42, near: 0.3 },
  zoom: { rate: 0.0012, least: 4, most: 60 },
  drag: 3,
  /** The camera swings with the turns of the ship, but not with its roll, 1/s. */
  follow: 2.2,
  strips: 2000,
};

export type Drive = 'show' | 'drift' | 'push';
export const SHIP_NAMES = Object.keys(SHAPES);

const rest = () => new Promise((go) => setTimeout(go));

/** `isQuick` does not wait for the fine sky. */
export async function openBench(
  canvas: HTMLCanvasElement,
  { renderer, isQuick = false }: { renderer?: WebGLRenderer; isQuick?: boolean } = {},
) {
  const { game, stage } = await openStage(canvas, defaultQuality('high'), renderer);
  const { scene, camera } = stage as unknown as { scene: Scene; camera: PerspectiveCamera };
  const own = stage.ctx.renderer;
  const { system, size } = exhibit(TUNING.system);
  await stage.setSystem(system());
  const middle = new Vector3(...(TUNING.middle as [number, number, number])).multiplyScalar(size);
  const sky = new Set<Object3D>(scene.children);
  let style: StyleId = FIRST_STYLE;
  let hull = new DressedHull(SHAPES[SHIP_NAMES[0]!]!, own);
  scene.add(hull.object);

  let drive: Drive = 'show';
  let [time, flown, speed, phase] = [0, 0, TUNING.speed.drift, 0];
  const { eye } = TUNING;
  const seen = { round: eye.round, high: eye.high, far: eye.far };
  const at = middle.clone();
  const nose = new Vector3(0, 0, -1);
  const [right, up, over] = [new Vector3(), new Vector3(), new Vector3(0, 1, 0)];
  const [turn, roll, swing] = [new Quaternion(), new Quaternion(), new Quaternion()];
  const basis = new Matrix4();
  const origin = new Vector3();
  const back = new Vector3(0, 0, 1);

  /** The way it flies: straight on, weaving, so that the trail is seen from the side. */
  const wayAt = (s: number, out: Vector3): Vector3 => {
    const { side, high, rate } = TUNING.weave;
    const a = (rate * s) / TUNING.speed.push;
    return out
      .set(side * rate * Math.cos(a), high * rate * 1.7 * Math.cos(1.7 * a + 1), -TUNING.speed.push)
      .normalize();
  };

  /** The next moment. `isSeen` false flies on without a picture. */
  function draw(dt: number, isSeen = true): void {
    time += dt;
    const { show, speed: speeds } = TUNING;
    let isPushing = drive === 'push';
    if (drive === 'show') {
      const before = phase;
      phase = (phase + dt) % (show.drift + show.push);
      isPushing = phase > show.drift;
      if (before < show.boost && phase >= show.boost) boost();
    }
    speed += ((isPushing ? speeds.push : speeds.drift) - speed) * (1 - Math.exp(-1.4 * dt));
    flown += speed * dt;
    wayAt(flown, nose);
    at.addScaledVector(nose, speed * dt);
    // It must not come near the star, however long it is watched. The trail begins anew there.
    if (at.distanceTo(middle) > size) at.copy(middle);
    turn.setFromRotationMatrix(basis.lookAt(origin, nose, over));
    swing.slerp(turn, dt > 0 ? 1 - Math.exp(-TUNING.follow * dt) : 0);
    const { every, seconds } = TUNING.roll;
    const part = Math.max(0, ((time % every) - every + seconds) / seconds);
    const a = (TUNING.weave.rate * flown) / speeds.push;
    const lean = TUNING.lean * Math.sin(a) + 2 * Math.PI * part * part * (3 - 2 * part);
    roll.setFromAxisAngle(back, lean).premultiply(turn);

    camera.fov = eye.fov;
    camera.near = eye.near;
    const frame = { alpha: 1, dt, time };
    const [h, r] = [seen.high, seen.round];
    right
      .set(Math.sin(r) * Math.cos(h), Math.sin(h), Math.cos(r) * Math.cos(h))
      .multiplyScalar(seen.far)
      .applyQuaternion(swing)
      .add(at);
    up.copy(at).addScaledVector(nose, -0.16 * seen.far);
    const look = up.clone().sub(right).normalize();
    stage.show({ position: right.clone(), nose: look, up: over, speed: 0 }, frame, false);
    camera.fov = eye.fov;
    camera.near = eye.near;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    hull.update(at, roll, isPushing, time, dt, stage.system?.lightsOn(at)[0]);
    if (!isSeen) return;
    hull.reflect(scene, sky);
    game.render(frame);
  }

  function boost(): void {
    hull.boost();
    speed = TUNING.speed.boost;
  }

  let strips = 0;
  do {
    draw(0);
    if (++strips % 8 === 0) await rest();
  } while (!isQuick && !stage.isReady && strips < TUNING.strips);

  return {
    draw,
    boost,
    /** From the start of the same way. */
    restart() {
      time = flown = phase = 0;
      speed = TUNING.speed.drift;
      at.copy(middle);
      swing.setFromRotationMatrix(basis.lookAt(origin, wayAt(0, nose), over));
      hull.wake.clear();
    },
    setDrive(next: Drive) {
      drive = next;
      phase = 0;
    },
    setStyle(next: StyleId) {
      style = next;
      hull.setStyle(next);
    },
    setShip(name: string) {
      hull.dispose();
      hull = new DressedHull(SHAPES[name]!, own);
      hull.setStyle(style);
      scene.add(hull.object);
    },
    drag(x: number, y: number) {
      seen.round -= x * TUNING.drag;
      seen.high = Math.max(-1.4, Math.min(1.4, seen.high + y * TUNING.drag));
    },
    zoom(by: number) {
      const { rate, least, most } = TUNING.zoom;
      seen.far = Math.max(least, Math.min(most, seen.far * Math.exp(by * rate)));
    },
    look(round: number, high: number, far: number) {
      Object.assign(seen, { round, high, far });
    },
    resize: (width: number, height: number, dpr: number) => game.resize(width, height, dpr),
  };
}
