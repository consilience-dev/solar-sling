import { brows } from './brows.js';
import { eyes as gaze } from './eyes.js';
import { FACES, MOVES, READY } from './faces.js';
import { locks, prepare } from './haircut.js';
import { EMOTIONS, EXPR, expand } from './js/face.js';
import { LOOKS, lights } from './lights.js';
import { LINES } from './lines.js';
import { AVERAGE, bonesOf, manOf, nameOf, PARTS, person, roll, Shelf, SKIN } from './make.js';
import { aging, MEN, recipeOf } from './men.js';
import { mouth } from './mouth.js';
import { real } from './real.js';
import { scanned } from './scan.js';
import { skin, tintOf } from './skin.js';
import { Line } from './talk.js';
import { tears } from './tears.js';
import { collar, uniform, WORN } from './uniform.js';

const TUNING = {
  /** How quickly one face turns into the next. */
  ease: 9,
  running: 330,
  /** Walked this far (cm), he is put back, so that the numbers stay small. */
  lap: 40000,
  /** Near enough to see pores. */
  close: { d: 44, yaw: -0.3, pitch: 0.02, fov: 20 },
  camera: { d: 88, yaw: -0.2, pitch: 0.02, fov: 24 },
  slow: 34,
  /** The furthest the eyes and the head go, in radians: to the side, and up or down. */
  eyes: [0.55, 0.38],
  head: { turn: 0.6, tilt: 0.35, chin: 0.45 },
  steps: 60,
  /** The furthest a movement goes. Human Lab stops at 1.15, which is too tame for a shout. */
  most: 1.5,
  /** Into and out of a line (s), and how long he keeps looking after it. */
  talk: { in: 0.2, out: 0.5 },
};
const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...inside) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...inside);
  return e;
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, Number(x) || 0));
const ALL = [...FACES, ...READY];
/** Movements that may go past the usual end. */
const STRONG = EXPR.flatMap((n, i) =>
  /^(brow|innerBrow|outerBrow|cheekRaiser|noseWrinkler|nasolabial)/.test(n) ? [i] : [],
);
const KEY = 'runner-faces';
const TABS = ['make', 'talk', 'man', 'pick', 'tune'];
/** A saved face's picture: its size in pixels. */
const PICTURE = 200;

/** A face's movements, each side by itself, by Human Lab's names. */
const sided = (moves) =>
  Object.fromEntries([...expand(moves)].map((v, i) => [EXPR[i], v]).filter(([, v]) => v > 0));
const fresh = (f) => ({
  id: f.id,
  mix: sided(f.mood ? EMOTIONS[f.mood].face : f.face),
  strength: 1,
  head: { turn: 0, tilt: 0, chin: (f.chin ?? 0) / TUNING.head.chin },
  look: 'you',
  eyes: [0, 0],
  tears: { well: 0, right: 0, left: 0 },
});
/** `person` is who the face maker made. He is shown while `man` is 'made'. */
/** Shades for the runner, as Human Lab counts skin tone. */
const SHADES = {
  light: { name: 'Light brown', tone: 3.9 },
  brown: { name: 'Brown', tone: 4.6 },
  deep: { name: 'Deep brown', tone: 5.6 },
};
let now = { man: 'thirties', person: null, ...fresh(FACES.find((f) => f.id === 'scared-focused')) };
const past = [];
let live = null;
let blendFrom = null;

const pick = () => ALL.find((f) => f.id === now.id) ?? FACES[0];
const plain = ({ mix, strength, head, look, tears }) =>
  JSON.stringify([
    Object.entries(mix)
      .filter(([, v]) => v > 0)
      .sort(),
    strength,
    head,
    look,
    tears,
  ]);
const changed = () => plain(now) !== plain(fresh(pick()));

/** Before a change, so that Undo can go back to it. */
function keep() {
  const s = JSON.stringify(now);
  if (past.at(-1) !== s) past.push(s);
  if (past.length > TUNING.steps) past.shift();
}

function card(f, go) {
  const b = make('button', { type: 'button', id: `card-${f.id}`, onclick: go });
  b.append(
    make('i', {}, make('img', { src: `stills/${f.id}.jpg`, alt: '' })),
    make('b', { textContent: f.name }),
    make('span', { textContent: f.note }),
  );
  return b;
}

