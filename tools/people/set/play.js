import { acts } from '../acts.js';
import { contact } from '../contact.js';
import * as gfx from '../js/gfx.js';
import { instead, moves } from '../moves.js';
import { scene } from '../scene.js';
import { suited } from '../suited.js';
import { voice } from '../voice.js';
import { HIS } from './beside.js';
import { crew } from './crew.js';
import { film } from './film.js';
import { finish } from './finish.js';
import { gaze } from './gaze.js';
import { hands } from './hands.js';
import { haze } from './haze.js';
import { lit } from './lit.js';
import { build } from './set.js';
import { SHOTS, secondOf, shotAt } from './shots.js';

/**
 * Puts the man of ../scene.js into the set. Nothing of his is changed: he plays as in his own page, and this only takes
 * away the plain floor and frame he had there, moves the camera, and lights him with what is in the set (lit.js).
 */
/** Close pictures that stay sharp to the end of the hallway. */
const SHARP = new Set(['10b', '39', '45a']);
const TUNING = {
  /** How high his eyes are in his head's own measure (cm). */
  eyes: 163,
  end: 67.4,
  /** He has moved for so long when a picture begins, so that hair and cloth hang right (s). */
  settles: 0.25,
  near: 4,
  far: 45000,
  /** Out in the open hall the sun lights people, and the planet from below (towards the light; colour; strength). */
  sun: { from: [-0.75, 0.55, -0.3], colour: '#fff1df', much: 4.6 },
  planet: { from: [0.5, -0.6, 0.35], colour: '#5f8fd0', much: 1.3 },
  shade: 0.45,
  /**
   * What his skin and eyes mirror on a normal evening, when nothing is red: a grey hallway with white lamps along the
   * roof and both walls. `lamps`: width, length, place (m), brightness.
   */
  evening: {
    walls: 0.16,
    much: 0.42,
    /** This share of the lamps comes from one side; the rest is soft, because they hang all along the roof. */
    hard: 0.5,
    lamps: [
      ...[-24, -12, 0, 12, 24].map((z) => [5, 7, [0, 14, z], 7]),
      ...[-18, -6, 6, 18].flatMap((z) => [-12, 12].map((x) => [0.5, 9, [x, 5, z], 4])),
    ],
  },
  /** His hair takes this share of the lamps. */
  hair: 0.3,
  /** This share of the shine on his skin is left: more of it breaks into hard white dots that flicker. */
  shine: 0.42,
  /** Where the light of a `flash` comes from: ahead of him, and from above. */
  flash: [0.35, 0.5, 1],
  /** How strongly it lights the hallway, for each unit of its light on him. */
  flashes: 0.5,
  /** How far up and down a drag may look. */
  pitch: [-1.2, 1.2],
  /** The view from out in the hall: it looks from the open hall to his door. */
  room: { eye: [420, 420, 1010], aim: [-160, 190, 80], fov: 62 },
};

/** What lit.js wants to know of look.js. */
const LIGHTS = [
  ...['strip', 'lamp', 'beacon', 'open', 'glass', 'sign', 'exit', 'burst'],
  ...['burstAt', 'exitAt', 'dead', 'calm', 'hit', 'flicker'],
];

/** The folder of the page that holds him and the set. */
const HOME = new URL('../', import.meta.url).href;

