import '@fontsource-variable/exo-2';
import './attack.css';
import { AgXToneMapping, NoToneMapping, WebGLRenderer } from 'three';
import { drawPane, paneScene } from '@/render/story/attack/pane';
import { type PaneShot, paneView } from '@/render/story/attack/pane-view';
import { TAKES, takeAt, WHEN } from '@/render/story/attack/script';
import { AttackStage, type Mode } from '@/render/story/attack/stage';
import { PARTS } from '@/render/story/opening/outside/shots';
import { lineAt } from './lines';
import { IS_REEL, Reel } from './reel';
import { render as renderSound, Sound } from './sound';

/** The attack on the home ship, live: a film that can be stopped, wound back and looked at from anywhere. */

const TUNING = {
  /** Pixels for each CSS pixel, at most, and the least share of them it goes down to when it runs slowly. */
  dpr: 1.5,
  least: 0.55,
  /** Slower than this for a while and the picture gets coarser. In milliseconds. */
  slow: 19,
  /** Kept up for this long, in seconds, it tries a finer picture again. Each try that fails doubles the wait. */
  settle: 4,
  turn: 0.0055,
};
const reel = IS_REEL ? new Reel(TAKES) : null;
const END = reel?.end ?? WHEN.end;
/** The recorded fire is not part of the repository: it stands beside the built page. */
const FIRE = { heat: './fire-heat.webp', cover: './fire-cover.webp' };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const query = new URLSearchParams(location.search);
$('panel').innerHTML = `
  <p id="wait" role="status">Building the ships…</p>
  <div id="bar" hidden>
    <p id="said" aria-live="off"><b id="who"></b><span id="says"></span></p>
    <div class="time">
      <button id="play" type="button" aria-label="Pause">Pause</button>
      <input id="seek" type="range" min="0" max="${END}" step="0.05" value="0" aria-label="Time" />
      <output id="now">0:00.0</output>
      <button id="sound" type="button" aria-pressed="false">Turn sound on</button>
    </div>
    <div class="row">
      <span id="take"></span>
      <span class="set" role="group" aria-label="What to watch">
        <button type="button" data-view="film" aria-pressed="true">The scene</button>
        <button type="button" data-view="claw" aria-pressed="false">Enemy ship</button>
        <button type="button" data-view="home" aria-pressed="false">Home ship</button>
      </span>
      <span class="set" role="group" aria-label="Explosions">
        <button type="button" data-style="mix" aria-pressed="true">A mix of both</button>
        <button type="button" data-style="real" aria-pressed="false">Realistic blasts</button>
        <button type="button" data-style="film" aria-pressed="false">Movie fireballs</button>
      </span>
      <button id="words" type="button" aria-pressed="true">Words</button>
      <button id="reset" type="button" hidden>Back to the film camera</button>
      <span id="speed"></span>
    </div>
  </div>`;

const clockText = (t: number) => {
  const tenths = Math.floor(t * 10 + 1e-6);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
};
const nextFrame = () => new Promise((done) => setTimeout(done, 30));

