import { BEATS, BREATHS, STRESS, SWALLOW, TEARS, TREMBLE } from './acting.js';
import { TUNING as BODY, reach, stance } from './body.js';
import { him } from './him.js';
import { EXPR } from './js/face.js';
import { lights } from './lights.js';
import { Line } from './talk.js';

/** Plays the 65 seconds of the sealed door: only him, his face or all of him, to the recordings. */
const TUNING = {
  /** Where she is when he looks through the glass, and what he looks at while he runs (cm). */
  her: [0, 158, 620],
  /** Eyes away from what he looks at (radians). */
  eyes: [0.55, 0.38],
  most: 1.5,
  /** In the close picture: this share of his hips' way, and never bent further than this (radians). */
  small: 0.45,
  bent: 0.26,
  /** The middle of the close picture, on his head at rest (cm). */
  eye: 162.5,
  tick: 1 / 48,
  /** Warm-up, so that the stride and the hair have settled (s). */
  before: 1.2,
  pant: 0.67,
  breath: { fold: 0.045, up: 0.09, jaw: 0.13, nose: 0.55 },
  tremble: { chinRaiser: 0.3, lipCornerDepressor: 0.2, innerBrowRaiser: 0.12, lidTightener: 0.12 },
  shake: { hand: 0.35, hit: 7, turn: 0.012 },
  /** The alarm lamp's round (s), and how dark it gets between. */
  alarm: { every: 1.85, dark: 0.22 },
  blast: { at: 40.12, fades: 0.5, embers: 2.6 },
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
  { t: 39.8, d: 52, yaw: 0.15, pitch: 0, fov: 24 },
  { t: 42, d: 58, yaw: 0.16, pitch: 0, fov: 24 },
  { t: 43.6, d: 66, yaw: 0.2, pitch: 0, fov: 24 },
  { t: 43.9, d: 84, yaw: -0.2, pitch: 0.02, fov: 24, cut: true },
  { t: 54, d: 70, yaw: -0.16, pitch: 0, fov: 24 },
  { t: 65, d: 56, yaw: -0.12, pitch: 0, fov: 24 },
];
const WHOLE = [
  { t: 0, d: 440, yaw: 0.5, pitch: 0.03, fov: 28 },
  { t: 5, d: 400, yaw: 0.7, pitch: 0.02, fov: 28 },
  { t: 12, d: 350, yaw: 0.8, pitch: 0.02, fov: 28 },
  { t: 30, d: 320, yaw: 0.72, pitch: 0.02, fov: 28 },
  { t: 39.5, d: 330, yaw: 0.7, pitch: 0.02, fov: 28 },
  { t: 43.6, d: 380, yaw: 0.8, pitch: 0.02, fov: 28 },
  { t: 43.9, d: 430, yaw: -0.5, pitch: 0.03, fov: 28, cut: true },
  { t: 65, d: 360, yaw: -0.3, pitch: 0.02, fov: 28 },
];
/** The camera changes sides (s). */
const CUT = 43.9;
/** He looks over his shoulder from, to (s). */
const BACK = [45.95, 47.05];

const smooth = (x) => {
  const q = Math.min(1, Math.max(0, x));
  return q * q * (3 - 2 * q);
};
const at = (n) => EXPR.flatMap((e, i) => (e === n || e.startsWith(`${n}_`) ? [i] : []));
const STRONG = ['brow', 'inner', 'outer', 'cheekRaiser', 'nose', 'nasolabial'].flatMap((n) =>
  EXPR.flatMap((e, i) => (e.startsWith(n) ? [i] : [])),
);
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
export function breath(t) {
  for (const [from, full, out, deep] of BREATHS)
    if (t >= from && t < out)
      return (
        deep *
        (t < full ? smooth((t - from) / (full - from)) : 1 - smooth((t - full) / (out - full)))
      );
  if (t < BREATHS.at(-1)[2]) return 0;
  return 0.75 * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / TUNING.pant));
}