const shows = [];
function range(id, min, max, get, set, label) {
  const i = make('input', { type: 'range', id, min, max, step: 0.01 });
  if (label) i.ariaLabel = label;
  i.onpointerdown = i.onkeydown = keep;
  i.oninput = () => {
    blendFrom = null;
    set(Number(i.value));
    refresh();
  };
  shows.push(() => {
    i.value = get();
    i.style.setProperty('--p', `${((get() - min) / (max - min)) * 100}%`);
  });
  return i;
}
const percent = (v) => `${Math.round(v * 100)}%`;
function slider(id, label, min, max, get, set) {
  const o = make('output');
  o.htmlFor = id;
  shows.push(() => (o.textContent = percent(get())));
  const l = make('label', { textContent: label });
  l.htmlFor = id;
  return make('div', { className: 'row' }, l, o, range(id, min, max, get, set));
}
/** One movement: a slider for the whole face and, where it has sides, one for each. */
function mover(label, key) {
  const all = EXPR.filter((n) => n === key || n.startsWith(`${key}_`));
  const of = (side) => all.filter((n) => n.startsWith(`${key}_${side}`));
  const top = (list) => Math.max(...list.map((n) => now.mix[n] ?? 0));
  const put = (list) => (v) => {
    for (const n of list) now.mix[n] = v;
  };
  const row = slider(`m-${key}`, label, 0, 1, () => top(all), put(all));
  // His right side is on the left of the picture.
  const [l, r] = [of('R'), of('L')];
  if (!l.length) return row;
  const two = make(
    'div',
    { className: 'two' },
    range(`l-${key}`, 0, 1, () => top(l), put(l), `${label}, left of the picture`),
    range(`r-${key}`, 0, 1, () => top(r), put(r), `${label}, right of the picture`),
  );
  const out = row.querySelector('output');
  shows.push(() => {
    const on = apart();
    two.hidden = !on;
    row.querySelector(':scope > input').hidden = on;
    if (on) out.textContent = `${percent(top(l))}, ${percent(top(r))}`;
  });
  row.append(two);
  return row;
}
const pressed = (id) => $(id).getAttribute('aria-pressed') === 'true';
const press = (id, on) => $(id).setAttribute('aria-pressed', Boolean(on));
const apart = () => pressed('apart');

/** Everything needed to make this face again, as text. */
function code() {
  const round = (v) => Math.round(v * 1000) / 1000;
  const set = Object.entries(now.mix).map(([k, v]) => [k, round(Math.min(1.15, v * now.strength))]);
  const man = MEN.find((m) => m.id === now.man)?.name ?? 'A made face';
  const all = {
    v: 2,
    man: now.man,
    ...(now.man === 'made' ? { person: now.person } : {}),
    from: now.id,
    set: Object.fromEntries(set.filter(([, v]) => v > 0)),
    head: Object.fromEntries(Object.entries(now.head).map(([k, v]) => [k, round(v)])),
    look: now.look,
    eyes: now.eyes.map(round),
    tears: now.tears,
    shade: now.shade ?? 'brown',
  };
  if (now.man === 'made') return `Face "${now.called ?? 'A made face'}" ${JSON.stringify(all)}`;
  return `${man}, ${pick().name}${changed() ? ', adjusted' : ''} ${JSON.stringify(all)}`;
}
/** Takes such a text, or what an earlier visit left, and keeps only what makes sense. */
function read(o) {
  if (!o || typeof o !== 'object') return null;
  const f = ALL.find((q) => q.id === (o.from ?? o.id));
  if (!f) return null;
  const s = fresh(f);
  s.man = MEN.some((m) => m.id === o.man) ? o.man : now.man;
  const made = o.man === 'made' && person(o.person);
  if (made) Object.assign(s, { man: 'made', person: made });
  let mix = o.set ?? o.mix;
  if (mix && 'chin' in mix) {
    // The first version of this page: both sides in one number, and the chin among them.
    s.head.chin = clamp((mix.chin * 0.4) / TUNING.head.chin, -1, 1);
    mix = sided(Object.fromEntries(Object.entries(mix).filter(([k]) => k !== 'chin')));
  }
  if (mix)
    s.mix = Object.fromEntries(
      EXPR.filter((k) => mix[k] > 0).map((k) => [k, clamp(mix[k], 0, 1.15)]),
    );
  for (const k in s.tears) if (o.tears && k in o.tears) s.tears[k] = clamp(o.tears[k], 0, 1);
  if (o.strength !== undefined) s.strength = clamp(o.strength, 0, 1.4);
  for (const k in s.head) if (o.head && k in o.head) s.head[k] = clamp(o.head[k], -1, 1);
  if (['you', 'ahead', 'pad'].includes(o.look)) s.look = o.look;
  if (o.shade in SHADES) s.shade = o.shade;
  if (Array.isArray(o.eyes)) s.eyes = [clamp(o.eyes[0], -1, 1), clamp(o.eyes[1], -1, 1)];
  return s;
}

