import { FACES, MAN, MOVES, READY } from './faces.js';
import { collar, uniform, WORN } from './uniform.js';

const TUNING = {
  /** How quickly one face turns into the next. */
  ease: 9,
  running: 330,
  /** Walked this far (cm), he is put back, so that the numbers stay small. */
  lap: 40000,
  camera: { d: 105, yaw: -0.2, pitch: 0.02, fov: 24 },
  slow: 34,
};
const $ = (id) => document.getElementById(id);
const ALL = [...FACES, ...READY];
const KEY = 'runner-faces';
const names = MOVES.flatMap(([, m]) => Object.values(m));

let emotions = null;
let pick = FACES[0];
/** The face on the sliders. */
let mix = {};
let strength = 1;
let live = null;

/** Chin down at 100%, in radians. */
const CHIN = 0.4;
const base = (f) => ({
  ...(f.mood ? emotions?.[f.mood].face : f.face),
  chin: (f.chin ?? 0) / CHIN,
});
const changed = () => strength !== 1 || JSON.stringify(mix) !== JSON.stringify(base(pick));

function card(f) {
  const b = document.createElement('button');
  b.id = `face-${f.id}`;
  const [i, n, s] = ['img', 'b', 'span'].map((t) => document.createElement(t));
  i.src = `stills/${f.id}.jpg`;
  i.alt = '';
  n.textContent = f.name;
  s.textContent = f.note;
  const frame = document.createElement('i');
  frame.append(i);
  b.append(frame, n, s);
  b.onclick = () => choose(f);
  return b;
}

const rows = [];
function slider(id, label, max, get, set) {
  const row = document.createElement('div');
  row.className = 'row';
  const [l, o, i] = ['label', 'output', 'input'].map((t) => document.createElement(t));
  l.textContent = label;
  Object.assign(i, { type: 'range', id, min: 0, max, step: 0.01 });
  l.htmlFor = o.htmlFor = id;
  const show = () => {
    i.value = get();
    o.textContent = `${Math.round(get() * 100)}%`;
    i.style.setProperty('--p', `${(get() / max) * 100}%`);
  };
  i.oninput = () => {
    set(Number(i.value));
    refresh();
  };
  rows.push(show);
  row.append(l, o, i);
  return row;
}

function refresh() {
  for (const show of rows) show();
  for (const f of ALL) $(`face-${f.id}`).setAttribute('aria-pressed', f === pick);
  $('name').textContent = pick.name + (live && changed() ? ', adjusted' : '');
  $('still').src = `stills/${pick.id}.jpg`;
  try {
    localStorage.setItem(KEY, JSON.stringify(state()));
  } catch {}
}
const state = () => ({ id: pick.id, mix: live && changed() ? mix : null, strength });

function choose(f, from) {
  pick = f;
  mix = from?.mix ?? base(f);
  strength = from?.strength ?? 1;
  refresh();
}

function build() {
  $('made').append(...FACES.map(card));
  $('ready').append(...READY.map(card));
  const s = $('sliders');
  s.append(
    slider(
      'all',
      'Whole expression',
      1.4,
      () => strength,
      (v) => (strength = v),
    ),
  );
  for (const [title, moves] of MOVES) {
    const h = document.createElement('h3');
    h.textContent = title;
    s.append(h);
    for (const [label, k] of Object.entries(moves))
      s.append(
        slider(
          `m-${k}`,
          label,
          1,
          () => mix[k] ?? 0,
          (v) => (mix[k] = v),
        ),
      );
  }
  for (const id of ['pick', 'tune'])
    $(`to-${id}`).onclick = () => {
      for (const q of ['pick', 'tune']) {
        $(q).hidden = q !== id;
        $(`to-${q}`).setAttribute('aria-pressed', q === id);
      }
      $('panel').scrollTop = 0;
    };
  $('undo').onclick = () => choose(pick);
  $('copy').onclick = async () => {
    const on = names
      .filter((k) => mix[k] > 0.005)
      .map((k) => `${k} ${(mix[k] * strength).toFixed(2)}`);
    const text = `Face: ${$('name').textContent}. ${on.join(', ')}`;
    try {
      await navigator.clipboard.writeText(text);
      say('Copied. Paste it in the chat.');
    } catch {
      say(text);
    }
  };
}
let quiet;
function say(t) {
  $('state').textContent = t;
  clearTimeout(quiet);
  quiet = setTimeout(() => ($('state').textContent = ''), 6000);
}

/** The corridor's alarm: white work light in front, red lamp and fire behind. */
function alarm(stage, THREE, T, LIGHTS, picture) {
  LIGHTS.alarm = {
    key: [[-170, 150, 230], 2.7, '#fff0e6'],
    rim: [[190, 130, -170], 9, '#ff3a1c'],
    ...{ env: 'alarm', envI: 0.55, bg: ['#3a1015', '#14060a'], floor: '#23262d', exp: 1.05 },
  };
  const s = new THREE.Scene();
  const flat = (color) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(...color), side: THREE.DoubleSide });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), flat([0.3, 0.07, 0.06])));
  for (const [w, h, at, c] of [
    [16, 12, [0, 2, -40], [22, 7, 2]],
    [9, 7, [-22, 14, 24], [11, 10.5, 10]],
    [3, 16, [26, 8, 6], [14, 1.6, 0.8]],
    [12, 9, [-34, 6, -12], [1.5, 3, 7]],
  ]) {
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(c));
    lamp.position.set(...at);
    lamp.lookAt(0, 0, 0);
    s.add(lamp);
  }
  stage.envs.alarm = stage.pmrem.fromScene(s, 0.02).texture;
  const plain = stage.scene.backgroundNode;
  const aspect = T.uniform(1);
  // Keeps the picture's shape whatever shape the window has.
  const at = T.screenUV
    .sub(0.5)
    .mul(T.vec2(T.min(1, aspect.div(16 / 9)), T.min(1, T.float(16 / 9).div(aspect))))
    .add(0.5);
  const hall = T.vec4(T.texture(picture, at).rgb.mul(0.5), 1);
  return (on) => {
    aspect.value = stage.camera.aspect;
    if (stage.lightName === (on ? 'alarm' : 'studio')) return;
    stage.light(on ? 'alarm' : 'studio');
    stage.scene.backgroundNode = on ? hall : plain;
    stage.scene.background = null;
    stage.pipe.needsUpdate = true;
  };
}