export async function scene(canvas, gfx, { webgl, progress, lines, env }) {
  const { THREE, T } = gfx;
  const { lab, bow, cry, tongue } = await him(canvas, gfx, { webgl, progress });
  const { human, stage } = lab;
  const { face, motion: m } = human;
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
  // The glass has no light of its own: its frame shows where it is.
  const frame = new THREE.Group();
  const metal = solid('#5a5f68', 0.35);
  for (const [w, h, x, y] of [
    [4, 226, -105, 113],
    [4, 226, 105, 113],
    [214, 4, 0, 224],
    [214, 4, 0, 2],
  ]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 5), metal);
    b.position.set(x, y, BODY.glass + 2.5);
    b.receiveShadow = true;
    frame.add(b);
  }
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
  m.user = { hips: [0, 0, 0], feet: { l: [0, 0, 0], r: [0, 0, 0] }, head: null };
  m.fidget = 0.6;
  const PART = Object.fromEntries(
    [
      'jawDrop',
      'nostrilDilator',
      'lipPressor',
      'upperLipRaiser',
      ...Object.keys(TUNING.tremble),
    ].map((k) => [k, at(k)]),
  );
  const hands = { l: null, r: null };
  const cam = { off: null, cut: -1, jolt: 0 };
  let whole = false;
  let now = 0;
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
    const air = breath(t);
    const quiet = 1 - talking(t);
    add('jawDrop', air * TUNING.breath.jaw * quiet);
    add('upperLipRaiser', air * 0.12 * quiet);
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
    cry.set(p.tears.well, p.tears.right, p.tears.left);

    const s = stance(t);
    if (!whole) s.fold = Math.min(s.fold, TUNING.bent);
    const running = t < BODY.brakes || t > BODY.leaves;
    const head = { ...p.head, bend: p.head.bend + gulp * 0.05 - air * 0.03 };
    for (const q in head) {
      bow[`head_${q}`] = head[q] * 0.6;
      bow[`neck_${q}`] = head[q] * 0.4;
    }
    bow.spine_bend0 = s.fold * 0.5;
    bow.spine_bend1 = s.fold * 0.5 - air * TUNING.breath.fold;
    bow.spine_lean0 = s.lean;
    bow.spine_twist1 = s.turn;
    bow.clav = s.up + air * TUNING.breath.up;
    // Up close he may not leave the picture.
    m.user.hips = s.hips.map((v) => v * (whole ? 1 : TUNING.small));

    m.setMove(running ? [0, t < BODY.brakes ? 1 : -1] : null, running ? BODY.running : 0);
    m.align = t > BODY.brakes + 0.75 && !running ? { x: 0, z: 0, yaw: 0 } : null;
    for (const side of 'lr') {
      const want = reach(side, t);
      if (!want) {
        m.reach[side] = null;
        if (m.reachW[side] < 0.05) hands[side] = null;
        continue;
      }
      const h = hands[side] ?? want;
      const k = 1 - Math.exp(-dt * want.rate);
      for (const q of ['pos', 'palm', 'fwd']) h[q] = h[q].map((v, i) => v + (want[q][i] - v) * k);
      m.reach[side] = { ...want, ...h, hand: want.hand, rate: want.rate, w: 1 };
      hands[side] = { pos: h.pos, palm: h.palm, fwd: h.fwd };
    }
    // She stays in his eyes until he has turned all the way.
    const ahead = [m.pos.x, 156, m.pos.z + (t > 20 ? -700 : 700)];
    const back = [m.pos.x + 420, 156, m.pos.z + 130];
    const seen = t > 5.3 && t < 43.55;
    lab.lookAt(t > BACK[0] && t < BACK[1] ? back : seen ? TUNING.her : ahead);
    lab.step(dt);
  }

  function shine(t) {
    const { every, dark } = TUNING.alarm;
    const beat = dark + (1 - dark) * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / every)) ** 1.6;
    const since = t - TUNING.blast.at;
    const flash = since > 0 ? Math.exp(-since / TUNING.blast.fades) : 0;
    const embers =
      since > 0 && t < 44
        ? Math.exp(-since / TUNING.blast.embers) * (0.7 + 0.3 * Math.sin(t * 31) * Math.sin(t * 17))
        : 0;
    const { key, rim } = stage;
    key.color.copy(colour.key).lerp(colour.fire, Math.min(1, flash + embers));
    key.intensity = lamp.key * ((whole ? 2.4 : 0.95) + 0.12 * beat + 5 * flash + 0.9 * embers);
    rim.intensity = lamp.rim * beat * 1.15;
    // The lamps go round with the camera when he has turned to run.
    const way = t > CUT ? -1 : 1;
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
    const s = tuneOf(whole ? WHOLE : FACE, t);
    const aim = new THREE.Vector3(0, whole ? 98 : 159.5, whole ? 0 : 4);
    if (!whole && human.headM) aim.set(0, TUNING.eye, 4).applyMatrix4(human.headM);
    if (!cam.off || cam.cut !== s.i || cam.whole !== whole) cam.off = aim.clone();
    Object.assign(cam, { cut: s.i, whole });
    // It follows him a little late, so that his own movement is seen.
    const far = Math.max(0, cam.off.distanceTo(aim) - 4);
    cam.off.lerp(aim, 1 - Math.exp(-dt * (4.5 + far * 1.6)));
    cam.jolt = Math.max(cam.jolt * Math.exp(-dt * 7), hitAt(t));
    const heading = t > CUT ? Math.PI : 0;
    const [c, si] = [Math.cos(m.yaw), Math.sin(m.yaw)];
    const o = cam.off;
    const mid = new THREE.Vector3(
      m.pos.x + (whole ? 0 : o.x * c + o.z * si),
      o.y,
      m.pos.z + (whole ? 0 : -o.x * si + o.z * c),
    );
    const near = s.d / 100;
    const n = (f, q) => Math.sin(t * f + q) * 0.6 + Math.sin(t * f * 2.3 + q * 1.7) * 0.4;
    const { hand, hit, turn } = TUNING.shake;
    const j = cam.jolt * hit * near;
    const camera = stage.camera;
    const a = heading + s.yaw;
    const narrow = Math.max(1, (whole ? 0.75 : 1.05) / camera.aspect);
    const d = s.d * narrow;
    camera.fov = s.fov;
    camera.position.set(
      mid.x +
        Math.sin(a) * Math.cos(s.pitch) * d +
        hand * near * n(1.1, 1) +
        j * 0.35 * Math.sin(t * 83),
      Math.max(
        6,
        mid.y + Math.sin(s.pitch) * d + hand * near * n(0.9, 3) + j * 0.35 * Math.sin(t * 97 + 1),
      ),
      mid.z + Math.cos(a) * Math.cos(s.pitch) * d,
    );
    camera.lookAt(mid);
    camera.rotateZ(turn * n(0.7, 2) + cam.jolt * 0.02 * Math.sin(t * 71));
    camera.rotateX(cam.jolt * 0.012 * Math.sin(t * 89));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const y = whole ? 88 : mid.y;
    stage.focus(Math.round(m.pos.x), Math.round(y), Math.round(m.pos.z), whole ? 130 : 46);
    set.visible = whole;
    frame.visible = t > 3 && t < 44.5;
    floor.position.z = m.pos.z;
    strips.position.z = Math.round(m.pos.z / 200) * 200;
  }

  /** Puts him where he is at `t`, as if he had played up to there. */
  function jump(t) {
    const from = t - TUNING.before;
    const turned = from > 44.2;
    // Braking takes speed² / (2 · 340) cm.
    const z =
      from < BODY.brakes ? -(BODY.running * (BODY.brakes - from) + BODY.running ** 2 / 680) : 0;
    m.teleport(0, turned ? -300 : z, turned ? Math.PI : 0);
    m.speed = from < BODY.brakes || from > BODY.leaves + 0.5 ? BODY.running : 0;
    m.lean = [0, 0];
    hands.l = hands.r = cam.off = null;
    face.nextBlink = 0.7;
    now = from;
    to(t);
  }
  function to(t) {
    while (now < t - 1e-6) {
      const dt = Math.min(TUNING.tick, t - now);
      now += dt;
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
    /** Plays on to `t`. Jumps when that is behind or far ahead. */
    play(t) {
      if (t < now - 0.02 || t > now + 0.5) jump(t);
      else to(t);
    },
    set whole(on) {
      whole = on;
      cam.off = null;
    },
  };
}