function refresh() {
  for (const show of shows) show();
  for (const f of ALL) press(`card-${f.id}`, f.id === now.id);
  for (const m of MEN) press(`card-${m.id}`, m.id === now.man);
  for (const k in SHADES) press(`shade-${k}`, k === (now.shade ?? 'brown'));
  for (const k of ['you', 'ahead', 'pad']) press(`look-${k}`, k === now.look);
  $('sides').hidden = !apart();
  $('pad').hidden = now.look !== 'pad';
  $('pad').firstElementChild.style.cssText =
    `left:${50 + now.eyes[0] * 50}%;top:${50 - now.eyes[1] * 50}%`;
  $('back').disabled = $('before').disabled = !past.length;
  $('save').disabled = $('face-name').disabled = now.man !== 'made' || !live;
  if (!blendFrom) $('other-k').value = 0;
  $('other-k').style.setProperty('--p', `${$('other-k').value * 100}%`);
  $('other-out').textContent = percent($('other-k').value);
  $('name').textContent =
    now.man === 'made' && now.called
      ? now.called
      : pick().name + (live && changed() ? ', adjusted' : '');
  $('still').src = `stills/${now.id}.jpg`;
  if (document.activeElement !== $('face-name')) $('face-name').value = now.called ?? '';
  if (document.activeElement !== $('code')) $('code').value = code();
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...now, page: 3 }));
  } catch {}
}
function go(next) {
  keep();
  blendFrom = null;
  const was = who();
  now = { man: now.man, person: now.person, called: now.called, ...next };
  if (who() !== was) live?.become();
  refresh();
}
const who = () => (now.man === 'made' ? JSON.stringify(now.person) : now.man);

/** The face maker: which parts stay when a new face is drawn. */
const held = (id) => pressed(`keep-${id}`);
function remake(parts) {
  if (!live) return say('One moment, the live face is still loading.');
  keep();
  if (now.man !== 'made') {
    // A calm face in plain light shows him best.
    now = { ...now, ...fresh(ALL.find((f) => f.id === 'neutral')) };
    $('light').value = 'studio';
  }
  now.person = roll(now.person ?? AVERAGE, parts);
  now.man = 'made';
  now.called = nameOf(shelf.list.map((f) => f.name));
  live?.become();
  refresh();
}
const textOf = (f) =>
  `Face "${f.name}" ${JSON.stringify({ v: 2, man: 'made', from: 'neutral', person: f.person })}`;
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    say('Copied. Paste it in the chat.');
  } catch {
    $('code').value = text;
    $('to-tune').click();
    $('code').scrollIntoView();
    $('code').select();
    say('Your browser blocked the copy. The text is selected: press Ctrl or Cmd and C.');
  }
}
let shelf = { list: [] };
function shelve() {
  $('none').hidden = shelf.list.length > 0;
  $('copy-all').hidden = shelf.list.length < 2;
  $('saved').replaceChildren(
    ...shelf.list.map((f) => {
      const show = make('button', {
        type: 'button',
        className: 'shot',
        onclick: () =>
          go({
            called: f.name,
            ...fresh(ALL.find((q) => q.id === 'neutral')),
            man: 'made',
            person: person(f.person),
          }),
      });
      show.append(
        make('img', { src: /^data:image\/jpeg;/.test(f.pic) ? f.pic : '', alt: '' }),
        make('b', { textContent: f.name }),
      );
      const button = (textContent, onclick) => {
        const b = make('button', { type: 'button', textContent, onclick });
        b.ariaLabel = `${textContent} ${f.name}`;
        return b;
      };
      return make(
        'div',
        {},
        show,
        make(
          'div',
          { className: 'pair' },
          button('Copy', () => copy(textOf(f))),
          button('Delete', () => shelf.drop(f.id)),
        ),
      );
    }),
  );
}