async function start(): Promise<void> {
  await nextFrame();
  const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = query.has('step');
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'The attack on the home ship, drawn live');
  $('view').append(canvas);
  const stage = new AttackStage(
    renderer,
    Number(query.get('sky')) || (query.has('step') ? 512 : undefined),
  );
  await stage.loadFire(FIRE).catch(() => {
    for (const b of document.querySelectorAll<HTMLElement>('[data-style]')) b.hidden = true;
  });

  let [time, clock, playing, share] = [Number(query.get('t') ?? 0), 0, true, 1];
  const size = () => {
    const k = Math.min(devicePixelRatio, TUNING.dpr) * share;
    const [w, h] = [Math.round(innerWidth * k), Math.round(innerHeight * k)];
    renderer.setSize(w, h, false);
    stage.resize(w, h);
  };
  size();
  addEventListener('resize', size);

  // Shaders are made ready before the film starts: one frame of each kind.
  for (const t of query.has('step')
    ? []
    : [3, WHEN.warp + 0.2, WHEN.beam + 0.5, WHEN.sweep + 1, WHEN.breakAft - 1, WHEN.blast + 1]) {
    stage.draw(t);
    await nextFrame();
  }
  let wall: ReturnType<typeof paneScene> | undefined;
  /** The hull round her window, with a clear hole for the pane. */
  const pane = (shot: PaneShot, seconds: number) => {
    wall ??= paneScene();
    wall.environment ??= stage.mirror;
    wall.environmentIntensity = 0.5;
    renderer.toneMapping = AgXToneMapping;
    drawPane(renderer, wall, paneView(shot, seconds), stage.camera.aspect);
    renderer.toneMapping = NoToneMapping;
  };
  Object.assign(window, {
    attack: { stage, renderer, size, WHEN, reel, parts: PARTS, renderSound, pane },
  });
  $('wait').hidden = true;
  $('bar').hidden = false;
  if (query.has('step')) return;

  const seek = $<HTMLInputElement>('seek');
  const play = (on: boolean) => {
    playing = on;
    $('play').textContent = on ? 'Pause' : 'Play';
    $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
  };
  const sound = new Sound();
  $('sound').addEventListener('click', () => {
    const on = !sound.isOn;
    const say = () => {
      $('sound').textContent = sound.isOn ? 'Sound is on' : 'Turn sound on';
    };
    $('sound').setAttribute('aria-pressed', String(on));
    $('sound').textContent = on ? 'Getting the sound ready…' : 'Turn sound on';
    void sound.turn(on).then(say);
  });
  // The words, the sound and the choice of blasts belong to the whole scene.
  if (IS_REEL)
    $('reset').parentElement!.querySelector<HTMLElement>('[aria-label="Explosions"]')!.hidden =
      true;
  $('sound').hidden = $('words').hidden = IS_REEL;
  let isWorded = !IS_REEL;
  $('words').addEventListener('click', () => {
    isWorded = !isWorded;
    $('words').setAttribute('aria-pressed', String(isWorded));
  });
  $('play').addEventListener('click', () => play(!playing));
  seek.addEventListener('input', () => {
    time = Number(seek.value);
    play(false);
  });
  const press = (key: 'view' | 'style', value: string) => {
    for (const b of document.querySelectorAll<HTMLElement>(`[data-${key}]`))
      b.setAttribute('aria-pressed', String(b.dataset[key] === value));
  };
  const straight = () => {
    stage.mode.turn = { x: 0, y: 0, zoom: 1 };
    $('reset').hidden = true;
  };
  document.addEventListener('click', (e) => {
    const { view, style } = (e.target as HTMLElement).dataset;
    if (view) {
      stage.mode.view = view as Mode['view'];
      press('view', view);
      straight();
    }
    if (style) {
      stage.mode.style = style as Mode['style'];
      press('style', style);
    }
  });
  $('reset').addEventListener('click', straight);
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLButtonElement || e.target === seek) return;
    if (e.key === ' ') play(!playing);
    else if (e.key === 'ArrowLeft') time = Math.max(0, time - 1);
    else if (e.key === 'ArrowRight') time = Math.min(END, time + 1);
    else return;
    e.preventDefault();
  });
  canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId));
  canvas.addEventListener('pointermove', (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    const { turn } = stage.mode;
    turn.x -= e.movementX * TUNING.turn;
    turn.y += e.movementY * TUNING.turn;
    $('reset').hidden = stage.mode.view !== 'film';
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      const { turn } = stage.mode;
      turn.zoom = Math.min(3, Math.max(0.3, turn.zoom * Math.exp(e.deltaY * 0.001)));
      $('reset').hidden = stage.mode.view !== 'film';
      e.preventDefault();
    },
    { passive: false },
  );

  let [last, mean, wait, shown] = [performance.now(), 16.7, 0, 0];
  let [patience, good, isTrying] = [TUNING.settle, 0, false];
  const step = 0.88;
  // Time out of sight is not a slow picture.
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
  });
  const tick = (now: number) => {
    requestAnimationFrame(tick);
    const ms = Math.min(100, Math.max(0, now - last));
    last = now;
    mean += (ms - mean) * 0.06;
    clock += ms / 1000;
    if (playing && stage.mode.view === 'film') time += ms / 1000;
    if (time >= END) time = 0;
    if (++wait > 45) {
      if (mean > TUNING.slow && share > TUNING.least) {
        share = Math.max(TUNING.least, share * step);
        if (isTrying) patience *= 2;
        [wait, good, isTrying] = [0, 0, false];
        size();
      }
      good = mean < TUNING.slow - 1 ? good + ms / 1000 : 0;
      if (good > patience) {
        [wait, good, isTrying] = [0, 0, share < 1];
        if (share < 1) {
          share = Math.min(1, share / step);
          size();
        }
      }
    }
    const part = reel?.at(time);
    if (part) stage.mode.shot = part.shot;
    stage.draw(part?.moment ?? time, clock);
    void sound.follow(time, playing && stage.mode.view === 'film' && !document.hidden);
    seek.value = String(time);
    if (now - shown > 100) {
      shown = now;
      $('now').textContent = clockText(time);
      $('take').textContent =
        stage.mode.view === 'film'
          ? `Shot ${part?.shot ?? TAKES[Math.max(0, takeAt(time))]!.shot}`
          : '';
      const line = isWorded && stage.mode.view === 'film' ? lineAt(time) : undefined;
      $('who').textContent = line?.who ?? '';
      $('says').textContent = line?.says ?? '';
      const isFull = share === 1 ? '' : `, picture at ${Math.round(share * 100)}%`;
      $('speed').textContent = `${Math.round(1000 / mean)} pictures a second${isFull}`;
    }
  };
  requestAnimationFrame(tick);
}
start().catch((e: unknown) => {
  $('wait').textContent = `This did not start: ${e instanceof Error ? e.message : String(e)}`;
  throw e;
});
