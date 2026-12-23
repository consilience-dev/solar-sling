import '@/ui/fonts';
import '@/ui/tokens.css';
import './style.css';
import { defaultQuality } from '@/render/core/quality';
import { createRenderer } from '@/render/core/renderer';
import { registerTransitView } from '@/render/core/views';
import { boardKnobs, slingSystem } from '../systems';
import { SlingScene } from '../view/scene';
import { App } from './app';
import { installHooks } from './hooks';
import { Sound } from './sound';

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  const ui = document.querySelector<HTMLElement>('#ui')!;
  let scene: SlingScene | null = null;
  registerTransitView((host) => {
    scene = new SlingScene(host);
    return scene;
  });
  const renderer = createRenderer();
  await renderer.init(canvas, {
    ...defaultQuality('high'),
    reducedFlashing: matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  renderer.setMode('transit');
  const resize = () => renderer.resize(innerWidth, innerHeight, devicePixelRatio);
  addEventListener('resize', resize);
  resize();

  const app = new App({
    renderer,
    scene: scene!,
    ui,
    canvas,
    sound: new Sound(),
    makeSystem: (index, seed, rungs) => slingSystem(index, seed, boardKnobs(index, rungs)),
  });
  await app.load();
  const loop = { isManual: false };
  const hooks = installHooks(app, loop);
  let last = performance.now();
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    if (loop.isManual) return;
    app.advance(dt);
    app.draw(dt);
  };
  app.draw(0);
  requestAnimationFrame(frame);
  hooks.ready = true;
}

boot().catch((e: unknown) => {
  console.error(e);
  const ui = document.querySelector<HTMLElement>('#ui');
  if (ui)
    ui.textContent =
      'This browser could not start the picture. Please try a recent Chrome, Edge, Firefox or Safari.';
});