/** Playing a line. `at` gives the moment in it, in seconds. */
const talk = { line: null, at: null, on: 0, sounds: {}, lines: {} };
let audio = null;
let playing = null;
const bytes = async (name) => {
  const r = await fetch(`lines/${name}`);
  if (!r.ok) throw new Error(`lines/${name}: ${r.status}`);
  return r;
};
async function lineOf(id) {
  talk.lines[id] ??= new Line(
    await (await bytes(`${id}.json`)).json(),
    LINES.find((q) => q.id === id),
  );
  return talk.lines[id];
}
function hush() {
  if (playing) {
    playing.onended = null;
    playing.stop();
  }
  playing = null;
  talk.at = null;
  for (const l of LINES) press(`line-${l.id}`, false);
}
async function speak(id) {
  const again = pressed(`line-${id}`);
  hush();
  if (again) return;
  press(`line-${id}`, true);
  audio ??= new AudioContext();
  audio.resume();
  const half = pressed('half');
  const name = half ? `${id}-slow.wav` : `${id}.wav`;
  try {
    const line = await lineOf(id);
    talk.sounds[name] ??= await audio.decodeAudioData(await (await bytes(name)).arrayBuffer());
    if (!pressed(`line-${id}`) || playing) return;
    const src = new AudioBufferSourceNode(audio, { buffer: talk.sounds[name] });
    src.connect(audio.destination);
    const from = audio.currentTime + 0.25;
    src.start(from);
    src.onended = hush;
    playing = src;
    talk.line = line;
    // What is heard now left the computer a moment ago.
    talk.at = () =>
      (audio.currentTime - from - (audio.outputLatency || audio.baseLatency || 0)) / (half ? 2 : 1);
  } catch (e) {
    console.error(e);
    hush();
    say('The sound could not be loaded. Reload the page and try again.');
  }
}

