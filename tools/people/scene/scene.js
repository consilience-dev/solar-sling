import { AWAKE, BEATS, BREATHS, STRESS, SWALLOW, TEARS, TREMBLE } from './acting.js';
import { begins, behind } from './begins.js';
import { him } from './him.js';
import { EXPR } from './js/face.js';
import { lights } from './lights.js';
import { moves } from './moves.js';
import { passing } from './passing.js';
import { Line } from './talk.js';

/** Plays the sealed door: only him, his face or all of him, to the recordings. */
const TUNING = {
  /** He sees her through the glass from, to (s). */
  sees: [5.3, 39.95],
  /** Where she is when he looks through the glass, and what he looks at while he runs (cm). */
  her: [0, 158, 620],
  /** Eyes away from what he looks at (radians). */
  eyes: [0.55, 0.38],
  most: 1.5,
  /** The middle of the close picture, on his head at rest (cm). */
  eye: 163.6,
  tick: 1 / 48,
  /** Warm-up, so that the stride and the hair have settled (s). */
  before: 1.2,
  pant: 0.5,
  /** From here on his breath is what is heard (s). His mouth stays open for it, and opens further with each gasp. */
  gasps: { from: 40.6, open: 0.09, jaw: 0.4, stretch: 0.45, lip: 0.35, falls: 0.16 },
  breath: { jaw: 0.13, nose: 0.55 },
  /** What a breath does to his back and head (radians). */
  heave: { back: 0.06, head: 0.05 },
  tremble: { chinRaiser: 0.3, lipCornerDepressor: 0.2, innerBrowRaiser: 0.12, lidTightener: 0.12 },
  shake: { hand: 0.35, hit: 7, turn: 0.012 },
  /** From afar his hair takes this much of the lamps, or it turns grey. */
  hair: 0.3,
  /** The alarm lamp's round (s), and how dark it gets between. */
  alarm: { every: 1.85, dark: 0.22 },
  blast: { at: 44.4, fades: 0.5, embers: 2.6 },
};
const FACE = [
  // from; distance (cm), side and height (radians), lens (degrees). `cut` jumps, otherwise it drifts there.
  { t: 0, d: 92, yaw: 0.2, pitch: 0.02, fov: 24 },
  { t: 5, d: 86, yaw: 0.2, pitch: 0.02, fov: 24 },
  { t: 7, d: 78, yaw: 0.22, pitch: 0.03, fov: 24 },
  { t: 12, d: 76, yaw: 0.24, pitch: -0.02, fov: 24 },
  { t: 14.5, d: 66, yaw: 0.2, pitch: 0, fov: 24 },
  { t: 21, d: 62, yaw: 0.18, pitch: 0, fov: 24 },
  { t: 25, d: 60, yaw: 0.18, pitch: 0, fov: 24 },
  { t: 28.5, d: 56, yaw: 0.16, pitch: 0, fov: 24 },
  { t: 35, d: 50, yaw: 0.15, pitch: 0, fov: 24 },
  { t: 40.2, d: 58, yaw: 0.15, pitch: 0, fov: 24 },
  { t: 40.35, d: 86, yaw: -0.2, pitch: 0.02, fov: 24, cut: true },
  { t: 54, d: 74, yaw: -0.16, pitch: 0, fov: 24 },
  { t: 67, d: 60, yaw: -0.12, pitch: 0, fov: 24 },
];
const WHOLE = [
  { t: 0, d: 440, yaw: 0.5, pitch: 0.03, fov: 28 },
  { t: 5, d: 420, yaw: 0.7, pitch: 0.02, fov: 28 },
  { t: 12, d: 390, yaw: 0.8, pitch: 0.02, fov: 28 },
  { t: 30, d: 370, yaw: 0.72, pitch: 0.02, fov: 28 },
  { t: 40.4, d: 390, yaw: 0.7, pitch: 0.02, fov: 28 },
  { t: 41.2, d: 470, yaw: -0.5, pitch: 0.03, fov: 28, cut: true },
  { t: 67, d: 380, yaw: -0.3, pitch: 0.02, fov: 28 },
];
/** Straight from the side, to judge how he moves. */
const SIDE = [
  { t: 0, d: 420, yaw: 1.5, pitch: 0.02, fov: 28 },
  { t: 41.2, d: 460, yaw: -1.5, pitch: 0.02, fov: 28, cut: true },
];
const VIEWS = { face: FACE, body: WHOLE, side: SIDE };