async function start(saved) {
  const [{ HumanLab }, { CameraRig }, { EMOTIONS, expand }, gfx, wardrobe] = await Promise.all(
    ['api', 'controls', 'face', 'gfx', 'wardrobe'].map((f) => import(`./js/${f}.js`)),
  );
  const { LIGHTS, THREE, T } = gfx;
  uniform({ ...gfx, ...wardrobe });
  emotions = EMOTIONS;
  const bow = { head_bend: 0 };
  EMOTIONS.neutral.posture = bow;
  const canvas = $('view');
  const coarse = matchMedia('(pointer:coarse)').matches;
  const lab = await HumanLab.create({
    ...{ canvas, base: './data/', world: false, hairQuality: coarse ? 0.55 : 1 },
    webgl: new URLSearchParams(location.search).get('b') === 'gl',
    onProgress: (f) =>
      ($('state').textContent =
        `Loading the live face, ${Math.round(f * 100)}%. The pictures work already.`),
  });
  lab.load({ ...MAN, clothes: WORN });
  await lab.ready;
  collar(lab.human, gfx);
  const { human, stage } = lab;
  const m = human.motion;
  m.ground = () => 0;
  m.bounds = () => {};
  const picture = await new THREE.TextureLoader().loadAsync('stills/hall.jpg');
  picture.colorSpace = THREE.SRGBColorSpace;
  const light = alarm(stage, THREE, T, LIGHTS, picture);
  const rig = new CameraRig(stage, human, canvas);
  const front = () => {
    Object.assign(rig, TUNING.camera, { mode: 'portrait', go: null });
    rig.yaw += m.yaw;
  };
  const is = (id) => $(id).getAttribute('aria-pressed') === 'true';
  for (const id of ['run', 'look', 'light'])
    $(id).onclick = () => $(id).setAttribute('aria-pressed', !is(id));
  $('front').onclick = front;

  let scale = Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2);
  const fit = () => {
    const r = $('stage').getBoundingClientRect();
    stage.resize(Math.max(1, r.width), Math.max(1, r.height), scale);
  };
  const user = human.face.user;
  let was = m.pos.clone ? m.pos.clone() : { ...m.pos };
  const step = (dt) => {
    m.setMove(is('run') ? [0, 1] : null, is('run') ? TUNING.running : 0);
    if (Math.abs(m.pos.z) > TUNING.lap) {
      m.teleport(0, 0, m.yaw);
      m.speed = TUNING.running;
      rig.cur = null;
      was = { x: 0, y: 0, z: 0 };
    }
    const { chin, ...moves } = mix;
    const want = expand(moves);
    const k = 1 - Math.exp(-dt * TUNING.ease);
    bow.head_bend += ((chin ?? 0) * CHIN - bow.head_bend) * k;
    for (let i = 0; i < want.length; i++) user[i] += (want[i] * strength - user[i]) * k;
    const c = stage.camera.position;
    lab.lookAt(is('look') ? [c.x, c.y, c.z] : [m.pos.x + 60, 150, m.pos.z + 500]);
    lab.step(dt);
    // The camera runs along, so that only the stride moves him in the picture.
    if (rig.cur) {
      rig.cur.x += m.pos.x - was.x;
      rig.cur.z += m.pos.z - was.z;
    }
    was = { x: m.pos.x, y: 0, z: m.pos.z };
    rig.update(dt);
    light(is('light'));
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) human.face.auto = false;
  live = lab;
  const kept = ALL.find((f) => f.id === saved?.id);
  choose(
    kept ?? pick,
    kept ? { mix: saved.mix ?? undefined, strength: saved.strength } : undefined,
  );
  canvas.hidden = false;
  fit();
  front();
  for (let i = 0; i < 40; i++) step(1 / 30);
  stage.render();
  $('still').hidden = true;
  $('tools').hidden = $('tabs').hidden = false;
  say('Live. Drag to turn him, scroll or pinch to zoom.');
  new ResizeObserver(fit).observe($('stage'));
  let last = performance.now();
  let [n, since] = [0, last];
  stage.renderer.setAnimationLoop(() => {
    if (window.faces.pause) return;
    const now = performance.now();
    step(Math.min(0.05, (now - last) / 1000));
    stage.render();
    last = now;
    n++;
    if (now - since > 2000) {
      if ((n * 1000) / (now - since) < TUNING.slow && scale > 0.75) {
        scale = Math.max(0.75, scale * 0.8);
        fit();
      }
      [n, since] = [0, now];
    }
  });
  Object.assign(window.faces, { lab, rig, step, stage, choose, ALL, ready: true });
}

window.faces = { pause: false };
build();
let kept = null;
try {
  kept = JSON.parse(localStorage.getItem(KEY));
} catch {}
const boot = (d) => {
  const saved = d?.id ? d : kept;
  pick = ALL.find((f) => f.id === saved?.id) ?? pick;
  choose(pick);
  window.claude?.hot?.snapshot?.(state);
  start(saved).catch((e) => {
    console.error(e);
    $('state').textContent =
      'The live face could not start in this browser. The pictures still work.';
  });
};
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
