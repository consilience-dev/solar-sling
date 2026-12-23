import { WebGLRenderer } from 'three';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('missing #game canvas');

const renderer = new WebGLRenderer({ canvas, antialias: false });
renderer.setClearColor(0x120a2a, 1);

function draw(): void {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.clear();
}

window.addEventListener('resize', draw);
draw();