function build() {
  shelf = new Shelf(`${KEY}-saved`, shelve);
  shelve();
  const ids = Object.keys(PARTS);
  $('parts').append(
    ...ids.map((id) => {
      const [name] = PARTS[id];
      const hold = make('button', { type: 'button', id: `keep-${id}`, textContent: 'Keep' });
      hold.ariaLabel = `Keep: ${name}`;
      hold.ariaPressed = 'false';
      hold.onclick = () => press(hold.id, !held(id));
      const again = make('button', { type: 'button', id: `new-${id}`, textContent: 'Change' });
      again.ariaLabel = `Change: ${name}`;
      again.onclick = () => remake([id]);
      return make('div', { className: 'part' }, make('span', { textContent: name }), hold, again);
    }),
  );
  $('roll').onclick = () => {
    const free = ids.filter((id) => !held(id));
    if (free.length) remake(free);
    else say('Every part is kept. Let go of one first.');
  };
  $('roll-skin').onclick = () => {
    const free = SKIN.filter((id) => !held(id));
    if (free.length) remake(free);
    else say('Skin detail and Beard shadow are both kept. Let go of one first.');
  };
  $('close').onclick = () => live?.near(!pressed('close'));
  $('before').onclick = () => $('back').click();
  $('save').onclick = () => {
    const name = $('face-name').value.trim().slice(0, 40) || nameOf([]);
    now.called = name;
    refresh();
    shelf.add(name, now.person, live.picture());
    say(`Saved as ${name}.`);
  };
  $('copy-all').onclick = () => copy(shelf.list.map(textOf).join('\n'));
  $('lines').append(
    ...LINES.map((l) =>
      make(
        'button',
        { type: 'button', id: `line-${l.id}`, className: 'line', onclick: () => speak(l.id) },
        make('b', { textContent: l.name }),
        make('span', { textContent: l.text }),
      ),
    ),
  );
  for (const l of LINES) {
    press(`line-${l.id}`, false);
    $(`line-${l.id}`).disabled = true;
  }
  $('half').onclick = () => {
    press('half', !pressed('half'));
    hush();
  };
  $('men').append(
    ...MEN.map((m) =>
      card(m, () => {
        keep();
        now.man = m.id;
        live?.become();
        refresh();
      }),
    ),
  );
  $('shades').append(
    ...Object.entries(SHADES).map(([k, { name }]) => {
      const b = document.createElement('button');
      Object.assign(b, { type: 'button', id: `shade-${k}`, textContent: name });
      b.onclick = () => {
        now.shade = k;
        live?.dress();
        refresh();
      };
      return b;
    }),
  );
  const cards = (list) => list.map((f) => card(f, () => go(fresh(f))));
  $('made').append(...cards(FACES));
  $('ready').append(...cards(READY));
  $('whole').append(
    slider(
      'all',
      'Strength',
      0,
      1.4,
      () => now.strength,
      (v) => (now.strength = v),
    ),
  );
  for (const [k, label] of [
    ['turn', 'Turned left or right'],
    ['tilt', 'Tilted left or right'],
    ['chin', 'Chin up or down'],
  ])
    $('head').append(
      slider(
        `h-${k}`,
        label,
        -1,
        1,
        () => now.head[k],
        (v) => (now.head[k] = v),
      ),
    );
  for (const [k, label] of [
    ['well', 'Watery eyes'],
    ['right', 'Tear on the left of the picture'],
    ['left', 'Tear on the right of the picture'],
  ])
    $('cry').append(
      slider(
        `t-${k}`,
        label,
        0,
        1,
        () => now.tears[k],
        (v) => (now.tears[k] = v),
      ),
    );
  for (const [title, moves] of MOVES)
    $('sliders').append(
      make('h3', { textContent: title }),
      ...Object.entries(moves).map(([label, k]) => mover(label, k)),
    );
  $('other').append(...ALL.map((f) => new Option(f.name, f.id)));
  $('other').onchange = () => {
    blendFrom = null;
    refresh();
  };
  $('other-k').oninput = () => {
    if (!blendFrom) {
      keep();
      blendFrom = structuredClone(now);
    }
    const k = Number($('other-k').value);
    const to = fresh(ALL.find((f) => f.id === $('other').value));
    const a = blendFrom.mix;
    now.mix = Object.fromEntries(
      EXPR.map((n) => [n, (a[n] ?? 0) * (1 - k) + (to.mix[n] ?? 0) * k]).filter(([, v]) => v > 0),
    );
    now.head.chin = blendFrom.head.chin * (1 - k) + to.head.chin * k;
    refresh();
  };
  for (const id of TABS)
    $(`to-${id}`).onclick = () => {
      for (const q of TABS) {
        $(q).hidden = q !== id;
        press(`to-${q}`, q === id);
      }
      $('panel').scrollTop = 0;
    };
  $('apart').onclick = () => {
    press('apart', !apart());
    refresh();
  };
  for (const k of ['you', 'ahead', 'pad'])
    $(`look-${k}`).onclick = () => {
      keep();
      now.look = k;
      refresh();
    };
  const pad = $('pad');
  const point = (e) => {
    const r = pad.getBoundingClientRect();
    now.eyes = [
      clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1),
      clamp(1 - ((e.clientY - r.top) / r.height) * 2, -1, 1),
    ];
    refresh();
  };
  pad.onpointerdown = (e) => {
    keep();
    pad.setPointerCapture(e.pointerId);
    point(e);
  };
  pad.onpointermove = (e) => pad.hasPointerCapture(e.pointerId) && point(e);
  pad.onkeydown = (e) => {
    const by = {
      ArrowLeft: [-0.1, 0],
      ArrowRight: [0.1, 0],
      ArrowUp: [0, 0.1],
      ArrowDown: [0, -0.1],
    }[e.key];
    if (!by) return;
    e.preventDefault();
    keep();
    now.eyes = now.eyes.map((v, i) => clamp(v + by[i], -1, 1));
    refresh();
  };
  $('back').onclick = () => {
    const was = who();
    now = JSON.parse(past.pop());
    blendFrom = null;
    if (who() !== was) live?.become();
    refresh();
  };
  $('over').onclick = () => go(fresh(pick()));
  $('copy').onclick = async () => {
    $('code').value = code();
    await copy(code());
  };
  $('load').onclick = () => {
    let s = null;
    try {
      s = read(JSON.parse($('code').value.match(/\{.*\}/)[0]));
      if (s) s.called = $('code').value.match(/Face "([^"]{1,40})"/)?.[1] ?? 'A made face';
    } catch {}
    if (!s) return say('That text is not a face from this page.');
    go(s);
    $('code').value = code();
    say('Loaded.');
  };
}
for (const [value, name] of Object.entries(LOOKS))
  $('light').append(make('option', { value, textContent: name }));