export async function play(canvas, { webgl, progress, lines, env }) {
  const { THREE } = gfx;
  const [s, path] = await Promise.all([
    scene(canvas, gfx, { webgl, progress, lines, env, moves: `${HOME}moves.bin` }),
    moves(`${HOME}moves.bin`),
  ]);
  const skin = s.lab.human.headPart.mesh.material;
  skin.hl.spec = gfx.T.float(skin.hl.spec).mul(TUNING.shine);
  skin.needsUpdate = true;
  // The seconds at the beginning of his own scene are all fear: a quiet picture leaves them out (`acted` in shots.js).
  let acted = 1;
  const pose = s.line.pose.bind(s.line);
  s.line.pose = (t) => {
    const p = pose(t);
    if (acted < 1) p.face.set(p.face.map((v) => v * acted));
    return p;
  };
  const say = voice(s.line);
  const own = acts(s.lab.human, gfx, path, () => s.now);
  const left = hands(gfx, s.lab, path, env.breath);
  const set = await build(gfx, { ...left, base: `${HOME}set/` });
  const { stage } = s;
  stage.sees = gaze(gfx, s.lab.human.eyes);
  const plain = stage.scene.children.find(
    (c) => c.children?.[0]?.geometry?.parameters?.width === 1600,
  );
  if (!plain) throw new Error('The practice room of scene.js is not where it was.');
  stage.scene.remove(plain);
  stage.scene.add(set.group);
  finish(stage, gfx);
  const air = haze(stage, gfx, set.look);
  const kneels = moved(s, own);
  const { where } = kneels;
  const shot = film(where, TUNING.end);
  const { camera } = stage;
  const [eye, aim, him] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  /** Where the set has him when he is not in the picture: the floor mirrors him nowhere. */
  const gone = new THREE.Vector3(1e5, -1e5, 0);
  let view = 'film';
  let turn = { yaw: 0, pitch: 0 };
  let close = null;
  let cut = -1;
  let given = null;
  const fire = new THREE.Color();
  let last = null;
  let fresh = false;
  const still = new Map();
  const shown = (t) => {
    if (out.forced) return out.forced;
    if (view === 'room') return TUNING.room;
    const c = shot(t, set.shake(t));
    if (c.cut !== cut) turn = { yaw: 0, pitch: 0 };
    cut = c.cut;
    return c;
  };
  /** The lights of the set as plain values, for lit.js. */
  const lights = () => {
    for (const n of LIGHTS) values[n] = set.look.u[n].value;
    return values;
  };
  const values = {};
  /** How bright his surroundings are in his own page, where the alarm beats. */
  const around = stage.scene.environmentIntensity;
  const exposed = stage.exposure.value;
  const [red, white] = [stage.scene.environment, evening(gfx, stage)];
  // What is all round him changes with the shot, the small ship's included. One node takes over whichever picture is asked for:
  // left to itself, three.js makes every material anew at the change, a tenth of a second at the cut.
  const round = gfx.T.pmremTexture(red);
  stage.scene.environmentNode = round;
  Object.defineProperty(stage.scene, 'environment', {
    get: () => round.value,
    set: (map) => {
      if (map !== round.value) round.value = map;
    },
  });
  const surround = (map) => {
    stage.scene.environment = map;
  };
  surround(red);
  const others = await crew(gfx, s.lab, path);
  stage.scene.add(others.group);
  await suited(s);
  // Dark under shoes, knees and hands, his and the crowd's.
  const touch = contact(gfx, {
    human: s.lab.human,
    crew: others.figures,
    bones: others.bones,
    camera: stage.camera,
  });
  stage.scene.add(touch.mesh);
  stage.rush.who({ human: s.lab.human, crew: others.figures, bones: others.bones });
  const head = new THREE.Vector3();
  const out = {
    s,
    air,
    set,
    others,
    where,
    ...{ say, own },
    /** The row of his mouth track for this moment (joined/mouth), or null. */
    cue: null,
    /**
     * A camera in place of the film's: { eye, aim, fov, near, open, roll }. It may also say how things are: `clock` is
     * the set's own second when that is not his, `crowd` who else is there (crew.js), `state` what set.js calls given,
     * and `clean` is true while nobody has touched the glass.
     */
    forced: null,
    /** Puts picture `id` of shots.js on, at share `k` of it; `sec` as in shotAt. */
    shot(id, k, sec) {
      const { near = false, pose = id, eyes, t: span, alone, without } = SHOTS[id];
      // Without him nothing of him is touched: he may be getting ready for the next picture.
      if (alone) {
        const { t, forced } = shotAt(id, k, { where, eyes: null, sec });
        out.forced = forced;
        out.place(t);
        return;
      }
      prepare(id);
      s.away = !!without;
      // Where his eyes are in the middle of a picture is found once.
      if (eyes === 'still' && !still.has(id)) {
        fresh = true;
        go((span[0] + span[1]) / 2, near, pose, 0.5);
        still.set(id, left.eyes());
        fresh = true;
      }
      const t = secondOf(id, k, sec);
      go(t, near, pose, k);
      const { forced } = shotAt(id, k, {
        ...{ where, sec },
        eyes: eyes === 'still' ? still.get(id) : left.eyes(),
      });
      out.forced = forced;
      out.place(t);
    },
    /** He plays nothing of ours: somebody else moves him from here on. */
    rest() {
      s.away = false;
      acted = 1;
      instead.at = null;
      kneels.on({ t: [0] });
      out.cue = null;
      last = null;
      fresh = false;
    },
    /**
     * Gets him ready for picture `id`, which begins in `rest` seconds, while a picture without him is shown: he plays
     * towards it in small steps. `since`: it begins so many seconds later in his own time.
     */
    ahead(id, rest, since = 0) {
      const { near = false, pose = id, t: span, without } = SHOTS[id];
      prepare(id);
      if (near !== close) {
        s.view = near ? 'face' : 'body';
        close = near;
      }
      s.away = !!without;
      if (without) return;
      own.act(pose, 0);
      say(null);
      s.ahead(span[0] + since, rest);
      fresh = false;
    },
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
      go(t, view === 'face' || c.near, c.pose, c.share);
      out.place(t);
    },
    /** The camera and the set for `t`, with him as he is. */
    place(t) {
      const c = shown(t);
      const [x, , z] = where(t);
      if (c.alone || c.without) him.set(0, 0, -1e5);
      else him.set(x, 0, z);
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
      const when = c.clock ?? t;
      left.play(t, { clean: c.clean ?? when < 5 });
      set.look.u.face.value.set(...left.eyes());
      const state = { ...c.state };
      if (c.flash) {
        const { from, to, s: share, much } = c.flash;
        const colour = new THREE.Color(from).lerp(fire.set(to), share);
        const at = TUNING.flash.map((v, i) =>
          i === 0 ? v * 260 : i === 1 ? 190 : him.z + 330 * v,
        );
        state.flash = { colour, much: much * TUNING.flashes, at };
      }
      set.play(when, eye, c.alone || c.without ? gone : him, way, state);
      s.lab.human.group.visible = !c.alone && !c.without;
      others.play(c.crowd ? t - c.crowd.at : when, c.crowd ?? 'none');
      light(t, close);
      stage.exposure.value = exposed * (c.exposure ?? 1);
    },
    draw() {
      touch.play();
      const { lens, rush, camera } = stage;
      const { human } = s.lab;
      const { id = null, t = 0 } = out.moment ?? {};
      // In 45a the prints on his window would go soft with the hallway behind them, in 10b the two who are thrown, in 39 his face in the glass.
      lens.use(close && !out.nolens && !SHARP.has(id));
      if (lens.on.value) {
        head.set(0, TUNING.eyes, 8).applyMatrix4(human.headM).applyMatrix4(human.group.matrixWorld);
        camera.updateMatrixWorld();
        lens.face.value = Math.max(20, -head.applyMatrix4(camera.matrixWorldInverse).z);
      }
      rush.play(id, t, out.norush ? 0 : 1);
      // Seen from outside, his face is behind the glass, and what the glass mirrors is far behind the camera.
      lens.fov(camera.fov);
      set.soften(camera.position.z > HIS.pane ? lens.far() : 0);
      set.reflect(stage);
      stage.sees(camera);
      stage.render();
    },
  };

  /** Plays him to second `t` as he is in picture `pose` at share `share` of it. `near`: his face is the picture. */
  function go(t, near, pose, share) {
    if (near !== close) {
      s.view = near ? 'face' : 'body';
      close = near;
    }
    // light() works on what his own page gives: put that back first, because it isn't set anew for the same moment.
    if (given) lamps(given);
    own.act(pose, share);
    say(out.cue);
    if (fresh && !SHOTS[last]?.without) s.jump(t, TUNING.settles);
    s.play(t);
    fresh = false;
    // His hair takes as little of the strong lamps close by as from afar, or it turns grey between two pictures.
    const { hair } = s.lab.human;
    if (hair?.takes) hair.takes.value = TUNING.hair;
    given = lampsNow();
  }
  /** What he does in picture `id`: his own movement of it, his arms, and whether he begins anew. */
  function prepare(id) {
    const { run, t: span } = SHOTS[id];
    acted = SHOTS[id].acted ?? 1;
    instead.at = run ? (t, p) => others.him(t - span[0], run, p) : null;
    kneels.on(SHOTS[id]);
    fresh ||= last !== id;
    last = id;
  }

  function lampsNow() {
    const { key, rim, scene: all } = stage;
    const env = all.environmentIntensity;
    return {
      key: key.intensity,
      rim: rim.intensity,
      tint: [key.color.clone(), rim.color.clone()],
      env,
    };
  }
  function lamps({ key, rim, tint, env }) {
    [stage.key.intensity, stage.rim.intensity] = [key, rim];
    stage.key.color.copy(tint[0]);
    stage.rim.color.copy(tint[1]);
    stage.scene.environmentIntensity = env;
  }

  function light(t, near) {
    const { key, rim } = stage;
    lamps(given);
    if (shown(t).open) {
      const [day, below] = [TUNING.sun, TUNING.planet];
      for (const [lamp, to, d] of [
        [key, stage.uKeyD.value, day],
        [rim, stage.uRimD.value, below],
      ]) {
        to.set(...d.from).normalize();
        lamp.color.set(d.colour);
        lamp.intensity = d.much;
      }
      stage.scene.environmentIntensity *= TUNING.shade;
      stage.uKeyC.value.copy(key.color).multiplyScalar(key.intensity);
      stage.uRimC.value.copy(rim.color).multiplyScalar(rim.intensity);
      stage.focus(Math.round(eye.x), Math.round(eye.y), Math.round(eye.z), 700);
      return;
    }
    const now = lit([him.x, him.y, him.z], lights(), eye);
    for (const [lamp, to, { way, colour }] of [
      [key, stage.uKeyD.value, now.front],
      [rim, stage.uRimD.value, now.back],
    ]) {
      to.set(...way);
      const most = Math.max(...colour, 1e-6);
      lamp.color.setRGB(...colour.map((v) => v / most));
      lamp.intensity = most;
    }
    const calm = !!shown(t).state?.calm;
    surround(calm ? white : red);
    stage.scene.environmentIntensity =
      Math.max(...now.around) * (calm ? TUNING.evening.much : around);
    if (calm) key.intensity *= TUNING.evening.hard;
    // What bursts in the hall ahead lights him from there.
    const { flash } = shown(t);
    if (flash) {
      key.color.set(flash.from).lerp(fire.set(flash.to), flash.s);
      key.intensity = flash.much;
      stage.uKeyD.value.set(...TUNING.flash).normalize();
    }
    // The sun that falls through his window, if this picture wants it.
    const { sunny } = shown(t);
    if (sunny) {
      key.color.set(TUNING.sun.colour);
      key.intensity = sunny;
      stage.uKeyD.value.set(...set.look.sun).normalize();
    }
    stage.uKeyC.value.copy(key.color).multiplyScalar(key.intensity);
    stage.uRimC.value.copy(rim.color).multiplyScalar(rim.intensity);
    stage.focus(Math.round(him.x), near ? 158 : 88, Math.round(him.z), near ? 46 : 130);
  }
  out.at(0);
  return out;
}