const NOWHERE = { yaw: 0, pitch: 0, zoom: 1 };

const smooth = (x) => {
  const q = Math.min(1, Math.max(0, x));
  return q * q * (3 - 2 * q);
};
const at = (n) => EXPR.flatMap((e, i) => (e === n || e.startsWith(`${n}_`) ? [i] : []));
const STRONG = ['brow', 'inner', 'outer', 'cheekRaiser', 'nose', 'nasolabial'].flatMap((n) =>
  EXPR.flatMap((e, i) => (e.startsWith(n) ? [i] : [])),
);
const cutOf = (view) => VIEWS[view].find((s) => s.cut).t;
const tuneOf = (list, t) => {
  let i = list.findLastIndex((s) => t >= s.t);
  if (i < 0) i = 0;
  const [a, b] = [list[i], list[i + 1]];
  if (!b || b.cut) return { ...a, i };
  const k = smooth((t - a.t) / (b.t - a.t));
  const out = { i: list.slice(0, i + 1).filter((s) => s.cut).length };
  for (const q of ['d', 'yaw', 'pitch', 'fov']) out[q] = a[q] + (b[q] - a[q]) * k;
  return out;
};
/** How full his lungs are, 0 to about 1.2. */
export function breath(t, heard) {
  const { from, falls } = TUNING.gasps;
  if (t >= from) {
    // Each gasp comes at once and goes slowly, so that every one of them can be seen.
    let gasp = 0;
    for (let i = Math.floor(t * 25); i >= 0 && t - i / 25 < falls * 4; i--)
      gasp = Math.max(gasp, (heard[i] ?? 0) * Math.exp(-(t - i / 25) / falls));
    const body = 0.35 * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / TUNING.pant));
    return Math.min(1.25, Math.max(gasp, body));
  }
  for (const [from, full, out, deep] of BREATHS)
    if (t >= from && t < out)
      return (
        deep *
        (t < full ? smooth((t - from) / (full - from)) : 1 - smooth((t - full) / (out - full)))
      );
  return 0;
}

