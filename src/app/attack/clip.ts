import { TAKES } from '@/render/story/attack/script';
import type { AttackStage } from '@/render/story/attack/stage';

/** Draws one picture of the joined film for a clip: with some seconds to spare before it starts and after it ends. */
export const TUNING = {
  spare: 0.5,
  quality: 0.95,
  /** Shot 62 is seen through his window: its frame, out of focus, at the left and below. In shares of the picture. */
  frame: {
    shot: '62',
    line: [
      [0.1, 0],
      [0.065, 0.5],
      [0.156, 0.763],
      [0.42, 0.885],
      [1, 0.9],
    ],
    /** How soft its edge is, as a share of the width. */
    blur: 0.018,
    color: 'rgb(5, 6, 9)',
  },
} as const;

/** How long the clip of a picture is, in seconds. */
export function clipLength(shot: string): number {
  const take = TAKES.find((k) => k.shot === shot);
  if (!take) throw new Error(`No picture ${shot} is seen from outside`);
  return take.long + 2 * TUNING.spare;
}

/** Gives a function that draws the clip of a picture at a time, and returns it as a JPEG. */
export function clips(stage: AttackStage): (shot: string, seconds: number) => string {
  const flat = document.createElement('canvas');
  const paper = flat.getContext('2d')!;
  return (shot, seconds) => {
    const { from } = TAKES.find((k) => k.shot === shot)!;
    Object.assign(stage.mode, { view: 'film', style: 'mix', shot });
    stage.draw(from - TUNING.spare + seconds);
    const drawn = stage.renderer.domElement;
    const { frame, quality } = TUNING;
    if (shot !== frame.shot) return drawn.toDataURL('image/jpeg', quality);
    const [w, h] = [drawn.width, drawn.height];
    if (flat.width !== w || flat.height !== h) Object.assign(flat, { width: w, height: h });
    paper.filter = 'none';
    paper.drawImage(drawn, 0, 0);
    paper.filter = `blur(${frame.blur * w}px)`;
    paper.fillStyle = frame.color;
    paper.beginPath();
    // It starts well outside of the picture, so that the blur leaves no light at its edges.
    paper.moveTo(-w, -h);
    paper.lineTo(frame.line[0][0] * w, -h);
    for (const [x, y] of frame.line) paper.lineTo(x * w, y * h);
    for (const [x, y] of [
      [2, 0.9],
      [2, 2],
      [-1, 2],
    ] as const)
      paper.lineTo(x * w, y * h);
    paper.fill();
    return flat.toDataURL('image/jpeg', quality);
  };
}