let quiet;
function say(t) {
  $('state').textContent = t;
  clearTimeout(quiet);
  quiet = setTimeout(() => ($('state').textContent = ''), 6000);
}

/** Remembers Human Lab's own skin. Calling it puts that back, for a graphics card that can't draw ours. */
function simpler(human) {
  const mat = human.headPart.mesh.material;
  const { colorNode, roughnessNode, normalNode } = mat;
  const { spec } = mat.hl;
  return () => {
    Object.assign(mat, { colorNode, roughnessNode, normalNode });
    mat.hl.spec = spec;
    mat.needsUpdate = true;
  };
}
/** What the graphics card complained about. The first complaint is shown, to be copied, and gives him the simpler skin. */
const trouble = { list: [], help: null };
const complain = (text) => {
  if (trouble.list.length > 5) return;
  trouble.list.push(text);
  $('trouble').hidden = false;
  $('trouble-text').value = [navigator.userAgent, ...trouble.list].join('\n').slice(0, 4000);
  trouble.help?.();
  trouble.help = null;
};
const tell = console.error;
console.error = (...a) => {
  tell(...a);
  const text = a.map((x) => x?.message ?? String(x)).join(' ');
  if (/THREE|GPU|WebGL|shader|pipeline/i.test(text)) complain(text);
};

