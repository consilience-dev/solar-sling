import { CanvasTexture, SRGBColorSpace } from 'three';

/** The crew's sign, on hull and suit: a path that bends round a world and leaves it, over an open ring. */
export function emblem(ink = '#e9e4d8', accent = '#d8622a', size = 256): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.scale(size / 100, size / 100);
  g.lineCap = 'round';
  g.strokeStyle = ink;
  g.lineWidth = 6;
  g.beginPath();
  g.arc(50, 50, 40, -0.55, 4.3);
  g.stroke();
  g.fillStyle = ink;
  g.beginPath();
  g.arc(50, 52, 10, 0, 7);
  g.fill();
  g.strokeStyle = accent;
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(22, 62);
  g.bezierCurveTo(34, 88, 70, 82, 70, 54);
  g.bezierCurveTo(70, 38, 78, 24, 92, 8);
  g.stroke();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
