import '@/ui/tokens.css';
import '@/ui/fonts';
import './fire.css';
import { Color, PCFShadowMap, PerspectiveCamera, Scene, TextureLoader, WebGLRenderer } from 'three';
import { createRenderContext } from '@/render/core/context';
import { defaultQuality } from '@/render/core/quality';
import { type FilmFacts, filmLight, RecordedFire } from '@/render/fx/recorded-fire';
import { PostChain } from '@/render/post/chain';
import { defaultPostParams } from '@/render/post/params';
import facts from './film/film.json';
import fireUrl from './film/fire.jpg';
import flowUrl from './film/flow.png';
import smokeUrl from './film/smoke.jpg';
import { makeHold } from './hold';

/** One explosion that was simulated once and saved, played in the hold of a ship, to judge recorded fire by. */

const TUNING = {
  size: 13.6,
  /** Middle of the fire, m above the floor. */
  middle: 6,
  /** Quiet before the blast and after the smoke, s. */
  before: 0.5,
  after: 0.7,
  slow: 0.2,
  blast: 800,
  /** The lamp moves up with the fire, m in a second. */
  rise: 0.6,
  key: [0.075, 0.066, 0.058] as const,
  around: [0.008, 0.009, 0.012] as const,
  far: { distance: 17.5, height: 4.6, fov: 42 },
  near: { distance: 9.5, height: 5.2, fov: 42 },
  /** The film was taken from one side, so the camera swings only this far, rad. */
  swing: 0.42,
  ease: 5,
  maxDpr: 2,
  maxPixels: 2560 * 1440,
  longestFrame: 0.1,
};

const film: FilmFacts = facts;
const length = (film.frames - 1) / film.fps;
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const host = el('view');
const canvas = el<HTMLCanvasElement>('canvas');
const play = el<HTMLButtonElement>('play');
const slow = el<HTMLInputElement>('slow');
const near = el<HTMLInputElement>('near');
const bar = el<HTMLInputElement>('time');

const renderer = new WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
const ctx = createRenderContext(renderer, defaultQuality('high'));
const chain = new PostChain(ctx);
const params = defaultPostParams();
const scene = new Scene();
const camera = new PerspectiveCamera(TUNING.far.fov, 1, 0.1, 100);
const { object: hold, blast } = makeHold();
scene.add(hold);

const loader = new TextureLoader();
const [fireSheet, smokeSheet, flowSheet] = await Promise.all(
  [fireUrl, smokeUrl, flowUrl].map((url) => loader.loadAsync(url)),
);
const fire = new RecordedFire(
  ctx,
  film,
  { fire: fireSheet!, smoke: smokeSheet!, flow: flowSheet! },
  TUNING.size,
);
fire.object.position.y = TUNING.middle;
fire.lit(new Color(...TUNING.key), new Color(...TUNING.around));
scene.add(fire.object);
for (const sheet of [fireSheet!, smokeSheet!, flowSheet!]) renderer.initTexture(sheet);
el('wait').remove();

let time = -TUNING.before;
let isPlaying = true;
let swing = 0;
let wanted = 0;
let closeness = 0;
const glow = new Color();

function resize(): void {
  const w = Math.max(2, host.clientWidth);
  const h = Math.max(2, host.clientHeight);
  const most = Math.sqrt(TUNING.maxPixels / (w * h));
  const dpr = Math.min(devicePixelRatio || 1, TUNING.maxDpr, most);
  const [pw, ph] = [Math.round(w * dpr), Math.round(h * dpr)];
  renderer.setSize(pw, ph, false);
  chain.setSize(pw, ph, pw, ph, dpr);
  camera.aspect = w / h;
}

function draw(dt: number): void {
  const ease = 1 - Math.exp(-dt * TUNING.ease);
  swing += (wanted - swing) * ease;
  closeness += ((near.checked ? 1 : 0) - closeness) * ease;
  const mix = (name: 'distance' | 'height') =>
    TUNING.far[name] + (TUNING.near[name] - TUNING.far[name]) * closeness;
  // A tall screen steps back until the fire fits its width.
  const distance = mix('distance') * Math.max(1, 1 / camera.aspect);
  camera.position.set(Math.sin(swing) * distance, mix('height'), Math.cos(swing) * distance);
  camera.lookAt(0, TUNING.middle, 0);
  camera.updateProjectionMatrix();

  const frame = time * film.fps;
  fire.show(frame);
  const isLit = frame >= 0 && frame < film.frames - 1;
  filmLight(film, frame, glow);
  const strength = Math.max(glow.r, glow.g, glow.b, 1e-4);
  blast.intensity = isLit ? strength * TUNING.blast : 0;
  blast.color.copy(glow).multiplyScalar(1 / strength);
  blast.position.set(0, TUNING.middle + Math.max(0, time) * TUNING.rise, 0);
  chain.render(scene, camera, params, dt);
  const share = Math.min(1, Math.max(0, time / length));
  bar.value = `${share}`;
  bar.style.setProperty('--share', `${share}`);
}

function setPlaying(on: boolean): void {
  isPlaying = on;
  play.textContent = on ? 'Pause' : 'Play';
}

function step(dt: number): void {
  if (isPlaying) time += dt * (slow.checked && time > 0 ? TUNING.slow : 1);
  if (time > length + TUNING.after) {
    time = -TUNING.before;
  }
  draw(dt);
}

play.onclick = () => setPlaying(!isPlaying);
el('again').onclick = () => {
  time = 0;
  setPlaying(true);
};
bar.oninput = () => {
  setPlaying(false);
  time = Number(bar.value) * length;
};
let from: number | null = null;
canvas.onpointerdown = (e) => {
  from = e.clientX;
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  if (from === null) return;
  wanted -= ((e.clientX - from) / host.clientWidth) * 1.6;
  wanted = Math.max(-TUNING.swing, Math.min(TUNING.swing, wanted));
  from = e.clientX;
};
canvas.onpointerup = canvas.onpointercancel = () => {
  from = null;
};
addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.target instanceof HTMLButtonElement) return;
  e.preventDefault();
  setPlaying(!isPlaying);
});
addEventListener('resize', resize);
resize();

// Someone who asks for less motion starts the flash themselves.
if (matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(false);

/** For checks without a graphics card: with #step the page draws only when told to. */
Object.assign(window, {
  still(at: number, isNear = false, turned = 0) {
    time = at;
    near.checked = isNear;
    closeness = isNear ? 1 : 0;
    swing = wanted = turned;
    draw(0);
  },
});
if (location.hash !== '#step') {
  let last: number | null = null;
  const loop = (ms: number) => {
    step(last === null ? 0 : Math.min((ms - last) / 1000, TUNING.longestFrame));
    last = ms;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