/** The hallway on a normal evening as a picture of all that is round him. */
function evening({ THREE }, stage) {
  const { walls, lamps } = TUNING.evening;
  const flat = (v) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide });
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), flat(walls)));
  for (const [w, h, at, v] of lamps) {
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(v));
    lamp.position.set(...at);
    lamp.lookAt(0, 0, 0);
    room.add(lamp);
  }
  return stage.pmrem.fromScene(room, 0.02).texture;
}

/**
 * He is thrown down in front of his door: the movement of his fall (fall.js), turned round towards the door, while the
 * wind drags him there. Returns { on, where }: `on(shot)` begins it or ends it; `where(t)` is his place.
 * `kneels` of a picture is { z: where he comes to rest, drag: how far the wind pulls him, till: until which second of the
 * picture, sees: what he looks at }. Its `t` counts from the blast of his fall, and `rests` is when he lies still.
 */
function moved(s, own) {
  const { human } = s.lab;
  const m = human.motion;
  let [how, first] = [null, 0];
  const BLAST = 44.4;
  const known = new Map();
  let sees = null;
  const turned = ([x, y, z, yaw], t) => {
    const [x0, , z0] = how.begins;
    const k = Math.min(1, Math.max(0, (t - first) / how.till));
    const left = how.drag * (1 - k * (2 - k));
    return [x0 - x, y, z0 - z + how.z - how.falls - left, yaw - Math.PI];
  };
  const update = m.update.bind(m);
  m.update = (dt, out, f) => {
    const p = update(dt, out, f);
    if (!how) return p;
    const { x, y, z } = m.pos;
    const [a, b, c, d] = turned([x, y, z, m.yaw], s.now);
    Object.assign(m.pos, { x: a, y: b, z: c });
    m.yaw = d;
    return p;
  };
  const look = s.lab.lookAt.bind(s.lab);
  s.lab.lookAt = (v) => look(how ? how.sees : (sees ?? v));
  return {
    on({ kneels = null, t: [from], rests = 0, pose, sees: at = null }) {
      how = null;
      sees = at;
      if (!kneels) return;
      own.act(pose, 0);
      // To go back to the blast is dear (fall.js begins anew), so each fall is looked up once.
      if (!known.has(kneels)) {
        const begins = [...own.where(BLAST)];
        known.set(kneels, { ...kneels, begins, falls: begins[2] - own.where(from + rests)[2] });
      }
      how = known.get(kneels);
      first = from;
    },
    where: (t) => (how ? turned(own.where(t), t) : own.where(t)),
  };
}
