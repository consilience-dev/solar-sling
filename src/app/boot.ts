import { WebGLRenderer } from 'three';
import { installTestHooks } from './test-hooks';

const TUNING = { clearColor: 0x120a2a, maxPixelRatio: 2 };

export function bootGame(canvas: HTMLCanvasElement): void {
  const hooks = installTestHooks();
  const renderer = new WebGLRenderer({ canvas, antialias: false });
  renderer.setClearColor(TUNING.clearColor, 1);

  const draw = () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, TUNING.maxPixelRatio));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.clear();
  };
  window.addEventListener('resize', draw);
  draw();
  hooks.ready = true;
}
