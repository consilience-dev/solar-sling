import { scene } from './scene.js';

const TUNING = {
  /** Fewer frames a second than this and he is drawn with fewer dots. */
  slow: 34,
  least: 0.75,
  /** The picture may be this far from the sound before it is set right (s). */
  apart: 0.12,
};
const $ = (id) => document.getElementById(id);
window.show = { pause: false };
async function start() {
  const gfx = await import('./js/gfx.js');
  const json = (f) => fetch(f).then((r) => r.json());
  const [lines, env] = await Promise.all([json('lines.json'), json('env.json')]);
  const canvas = $('view');
  const webgl = new URLSearchParams(location.search).get('b') === 'gl';
  const progress = (f) => ($('state').textContent = `Loading him, ${Math.round(f * 100)}%`);
  const s = await scene(canvas, gfx, { webgl, progress, lines, env, moves: 'moves.bin' });
  const { stage } = s;
  let scale = Math.min(devicePixelRatio || 1, matchMedia('(pointer:coarse)').matches ? 1.25 : 2);
  const fit = () => {
    const r = $('stage').getBoundingClientRect();
    stage.resize(Math.max(1, r.width), Math.max(1, r.height), scale);
  };
  fit();
  canvas.hidden = false;
  new ResizeObserver(fit).observe($('stage'));
  const mix = new Audio('mix.mp3');
  mix.preload = 'auto';
  const VIEWS = ['body', 'side', 'face'];
  const view = (name) => {
    s.view = name;
    for (const v of VIEWS) $(v).setAttribute('aria-pressed', v === name);
  };
  for (const v of VIEWS) $(v).onclick = () => view(v);
  view('body');
  $('play').onclick = () => (mix.paused ? mix.play() : mix.pause());
  mix.onplay = mix.onpause = () => ($('play').textContent = mix.paused ? 'Play' : 'Pause');
  $('seek').oninput = () => {
    mix.currentTime = Number($('seek').value);
  };
  for (const id of ['play', 'seek', ...VIEWS]) $(id).disabled = false;
  $('state').textContent = '';
  let clock = 0;
  let last = performance.now();
  let [n, since] = [0, last];
  stage.renderer.setAnimationLoop(() => {
    if (window.show.pause) return;
    const wall = performance.now();
    const dt = Math.min(0.1, (wall - last) / 1000);
    last = wall;
    // The sound's own clock moves in steps: run beside it and only correct what drifts.
    if (!mix.paused) clock += dt;
    if (Math.abs(clock - mix.currentTime) > TUNING.apart || mix.paused) clock = mix.currentTime;
    if (Math.abs(clock - s.now) > 1e-4 && !(clock < s.now && clock > s.now - TUNING.apart))
      s.play(clock);
    stage.render();
    $('seek').value = clock;
    $('time').textContent = `0:${String(Math.floor(clock) % 60).padStart(2, '0')}`.replace(
      /^0/,
      clock >= 60 ? '1' : '0',
    );
    n++;
    if (wall - since > 2000) {
      if ((n * 1000) / (wall - since) < TUNING.slow && scale > TUNING.least) {
        scale = Math.max(TUNING.least, scale * 0.8);
        fit();
      }
      [n, since] = [0, wall];
    }
  });
  Object.assign(window.show, { s, stage, view, ready: true });
}
start().catch((e) => {
  console.error(e);
  $('state').textContent = 'He could not start in this browser. Try Chrome on a computer.';
});
