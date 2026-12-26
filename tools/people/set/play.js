import * as gfx from '../js/gfx.js';
import { moves } from '../moves.js';
import { scene } from '../scene.js';
import { film } from './film.js';
import { finish } from './finish.js';
import { build } from './set.js';

/**
 * Puts the man of ../scene.js into the set. Nothing of his is changed: he plays as in his own page, and this only takes
 * away the plain floor and frame he had there, moves the camera, and turns his lamps towards what is in the set.
 */
const TUNING = {
  end: 67.4,
  near: 4,
  far: 45000,
  /** From here on he runs the other way, and his lamps stand on the other side (s). */
  turned: 40.62,
  /** His lamps, as a share of what they are in his own page: far and near, and the red one from behind. */
  key: { far: 0.42, near: 0.8 },
  rim: { far: 0.45, near: 1 },
  /** The light of the open, bright room, and of the blast behind it. */
  bright: 0.5,
  /** How far up and down a drag may look. */
  pitch: [-1.2, 1.2],
  /** The view from inside the room: it looks from her side to his door. */
  room: { eye: [150, 160, 560], aim: [-60, 128, 60], fov: 58 },
};

export async function play(canvas, { webgl, progress, lines, env }) {
  const { THREE } = gfx;
  const [s, set, path] = await Promise.all([
    scene(canvas, gfx, { webgl, progress, lines, env, moves: 'moves.bin' }),
    build(gfx),
    moves('moves.bin'),
  ]);
  const { stage } = s;
  const plain = stage.scene.children.find(
    (c) => c.children?.[0]?.geometry?.parameters?.width === 1600,
  );
  if (!plain) throw new Error('The practice room of scene.js is not where it was.');
  stage.scene.remove(plain);
  stage.scene.add(set.group);
  finish(stage, gfx);
  const spare = new Float32Array(4096);
  const where = (t) => path.at(t, spare);
  const shot = film(where, TUNING.end);
  const { camera } = stage;
  const [eye, aim, him] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let view = 'film';
  let turn = { yaw: 0, pitch: 0 };
  let close = null;
  let cut = -1;
  const shown = (t) => {
    if (out.forced) return out.forced;
    if (view === 'room') return TUNING.room;
    const c = shot(t, set.shake(t));
    if (c.cut !== cut) turn = { yaw: 0, pitch: 0 };
    cut = c.cut;
    return c;
  };
  const dirs = { key: stage.uKeyD.value.clone(), rim: stage.uRimD.value.clone() };
  const out = {
    s,
    set,
    /** A camera to use in place of the film's, for tests: { eye, aim, fov, near }. */
    forced: null,
    get now() {
      return s.now;
    },
    set view(name) {
      view = name;
      turn = { yaw: 0, pitch: 0 };
      close = null;
    },
    get view() {
      return view;
    },
    get turn() {
      return { ...turn };
    },
    set turn(to) {
      const [a, b] = TUNING.pitch;
      turn = { yaw: to.yaw, pitch: Math.min(b, Math.max(a, to.pitch)) };
    },
    resize(w, h, dots) {
      stage.resize(w, h, dots);
    },
    at(t) {
      const c = shown(t);
      const near = view === 'face' || c.near;
      if (near !== close) {
        s.view = near ? 'face' : 'body';
        close = near;
      }
      s.play(t);
      out.place(t);
    },
    /** The camera and the set for `t`, with him as he is. */
    place(t) {
      const c = shown(t);
      const [x, , z] = where(t);
      him.set(x, 0, z);
      if (view !== 'face') {
        eye.set(...c.eye);
        aim.set(...c.aim);
        // Dragging turns the head of whoever watches.
        const d = aim.clone().sub(eye);
        const flat = Math.hypot(d.x, d.z);
        const yaw = Math.atan2(d.x, d.z) + turn.yaw;
        const pitch = Math.max(-1.5, Math.min(1.5, Math.atan2(d.y, flat) + turn.pitch));
        aim.copy(eye).add({
          x: Math.sin(yaw) * Math.cos(pitch),
          y: Math.sin(pitch),
          z: Math.cos(yaw) * Math.cos(pitch),
        });
        const wide = camera.aspect < 1.4 ? 1.4 / camera.aspect : 1;
        camera.fov = Math.min(
          88,
          (Math.atan(Math.tan((c.fov * Math.PI) / 360) * Math.min(1.5, wide)) * 360) / Math.PI,
        );
        camera.position.copy(eye);
        camera.lookAt(aim);
        camera.rotateZ(c.roll ?? 0);
      } else eye.copy(camera.position);
      const way = camera.getWorldDirection(aim).z > 0 ? 1 : -1;
      camera.near = TUNING.near;
      camera.far = TUNING.far;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      set.play(t, eye, him, way);
      light(t, close);
    },
    draw() {
      stage.render();
    },
  };

  function light(t, near) {
    const { key, rim } = stage;
    const side = t >= TUNING.turned ? -1 : 1;
    for (const [to, d] of [
      [stage.uKeyD.value, dirs.key],
      [stage.uRimD.value, dirs.rim],
    ])
      to.set(d.x * side, d.y, d.z * side);
    stage.scene.environmentRotation.y = side < 0 ? Math.PI : 0;
    const k = near ? 'near' : 'far';
    key.intensity *= TUNING.key[k];
    rim.intensity *= TUNING.rim[k];
    // Before the wall goes, the bright room ahead lights him.
    key.intensity += TUNING.bright * set.look.u.roomLamp.value.r;
    stage.uKeyC.value.copy(key.color).multiplyScalar(key.intensity);
    stage.uRimC.value.copy(rim.color).multiplyScalar(rim.intensity);
    stage.focus(Math.round(him.x), near ? 158 : 88, Math.round(him.z), near ? 46 : 130);
  }
  out.at(0);
  return out;
}
