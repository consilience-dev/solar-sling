import { Color, type PerspectiveCamera, Vector3 } from 'three';
import type { momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import { Glyph, type Marks } from '../cruise/marks';
import type { Labels } from './labels';
import type { FlightPose } from './pose';

/** How the ship will come to the groove of a star: `steep` falls too fast for the star to hold it there. */
export type GrooveVerdict = 'high' | 'low' | 'steep' | 'in';

/** How a ship lies to the plane where a star can hold it. */
export interface GrooveSign {
  /** Over the plane now, and beside the star or in a moment, cu. */
  high: number;
  next: number;
  /** So far off the plane the star holds it, cu. */
  reach: number;
  verdict: GrooveVerdict;
  /** Where its way comes down through the plane, and what is up there. */
  crosses: momentum.Dir | null;
  normal: momentum.Dir;
  /** Only while it is held: whether a ship that is let go now clears the rim. */
  isClear: boolean | null;
  /** Just after the star has caught the ship: how far off the plane it will swing to each side with hands off, cu. */
  bounce: number | null;
  /** The pilot is to steady the ship first: the arrow for the stick is against its swing. */
  steadies?: boolean;
  /** When the gate comes ahead on this lap the ship cannot clear the rim. */
  isMissed?: boolean;
  /** The gate is still far round the star, so there is no arrow yet: with a ship that lies still, or one that swings. */
  waits?: 'steady' | 'swinging';
  /** Where the stick has to go to climb out, right and up as it lies in the hand, for the ship as it is rolled. */
  stick: { right: number; up: number } | null;
}

const TUNING = {
  /** A scale to the left of the ship. All in shares of this radius, cu, which is that of the ring round the ship. */
  radius: 5.6,
  aside: 1.62,
  /** The groove is so high on it to each side. Farther off it goes with the logarithm, to the end at most. */
  half: 0.5,
  grows: 0.32,
  end: 1.4,
  dots: 13,
  dotPx: 3.5,
  /** px */
  bar: { zone: 24, plane: 34, ship: 38, linePx: 4, shipPx: 11, next: 14 },
  gain: 2.4,
  words: { over: 1.75, scale: 1.55, under: 0.85, small: 1.15 },
  /** A catch is flat with a bounce of at most this share of the groove. The bounce is shown by two short bars, px. */
  flat: 0.3,
  bounce: { px: 30, linePx: 7 },
  /** The mark in the plane where the way goes through it, cu and px. */
  cross: { cu: 45, widthPx: 5, gain: 2.4 },
  /** The arrow for the stick, on the ring round the ship. The words low in the picture say what it is, and must not cover it. */
  arrow: { out: 0.95, px: 36, platePx: 25, glowPx: 70 },
} as const;

const ZONE = new Color(0.3, 0.95, 1);
const STICK = new Color(1, 1, 1);
const SAYS: Readonly<Record<GrooveVerdict, string>> = {
  high: 'TOO HIGH',
  low: 'TOO LOW',
  steep: 'TOO STEEP',
  in: 'ON THE RING',
};
const WORDS = { good: '#a6ffca', bad: '#ff8a5c' };

/** Where a height stands on the scale, in shares of its radius. */
export function onScale(high: number, reach: number): number {
  const far = Math.abs(high) / reach;
  const { half, grows, end } = TUNING;
  return Math.sign(high) * Math.min(end, far <= 1 ? half * far : half + grows * Math.log2(far));
}

interface Says {
  text: string;
  isGood: boolean;
}

/** What stands below it just after a catch, or null. */
export function bounceWords({ bounce, reach }: Pick<GrooveSign, 'bounce' | 'reach'>): Says | null {
  if (bounce === null) return null;
  const isGood = bounce <= TUNING.flat * reach;
  return { text: `${isGood ? 'FLAT CATCH, ' : ''}BOUNCE ${Math.round(bounce)}`, isGood };
}

/** What stands over the scale. */
export function grooveWords({
  verdict,
  isClear,
  steadies,
  isMissed,
  waits,
}: Pick<GrooveSign, 'verdict' | 'isClear' | 'steadies' | 'isMissed' | 'waits'>): Says {
  if (isMissed) return { text: 'NOT THIS PASS', isGood: false };
  if (steadies) return { text: 'STEADY IT', isGood: false };
  if (waits === 'steady') return { text: 'STEADY', isGood: true };
  if (isClear !== null) return { text: isClear ? 'RIM CLEAR' : 'RIM AHEAD', isGood: isClear };
  return { text: SAYS[verdict], isGood: verdict === 'in' };
}

const right = new Vector3();
const up = new Vector3();
const at = new Vector3();
const flat = new Vector3();

/** The scale beside the ship, the mark in the plane, and the arrow for the stick. */
export function drawGroove(
  sign: GrooveSign,
  { position }: Pick<FlightPose, 'position'>,
  camera: PerspectiveCamera,
  marks: Marks,
  labels: Labels,
): void {
  const { radius, aside, half, end, dots, dotPx, bar, gain, words, cross, arrow } = TUNING;
  const { high, next, reach, verdict, crosses, normal, stick, bounce } = sign;
  right.setFromMatrixColumn(camera.matrixWorld, 0);
  up.setFromMatrixColumn(camera.matrixWorld, 1);
  const spread = Math.tan((camera.fov * Math.PI) / 360);
  const put = (x: number, y: number): Vector3 =>
    at
      .copy(position)
      .addScaledVector(right, x * radius)
      .addScaledVector(up, y * radius);
  const glyph = (id: number, y: number, px: number, color: Color, alpha = 1, line = 0): void => {
    const { x, y: h, z } = put(-aside, y);
    marks.glyph(id, x, h, z, 0, px, px, color, gain, alpha, line);
  };
  const says = grooveWords(sign);
  const isIn = Math.abs(high) <= reach;
  const color = verdict === 'in' ? GAME_COLORS.gain : GAME_COLORS.loss;
  for (let i = 0; i < dots; i++)
    glyph(Glyph.Dot, end * ((2 * i) / (dots - 1) - 1), dotPx, ZONE, 0.55);
  for (const y of [half, -half]) glyph(Glyph.Bar, y, bar.zone, ZONE, 1, bar.linePx);
  glyph(Glyph.Bar, 0, bar.plane, ZONE, 1, bar.linePx);
  glyph(Glyph.Circle, onScale(next, reach), bar.next, color, 1, bar.linePx);
  glyph(Glyph.Bar, onScale(high, reach), bar.ship, STICK, isIn ? 1 : 0.75, bar.shipPx);
  const hue = says.isGood ? WORDS.good : WORDS.bad;
  const catches = bounceWords(sign);
  if (bounce !== null && catches) {
    const mark = catches.isGood ? GAME_COLORS.gain : GAME_COLORS.loss;
    const low = put(-aside, -words.under);
    const tint = catches.isGood ? WORDS.good : WORDS.bad;
    labels.add(catches.text, tint, low.x, low.y, low.z, spread, 1, words.small);
    for (const y of [bounce, -bounce])
      glyph(Glyph.Bar, onScale(y, reach), TUNING.bounce.px, mark, 1, TUNING.bounce.linePx);
  }
  const top = put(-aside, words.over);
  labels.add(says.text, hue, top.x, top.y, top.z, spread, 1, words.scale);

  if (crosses) {
    flat.set(normal[0], normal[1], -normal[2]);
    const [x, y, z] = crosses;
    const style = { widthPx: cross.widthPx, normal: flat };
    marks.hoop(x, y, -z, cross.cu, color, cross.gain, 1, style);
  }
  if (!stick) return;
  const long = Math.hypot(stick.right, stick.up);
  if (long < 1e-3) return;
  const [x, y] = [stick.right / long, stick.up / long];
  const tip = put(x * arrow.out, y * arrow.out);
  const turn = Math.atan2(-x, y);
  marks.glyph(
    Glyph.Plate,
    tip.x,
    tip.y,
    tip.z,
    0,
    arrow.platePx * 2,
    arrow.platePx * 2,
    ZONE,
    1,
    0.8,
    1,
  );
  marks.glyph(Glyph.Glow, tip.x, tip.y, tip.z, 0, arrow.glowPx, arrow.glowPx, ZONE, 1.4, 0.7);
  marks.glyph(Glyph.Arrow, tip.x, tip.y, tip.z, 0, arrow.px, arrow.px, STICK, gain, 1, 0, turn);
}