async function start() {
  const [{ HumanLab }, { CameraRig }, { DEFAULT }, gfx, wardrobe, strands] = await Promise.all(
    ['api', 'controls', 'recipe', 'gfx', 'wardrobe', 'hair'].map((f) => import(`./js/${f}.js`)),
  );
  const { THREE, T } = gfx;
  uniform({ ...gfx, ...wardrobe });
  /** Everyone's neutral mood carries the head as the sliders say. */
  const bow = {
    head_bend: 0,
    neck_bend: 0,
    head_twist: 0,
    neck_twist: 0,
    head_lean: 0,
    neck_lean: 0,
  };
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
  const { human, stage } = lab;
  // Human Lab builds his hair again whenever his head changes.
  await prepare('./');
  const theirs = human.setHair.bind(human);
  human.setHair = (cfg) => {
    if (human.hairCfg.style !== 'swept') return theirs(cfg);
    if (human.hair) {
      human.hair.mesh.removeFromParent();
      human.hair.geo.dispose();
      human.hair.mesh.material.dispose();
    }
    human.hair = locks(human, gfx, strands);
    human.group.add(human.hair.mesh);
  };
  const brow = brows(human, gfx, strands);
  const look = gaze(human, gfx);
  const simple = simpler(human);
  const photo = await real(human, gfx);
  const surface = photo ?? skin(human, gfx, strands);
  const age = aging(human, gfx, photo?.mouth);
  const cry = tears(human, gfx);
  const tongue = mouth(human, { stage, T });
  const dress = (man) => surface(photo ? photoOf(man) : man.surface);
  const photoOf = ({ id, surface: s, recipe }) => ({
    tone: id === 'thirties' ? SHADES[now.shade ?? 'brown'].tone : recipe.skin.tone,
    lips: recipe.skin.lips,
    beard: s.stubble,
    under: tintOf(s.under),
    ...{ colour: s.colour, pores: s.pores, shine: s.shine, soft: s.soft },
  });
  let neck = [];
  let bones = null;
  const manNow = () => (now.man === 'made' ? manOf(now.person) : MEN.find((m) => m.id === now.man));
  const change = async () => {
    const man = manNow();
    const same = now.man === 'made' && bones === bonesOf(now.person);
    bones = now.man === 'made' ? bonesOf(now.person) : null;
    if (same) {
      // Only his skin is new, which needs no building.
      lab.load({ ...lab.recipe(), skin: { ...lab.recipe().skin, ...man.recipe.skin } });
      cry.fresh();
      dress(man);
      return;
    }
    age(man.age);
    look(man.eyes);
    brow(man.brows);
    lab.load({ ...recipeOf(man, lab, DEFAULT), clothes: WORN, light: stage.lightName });
    cry.fresh();
    await lab.ready;
    dress(man);
    human.setIdentity();
    for (const o of neck) {
      o.removeFromParent();
      o.geometry.dispose();
      o.material.dispose();
    }
    neck = collar(human, gfx);
  };
  // Building a person takes a moment. If more are asked for meanwhile, only the last one is built.
  let [asked, running] = [false, null];
  const become = () => {
    asked = true;
    running ??= (async () => {
      $('state').textContent = 'Building him...';
      while (asked) {
        await new Promise((r) => setTimeout(r, 30));
        asked = false;
        await change();
      }
      running = null;
      say('');
    })().catch((e) => {
      console.error(e);
      running = null;
      say('That person could not be built. Try another one.');
    });
    return running;
  };
  await change();
  const m = human.motion;
  m.ground = () => 0;
  m.bounds = () => {};
  const picture = await new THREE.TextureLoader().loadAsync('stills/hall.jpg');
  picture.colorSpace = THREE.SRGBColorSpace;
  const light = lights(stage, gfx, picture);
  const other = scanned(human, stage, gfx);
  const rig = new CameraRig(stage, human, canvas);
  const front = () => {
    near(false);
  };
  const near = (on) => {
    press('close', on);
    const shot = on ? TUNING.close : TUNING.camera;
    Object.assign(rig, shot, { mode: on ? 'eyes' : 'portrait', go: null });
    rig.yaw += m.yaw;
  };
  $('run').onclick = () => press('run', !pressed('run'));
  $('scanned').onclick = async () => {
    press('scanned', !pressed('scanned'));
    if (pressed('scanned')) $('state').textContent = 'Fetching the scanned man...';
    try {
      await other.show(pressed('scanned'));
      say(pressed('scanned') ? 'The real man whose skin he has. He is one still shape.' : '');
    } catch (e) {
      console.error(e);
      press('scanned', false);
      other.show(false);
      say('The scanned man is not here.');
    }
  };
  $('front').onclick = front;

  let scale = Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2);
  const fit = () => {
    const r = $('stage').getBoundingClientRect();
    stage.resize(Math.max(1, r.width), Math.max(1, r.height), scale);
  };
  const { face } = human;
  const user = face.user;
  // Human Lab aims the eyes at a point. Here they can also be set against the head.
  const own = face.update.bind(face);
  const eyes = [0, 0];
  const still = { twist: 0, lean: 0, bend: 0 };
  const glance = [0, 0];
  const wet = { well: 0, right: 0, left: 0 };
  face.update = (dt, want) => {
    const at = now.look === 'you' ? want : eyes;
    const out = own(dt, [at[0] + glance[0], at[1] + glance[1]]);
    for (const i of STRONG) {
      const all = user[i] + face.extra[i];
      if (all > out[i]) out[i] = Math.min(TUNING.most, all);
    }
    return out;
  };
  let was = { x: m.pos.x, z: m.pos.z };
  const step = (dt) => {
    m.setMove(pressed('run') ? [0, 1] : null, pressed('run') ? TUNING.running : 0);
    if (Math.abs(m.pos.z) > TUNING.lap) {
      m.teleport(0, 0, m.yaw);
      m.speed = TUNING.running;
      rig.cur = null;
      was = { x: 0, z: 0 };
    }
    const k = 1 - Math.exp(-dt * TUNING.ease);
    const t = talk.at?.() ?? null;
    talk.on = Math.min(
      1,
      Math.max(0, talk.on + (t === null ? -dt / TUNING.talk.out : dt / TUNING.talk.in)),
    );
    if (t !== null) talk.pose = talk.line.pose(Math.max(0, t));
    const p = talk.pose;
    const share = talk.on * talk.on * (3 - 2 * talk.on);
    face.extra.fill(0);
    if (p) {
      for (let i = 0; i < p.face.length; i++) face.extra[i] = p.face[i] * share;
      for (const q in tongue) tongue[q] = p.tongue[q] * share;
      for (const i of [0, 1]) glance[i] = p.eyes[i] * TUNING.eyes[i] * share;
      if (p.blink && t !== null && face.bt < 0) face.nextBlink = 0;
    }
    for (let i = 0; i < user.length; i++)
      user[i] += ((now.mix[EXPR[i]] ?? 0) * now.strength * (1 - share) - user[i]) * k;
    for (const q in wet) {
      const want = now.tears[q] * (1 - share) + (p ? [p.tears[q]].flat()[0] * share : 0);
      wet[q] += (want - wet[q]) * k;
    }
    cry.set(wet.well, wet.right, wet.left);
    const { turn, tilt, chin } = TUNING.head;
    const aim = {
      twist: now.head.turn * turn,
      lean: now.head.tilt * tilt,
      bend: now.head.chin * chin,
    };
    for (const q in aim) {
      still[q] += (aim[q] * (1 - share) - still[q]) * k;
      const a = still[q] + (p ? p.head[q] * share : 0);
      bow[`head_${q}`] = a * 0.6;
      bow[`neck_${q}`] = a * 0.4;
    }
    const at = now.look === 'pad' ? now.eyes : [0, 0];
    for (const i of [0, 1]) eyes[i] = at[i] * TUNING.eyes[i];
    const c = stage.camera.position;
    lab.lookAt(now.look === 'you' ? [c.x, c.y, c.z] : [m.pos.x, 160, m.pos.z + 2000]);
    lab.step(dt);
    // The camera runs along, so that only the stride moves him in the picture.
    if (rig.cur) {
      rig.cur.x += m.pos.x - was.x;
      rig.cur.z += m.pos.z - was.z;
    }
    was = { x: m.pos.x, z: m.pos.z };
    rig.update(dt);
    light($('light').value);
    other.follow();
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) face.auto = false;
  const shoot = () => {
    stage.render();
    const c = make('canvas', { width: PICTURE, height: PICTURE });
    const s = Math.min(canvas.width, canvas.height);
    const at = [(canvas.width - s) / 2, (canvas.height - s) / 2, s, s, 0, 0, PICTURE, PICTURE];
    c.getContext('2d').drawImage(canvas, ...at);
    return c.toDataURL('image/jpeg', 0.8);
  };
  trouble.help = simple;
  if (trouble.list.length) complain('It was there before he was drawn.');
  stage.renderer.backend.device?.addEventListener?.('uncapturederror', (e) =>
    complain(e.error.message),
  );
  live = { become, near, picture: shoot, dress: () => dress(manNow()) };
  refresh();
  canvas.hidden = false;
  fit();
  front();
  for (let i = 0; i < 40; i++) step(1 / 30);
  stage.render();
  $('still').hidden = true;
  $('tools').hidden = $('to-tune').disabled = $('half').disabled = false;
  for (const l of LINES) $(`line-${l.id}`).disabled = false;
  say('Live. Drag to turn him, scroll or pinch to zoom.');
  new ResizeObserver(fit).observe($('stage'));
  let last = performance.now();
  let [n, since] = [0, last];
  stage.renderer.setAnimationLoop(() => {
    if (window.faces.pause) return;
    const t = performance.now();
    step(Math.min(0.05, (t - last) / 1000));
    stage.render();
    last = t;
    n++;
    if (t - since > 2000) {
      if ((n * 1000) / (t - since) < TUNING.slow && scale > 0.75) {
        scale = Math.max(0.75, scale * 0.8);
        fit();
      }
      [n, since] = [0, t];
    }
  });
  Object.assign(window.faces, {
    talk,
    lineOf,
    speak,
    front,
    lab,
    rig,
    step,
    stage,
    become: (id) => {
      now.man = id;
      return become();
    },
    ALL,
    MEN,
    wait: () => running,
    ready: true,
  });
}

window.faces = { pause: false };
let kept = null;
try {
  kept = JSON.parse(localStorage.getItem(KEY));
  // Before the third page nobody had chosen the man.
  if (kept && kept.page !== 3) kept.man = now.man;
} catch {}
const boot = (d) => {
  now = { ...now, ...(read(d) ?? read(kept)) };
  build();
  refresh();
  window.claude?.hot?.snapshot?.(() => now);
  start().catch((e) => {
    console.error(e);
    $('state').textContent =
      'The live face could not start in this browser. The pictures still work.';
  });
};
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