export async function scene(canvas, gfx, { webgl, progress, lines, env, moves: file }) {
  const { THREE, T } = gfx;
  const { lab, bow, cry, tongue } = await him(canvas, gfx, { webgl, progress });
  const { human, stage } = lab;
  const { face, motion: m } = human;
  passing(human);
  const move = await moves(file);
  const line = new Line(lines.him, { beats: BEATS, stress: STRESS, tears: TEARS });
  const black = new THREE.DataTexture(new Uint8Array([20, 9, 11, 255]), 1, 1);
  black.colorSpace = THREE.SRGBColorSpace;
  black.needsUpdate = true;
  const light = lights(stage, gfx, black);
  light('alarm');
  const lamp = {
    key: stage.key.intensity,
    rim: stage.rim.intensity,
    env: stage.scene.environmentIntensity,
  };
  const colour = {
    key: stage.key.color.clone(),
    rim: stage.rim.color.clone(),
    fire: new THREE.Color('#ffb070'),
  };

  const from = { key: stage.uKeyD.value.clone(), rim: stage.uRimD.value.clone() };
  const set = new THREE.Group();
  const solid = (color, rough = 0.6) =>
    new THREE.MeshStandardNodeMaterial({ color, roughness: rough, metalness: 0.2 });
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    new THREE.MeshLambertNodeMaterial(),
  );
  // It fades into the dark around him.
  const far = T.positionLocal.xy.length();
  floor.material.colorNode = T.color('#4a4348').mul(T.smoothstep(620, 60, far));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const strips = new THREE.Group();
  const glow = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.6, 0.16, 0.08) });
  for (let i = -4; i <= 4; i++)
    for (const x of [-115, 115]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(5, 1, 70), glow);
      s.position.set(x, 0.5, i * 200);
      strips.add(s);
    }
  // The glass has no light of its own: its frame shows where it is. It has no post on the side of the camera, which
  // looks past there while he comes and goes.
  const frame = new THREE.Group();
  const metal = solid('#5a5f68', 0.35);
  for (const [w, h, x, y] of [
    [4, 226, -105, 113],
    [214, 4, 0, 224],
    [214, 4, 0, 2],
  ]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 5), metal);
    b.position.set(x, y, move.door + 2.5);
    b.receiveShadow = true;
    frame.add(b);
  }
  const pane = new THREE.Mesh(
    new THREE.PlaneGeometry(210, 222),
    new THREE.MeshBasicNodeMaterial({ color: '#8fb4c8', transparent: true, opacity: 0.012 }),
  );
  pane.position.set(0, 113, move.door + 1);
  pane.material.side = THREE.DoubleSide;
  frame.add(pane);
  // From the side the door may be solid round its window: nothing behind it is hidden.
  const door = new THREE.Group();
  for (const [h, y] of [
    [112, 56],
    [38, 205],
  ]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(206, h, 5), metal);
    b.position.set(0, y, move.door + 3.5);
    door.add(b);
  }
  frame.add(door);
  set.add(floor, strips, frame);
  stage.scene.add(set);

  const own = face.update.bind(face);
  const glance = [0, 0];
  face.update = (dt, want) => {
    const out = own(dt, [want[0] + glance[0], want[1] + glance[1]]);
    for (const i of STRONG)
      if (face.extra[i] > out[i]) out[i] = Math.min(TUNING.most, face.extra[i]);
    return out;
  };
  // The recorded movement instead of Human Lab's own. His head's acting lies on top of it.
  m.update = (dt, p, f) => {
    const [x, y, z, yaw] = move.at(now, p);
    Object.assign(m.pos, { x, y, z });
    m.yaw = yaw;
    m.time += dt;
    for (const k in bow) p[m.rig.P[k]] += bow[k];
    m.headAim.fill(0);
    m.headV.fill(0);
    m.lookAt(0, p.slice(), f);
    m.rig.fk(p);
    m.spring(dt);
    return p;
  };
  const PART = Object.fromEntries(
    [
      'jawDrop',
      'nostrilDilator',
      'lipPressor',
      'lipStretcher',
      'upperLipRaiser',
      ...Object.keys(TUNING.tremble),
    ].map((k) => [k, at(k)]),
  );
  const spare = new Float32Array(human.p.length);
  const cam = { off: null, cut: -1, jolt: 0 };
  let view = 'face';
  let whole = false;
  let turn = { ...NOWHERE };
  let now = 0;
  let cut = null;
  let lead = 1;
  let away = false;
  const hitAt = (t) => Math.min(1, (env.impact[Math.floor(t * 50)] ?? 0) / 0.2);
  const talking = (t) =>
    line.sounds.reduce(
      (a, [n, from, to]) =>
        n === 'SIL' ? a : Math.max(a, 1 - Math.max(0, from - t, t - to) / 0.18),
      0,
    );

  function act(t, dt) {
    const p = line.pose(Math.max(0, t));
    face.extra.set(p.face);
    const add = (k, v) => {
      for (const i of PART[k]) face.extra[i] += v;
    };
    const air = breath(t, env.breath);
    const quiet = 1 - talking(t);
    const { gasps, heave } = TUNING;
    const gasping = smooth((t - gasps.from) / 0.4);
    const jaw = TUNING.breath.jaw + (gasps.jaw - TUNING.breath.jaw) * gasping;
    add('jawDrop', (air * jaw + gasping * gasps.open) * quiet);
    add('upperLipRaiser', air * (0.12 + (gasps.lip - 0.12) * gasping) * quiet);
    add('lipStretcher', air * gasps.stretch * gasping * quiet);
    add('nostrilDilator', air * TUNING.breath.nose);
    let shiver = 0;
    for (const [from, long, much] of TREMBLE)
      if (t > from && t < from + long)
        shiver = much * Math.sin((Math.PI * (t - from)) / long) ** 0.5;
    const flutter =
      Math.sin(t * 47) * 0.5 + Math.sin(t * 61 + 1) * 0.3 + Math.sin(t * 29 + 2) * 0.4;
    for (const k in TUNING.tremble)
      add(k, TUNING.tremble[k] * shiver * (0.6 + 0.6 * flutter) * (k === 'chinRaiser' ? quiet : 1));
    let gulp = 0;
    for (const q of SWALLOW) gulp = Math.max(gulp, Math.exp(-(((t - q) / 0.16) ** 2)));
    add('lipPressor', gulp * 0.55 * quiet);
    add('chinRaiser', gulp * 0.4 * quiet);
    for (const q in tongue) tongue[q] = p.tongue[q];
    for (const i of [0, 1]) glance[i] = p.eyes[i] * TUNING.eyes[i];
    if (p.blink && face.bt < 0) face.nextBlink = 0;
    if (AWAKE.some(([a, b]) => t > a && t < b)) face.nextBlink = Math.max(face.nextBlink, 0.3);
    cry.set(p.tears.well, p.tears.right, p.tears.left);

    const head = { ...p.head, bend: p.head.bend + gulp * 0.05 - air * heave.head };
    for (const q in head) {
      bow[`head_${q}`] = head[q] * 0.6;
      bow[`neck_${q}`] = head[q] * 0.4;
    }
    for (const i of [1, 2]) bow[`spine_bend${i}`] = -air * heave.back;
    const [from, to] = TUNING.sees;
    const [x, , z] = move.at(t, spare);
    lab.lookAt(t > from && t < to ? TUNING.her : [x, 156, z + (t > to ? -700 : 700)]);
    lab.step(dt);
  }

  function shine(t) {
    const { every, dark } = TUNING.alarm;
    const beat = dark + (1 - dark) * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / every)) ** 1.6;
    const since = t - TUNING.blast.at;
    const flash = since > 0 ? Math.exp(-since / TUNING.blast.fades) : 0;
    const embers =
      since > 0
        ? Math.exp(-since / TUNING.blast.embers) * (0.7 + 0.3 * Math.sin(t * 31) * Math.sin(t * 17))
        : 0;
    const { key, rim } = stage;
    key.color.copy(colour.key).lerp(colour.fire, Math.min(1, flash + embers));
    key.intensity = lamp.key * ((whole ? 2.4 : 0.95) + 0.12 * beat + 5 * flash + 0.9 * embers);
    rim.intensity = lamp.rim * beat * 1.15;
    if (human.hair?.takes) human.hair.takes.value = whole ? TUNING.hair : 1;
    // The lamps go round with the camera when he has turned to run.
    const way = t > cutOf(view) ? -1 : 1;
    for (const [to, d] of [
      [stage.uKeyD.value, from.key],
      [stage.uRimD.value, from.rim],
    ])
      to.set(d.x * way, d.y, d.z * way);
    stage.scene.environmentRotation.y = way < 0 ? Math.PI : 0;
    stage.uKeyC.value.copy(key.color).multiplyScalar(key.intensity);
    stage.uRimC.value.copy(rim.color).multiplyScalar(rim.intensity);
    stage.scene.environmentIntensity = lamp.env * (0.55 + 0.5 * beat + 1.5 * flash);
    glow.color.setRGB(1.8 * beat, 0.18 * beat, 0.09 * beat);
  }

  function look(t, dt) {
    const s = tuneOf(VIEWS[view], t);
    const aim = new THREE.Vector3(0, whole ? 96 : 159.5, whole ? 0 : 4);
    if (!whole && human.headM) aim.set(0, TUNING.eye, 4).applyMatrix4(human.headM);
    if (!cam.off || cam.cut !== s.i || cam.view !== view) cam.off = aim.clone();
    Object.assign(cam, { cut: s.i, view });
    // It follows him a little late, so that his own movement is seen.
    const far = Math.max(0, cam.off.distanceTo(aim) - 4);
    cam.off.lerp(aim, 1 - Math.exp(-dt * ((whole ? 4.5 : 7) + far * 1.6)));
    cam.jolt = Math.max(cam.jolt * Math.exp(-dt * 7), hitAt(t));
    const heading = t > cutOf(view) ? Math.PI : 0;
    const [c, si] = [Math.cos(m.yaw), Math.sin(m.yaw)];
    const o = cam.off;
    const mid = new THREE.Vector3(
      m.pos.x + (whole ? 0 : o.x * c + o.z * si),
      o.y,
      m.pos.z + (whole ? 0 : -o.x * si + o.z * c),
    );
    const near = s.d / 100;
    const n = (f, q) => Math.sin(t * f + q) * 0.6 + Math.sin(t * f * 2.3 + q * 1.7) * 0.4;
    const { hand, hit, turn: roll } = TUNING.shake;
    const j = cam.jolt * hit * near;
    const camera = stage.camera;
    const a = heading + s.yaw + turn.yaw;
    const narrow = Math.max(1, (whole ? 0.75 : 1.05) / camera.aspect);
    const d = s.d * narrow * turn.zoom;
    const pitch = s.pitch + turn.pitch;
    camera.fov = s.fov;
    camera.position.set(
      mid.x +
        Math.sin(a) * Math.cos(pitch) * d +
        hand * near * n(1.1, 1) +
        j * 0.35 * Math.sin(t * 83),
      Math.max(
        6,
        mid.y + Math.sin(pitch) * d + hand * near * n(0.9, 3) + j * 0.35 * Math.sin(t * 97 + 1),
      ),
      mid.z + Math.cos(a) * Math.cos(pitch) * d,
    );
    camera.lookAt(mid);
    camera.rotateZ(roll * n(0.7, 2) + cam.jolt * 0.02 * Math.sin(t * 71));
    camera.rotateX(cam.jolt * 0.012 * Math.sin(t * 89));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const y = whole ? 88 : mid.y;
    stage.focus(Math.round(m.pos.x), Math.round(y), Math.round(m.pos.z), whole ? 130 : 46);
    set.visible = whole;
    door.visible = view === 'side' && Math.abs(turn.yaw) < 0.4;
    frame.visible = t > 3 && t < 47;
    floor.position.z = m.pos.z;
    strips.position.z = Math.round(m.pos.z / 200) * 200;
  }

  /** Puts him where he is at `t`, as if he had played up to there for `before` seconds. */
  function jump(t, before = TUNING.before) {
    const from = t - before;
    cam.off = null;
    face.nextBlink = 0.7;
    now = from;
    to(t);
  }
  function to(t, unseen = false) {
    while (now < t - 1e-6) {
      const dt = Math.min(TUNING.tick, t - now);
      now += dt;
      human.passing = unseen || now < t - 1e-6;
      act(now, dt);
      shine(now);
      look(now, dt);
    }
  }
  face.auto = true;
  jump(0);
  return {
    ...{ lab, stage, jump, line },
    get now() {
      return now;
    },
    /** True while he is not in the picture: then only the clock and the lamps go on. */
    set away(yes) {
      if (away && !yes) now = Number.NEGATIVE_INFINITY;
      away = yes;
    },
    /** Plays on to `t`. Jumps when that is behind or far ahead. */
    play(t) {
      if (away) {
        now = t;
        shine(t);
      } else if (t < now - 0.02 || t > now + 0.5) jump(t);
      else to(t);
    },
    /**
     * Gets him ready for a cut to `t`, `left` seconds before it. Called for every picture of the last second or half second, it
     * spreads what play() would otherwise do at the cut. Not while he is still in the picture.
     */
    ahead(t, left) {
      const from = t - TUNING.before;
      if (begins({ cut, now }, t)) {
        cut = t;
        cam.off = null;
        face.nextBlink = 0.7;
        now = from;
        lead = Math.max(left, TUNING.tick);
      }
      to(t - behind(left, lead, TUNING.before), true);
    },
    /** Moves the camera round him: { yaw, pitch } in radians, and `zoom` as a share of its distance. */
    get turn() {
      return { ...turn };
    },
    set turn(to) {
      turn = { ...NOWHERE, ...to };
    },
    /** Draws the same moment again after the camera was moved. */
    again() {
      look(now, 0);
    },
    /** 'face', 'body' or 'side'. */
    set view(name) {
      view = name;
      whole = name !== 'face';
      cam.off = null;
    },
  };
}
