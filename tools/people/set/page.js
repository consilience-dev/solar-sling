import { play as put } from './play.js';

const TUNING = {
  /** Fewer frames a second than this and the picture is drawn with fewer dots. */
  slow: 40,
  least: 0.6,
  /** The picture may be this far from the sound before it is set right (s). */
  apart: 0.12,
  frame: 1 / 30,
  back: 3,
  end: 67.4,
  /** Dragging turns the camera this much for the picture's width (radians). */
  drag: 2.4,
};
const VIEWS = { film: 'Film', room: 'Inside the room', face: 'His face' };
const $ = (id) => document.getElementById(id);
const clockOf = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t) % 60).padStart(2, '0')}`;
window.show = { pause: false };

async function start() {
  const json = (f) => fetch(f).then((r) => r.json());
  const [lines, env] = await Promise.all([json('lines.json'), json('env.json')]);
  const canvas = $('view');
  const webgl = new URLSearchParams(location.search).get('b') === 'gl';
  const progress = (f) => ($('state').textContent = `Loading, ${Math.round(f * 100)}%`);
  const s = await put(canvas, { webgl, progress, lines, env });
  let scale = Math.min(devicePixelRatio || 1, matchMedia('(pointer:coarse)').matches ? 1.25 : 1.75);
  const fit = () => {
    const r = $('stage').getBoundingClientRect();
    s.resize(Math.max(1, r.width), Math.max(1, r.height), scale);
    s.place(s.now);
  };
  fit();
  canvas.hidden = false;
  new ResizeObserver(fit).observe($('stage'));
  const mix = new Audio('mix.mp3');
  mix.preload = 'auto';
  mix.preservesPitch = true;

  const view = (name) => {
    s.view = name;
    $('which').textContent = VIEWS[name];
    for (const v in VIEWS) $(v).setAttribute('aria-pressed', v === name);
    s.at(s.now);
  };
  for (const v in VIEWS) $(v).onclick = () => view(v);

  const go = (t) => {
    mix.currentTime = Math.max(0, Math.min(TUNING.end, t));
  };
  // A pause that comes before the sound has begun is no failure.
  const play = () => mix.play().catch(() => {});
  const toggle = () => (mix.paused ? play() : mix.pause());
  const step = (way) => {
    mix.pause();
    go((Math.round(mix.currentTime / TUNING.frame) + way) * TUNING.frame + 1e-3);
  };
  const again = () => {
    go(mix.currentTime - TUNING.back);
    play();
  };
  const half = () => {
    mix.playbackRate = mix.playbackRate === 1 ? 0.5 : 1;
    $('half').setAttribute('aria-pressed', mix.playbackRate !== 1);
  };
  $('play').onclick = toggle;
  $('less').onclick = () => step(-1);
  $('more').onclick = () => step(1);
  $('again').onclick = again;
  $('half').onclick = half;
  mix.onplay = mix.onpause = () => ($('play').textContent = mix.paused ? 'Play' : 'Pause');
  $('seek').oninput = () => go(Number($('seek').value));

  // A drag looks around. The next cut, or a button of the views, puts it back.
  let held = null;
  canvas.onpointerdown = (e) => {
    held = { x: e.clientX, y: e.clientY, turn: s.turn };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!held) return;
    const by = TUNING.drag / canvas.clientWidth;
    s.turn = {
      yaw: held.turn.yaw + (e.clientX - held.x) * by,
      pitch: held.turn.pitch + (e.clientY - held.y) * by,
    };
    s.place(s.now);
  };
  canvas.onpointerup = canvas.onpointercancel = () => (held = null);
  const KEYS = {
    ' ': toggle,
    ',': () => step(-1),
    '.': () => step(1),
    ArrowLeft: () => step(-1),
    ArrowRight: () => step(1),
    r: again,
    h: half,
    1: () => view('film'),
    2: () => view('room'),
    3: () => view('face'),
  };
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const does = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!does || (e.key === ' ' && e.target.tagName === 'BUTTON')) return;
    e.preventDefault();
    does();
  });

  for (const b of document.querySelectorAll('footer button, footer input')) b.disabled = false;
  $('state').textContent = '';
  let clock = 0;
  let last = performance.now();
  let [n, since] = [0, last];
  s.s.stage.renderer.setAnimationLoop(() => {
    if (window.show.pause) return;
    const wall = performance.now();
    const dt = Math.min(0.1, (wall - last) / 1000);
    last = wall;
    // The sound's own clock moves in steps: run beside it and only correct what drifts.
    if (!mix.paused) clock += dt * mix.playbackRate;
    if (Math.abs(clock - mix.currentTime) > TUNING.apart || mix.paused) clock = mix.currentTime;
    const late = clock < s.now && clock > s.now - TUNING.apart && !mix.paused;
    if (Math.abs(clock - s.now) > 1e-4 && !late) s.at(clock);
    s.draw();
    $('seek').value = clock;
    $('time').textContent = clockOf(clock);
    n++;
    if (wall - since > 2000) {
      const rate = (n * 1000) / (wall - since);
      window.show.rate = rate;
      $('rate').textContent = `${Math.round(rate)} frames a second`;
      if (rate < TUNING.slow && scale > TUNING.least && !document.hidden) {
        scale = Math.max(TUNING.least, scale * 0.85);
        fit();
      }
      [n, since] = [0, wall];
    }
  });
  Object.assign(window.show, { s, view, ready: true });
}
start().catch((e) => {
  console.error(e);
  $('state').textContent = 'This could not start in this browser. Try Chrome on a computer.';
});
