/** Builds her and lets look.mjs photograph her. */

import { HumanLab } from '/faces/js/api.js';
import { EMOTIONS, expand } from '/faces/js/face.js';
import * as gfx from '/faces/js/gfx.js';
import * as strands from '/faces/js/hair.js';
import * as wardrobe from '/faces/js/wardrobe.js';
import { her } from '/her/her.js';

const TUNING = {
  tick: 1 / 30,
  warm: 30,
  middle: [0, 160, 3],
  focus: 30,
  centre: [0, 158, 6],
  /** How soft the edge of a shadow is, in points of the shadow picture (Human Lab: 3.6). */
  soft: 12,
};
const BONES = ['neck', 'head'].flatMap((b) => ['twist', 'bend', 'lean'].map((k) => `${b}_${k}`));
BONES.push('spine_bend0', 'spine_bend1');
const q = new URLSearchParams(location.search);
const { THREE, LIGHTS } = gfx;

async function start() {
  const canvas = document.querySelector('canvas');
  const tools = { ...gfx, ...wardrobe, strands };
  const lab = await her(HumanLab, tools, {
    canvas,
    skin: !q.has('plain'),
    hair: !q.has('bald'),
    shape: !q.has('average'),
    drawn: q.has('drawn') ? '/drawn/skin.png' : undefined,
  });
  const { human, stage } = lab;
  stage.key.shadow.radius = Number(q.get('soft') ?? TUNING.soft);
  // For painting the skin: without the hairs that would hide it.
  if (q.has('bare')) for (const o of [human.faceHair.br, human.faceHair.la]) o.mesh.visible = false;
  const m = human.motion;
  m.ground = () => 0;
  m.bounds = () => {};
  human.face.auto = false;
  const pose = Object.fromEntries(BONES.map((k) => [k, 0]));
  EMOTIONS.neutral.posture = pose;
  const step = (n, dt = TUNING.tick) => {
    for (let i = 0; i < n; i++) lab.step(dt);
  };
  step(TUNING.warm);
  /** tears: how full the eyes are, and how far a tear has run on her right and left. view: [yaw, pitch, distance, height, fov, roll]. head: how far the bones in BONES are bent (radians). light: a name, or the light itself. */
  const shot = ({
    view,
    cam,
    size = [560, 640],
    scale = 1.25,
    light,
    expr = {},
    head = {},
    look,
    tears,
    clay,
    hide = [],
    steps = 24,
  }) => {
    const [yaw, pitch, d, y = 160, fov = 22, roll = 0] = view;
    if (light?.key) {
      LIGHTS.own = light;
      stage.light('own');
    } else if (light && stage.lightName !== light) stage.light(light);
    stage.clay.value = clay ? 1 : 0;
    // Parts of the mouth left out, to see which one a mark in it comes from.
    const { up, lo, tg, lining } = human.mouth;
    const parts = { teeth: [up[0], lo[0]], gums: [up[1], lo[1]], tongue: [tg], lining: [lining] };
    for (const k in parts) for (const o of parts[k]) o.visible = !hide.includes(k);
    lab.tears.set(...(tears ?? [0, 0, 0]));
    human.face.user.set(expand(expr));
    for (const k in pose) pose[k] = head[k] ?? 0;
    stage.resize(...size, scale);
    const c = stage.camera;
    // The camera of a fitted picture: how the resting head stands before it, and how long its lens is (picture widths).
    const fitted = () => {
      const [r, u, b] = cam.R;
      const centre = new THREE.Vector3(...TUNING.centre);
      const [x, up, away] = cam.t;
      const move = (row, by) => by - new THREE.Vector3(...row).dot(centre);
      const see = new THREE.Matrix4().set(
        ...[...r, move(r, x)],
        ...[...u, move(u, up)],
        ...[...b, move(b, -away)],
        ...[0, 0, 0, 1],
      );
      c.fov = THREE.MathUtils.radToDeg(2 * Math.atan(size[1] / 2 / (cam.f * size[0])));
      const at = human.group.matrixWorld.clone().multiply(human.headM).multiply(see.invert());
      at.decompose(c.position, c.quaternion, c.scale);
      c.scale.set(1, 1, 1);
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      const p = new THREE.Vector3(...TUNING.centre).applyMatrix4(human.headM);
      stage.focus(...m.toWorld([p.x, p.y, p.z]).map(Math.round), TUNING.focus);
    };
    const place = () => {
      if (cam) return fitted();
      const at = new THREE.Vector3(TUNING.middle[0], y, TUNING.middle[2]).applyMatrix4(human.headM);
      const p = m.toWorld([at.x, at.y, at.z]);
      const a = yaw + m.yaw;
      c.fov = fov;
      c.up.set(0, 1, 0);
      c.position.set(
        p[0] + Math.sin(a) * Math.cos(pitch) * d,
        p[1] + Math.sin(pitch) * d,
        p[2] + Math.cos(a) * Math.cos(pitch) * d,
      );
      c.lookAt(...p);
      c.rotateZ(roll);
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      stage.focus(...p.map(Math.round), TUNING.focus);
    };
    place();
    const eye = look ?? 'camera';
    const at =
      eye === 'camera' ? c.position.toArray() : [m.pos.x + eye[0], eye[1], m.pos.z + eye[2]];
    lab.lookAt(at);
    step(steps);
    place();
    step(1, 1e-4);
    stage.render();
    return canvas.toDataURL('image/jpeg', 0.93);
  };
  /** The resting head, for groom.py. */
  const head = () => {
    const { d, base, nrm } = human.head;
    const list = { base, nrm, face: d.face, vmap: d.vmap, fld: d.fld, uv: d.uv };
    return Object.fromEntries(Object.entries(list).map(([k, v]) => [k, Array.from(v)]));
  };
  window.her = { head, lab, human, stage, step, shot, THREE };
}
start().catch((e) => {
  window.her = { error: String(e.stack ?? e) };
});
