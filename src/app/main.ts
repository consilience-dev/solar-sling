import { bootGame } from './boot';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const ui = document.querySelector<HTMLElement>('#ui');
if (!canvas || !ui) throw new Error('index.html is missing #game or #ui');

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot !== null) {
  const scale = Math.min(1, Math.max(0.25, Number(params.get('scale')) || 1));
  const { runShot } = await import('@/render/shots/harness');
  await runShot(shot, scale, canvas, ui);
} else {
  bootGame(canvas);
}
