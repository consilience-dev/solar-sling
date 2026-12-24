import { type Color, type PerspectiveCamera, Vector3 } from 'three';
import type { map, momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import { Glyph, type HoopStyle, type Marks } from '../cruise/marks';

/** Where a ship on a sling that holds at full speed goes if the pilot holds on, for the test page. */
export interface HeldWay {
  places: readonly map.PathPoint[];
  /** When the line no longer turns the ship hard, s from now, or null while it holds for as long as is looked ahead. */
  endsIn: number | null;
  /** The nearest that the way brings the hull to anything solid, and how near, cu. At 0 it hits. */
  pass: (map.PathPoint & { room: number }) | null;
}

const TUNING = {
  /** The way: a dot every so many cu, and a larger one every half second. It fades to this share at its end. */
  way: { cu: 7, most: 6, px: 5, tickPx: 11, every: 10, gain: 1.8, left: 0.5 },
  /** Where the grip ends: a broken circle, px. */
  end: { px: 22, dashes: 6, fill: 0.6, widthPx: 4, gain: 2.4 },
  /** The nearest pass: a circle and the room in cu, so many px beside it. Under `tight` cu it warns. */
  pass: { px: 26, widthPx: 4, gain: 2.6, tight: 30, digitPx: 14, beside: 46 },
  /** The way that the knot drifts, for so many seconds, in so many dots. Slower than `least`, cu/s, it stands. */
  knot: { seconds: 1, dots: 7, px: 4, arrowPx: 22, gain: 1.8, least: 15 },
};

const at = new Vector3();
const toward = new Vector3();
const facing = new Vector3();

interface Colors {
  way: Color;
  warns: Color;
  knot: Color;
}

/**
 * `screen` tells where a place stands in the picture, or null outside it. The dots of the way are in the colour of the
 * drift for as long as the line turns the ship hard, and in the warning colour from there on. They go into `faint`, which
 * keeps clear of the ship.
 */
export function drawHeld(
  marks: Marks,
  faint: Marks,
  { places, endsIn, pass }: HeldWay,
  sling: Readonly<momentum.FlightState['sling']>,
  camera: PerspectiveCamera,
  colors: Colors,
  screen: (p: Vector3) => { x: number; y: number } | null,
): void {
  const { way, end, knot } = TUNING;
  camera.getWorldDirection(facing);
  const hoop = (
    p: map.PathPoint,
    px: number,
    color: Color,
    style: Omit<HoopStyle, 'normal'>,
    gain: number,
  ) => {
    at.set(p.x, p.y, -p.z);
    const perCu = pxAt(at, camera);
    if (perCu > 0)
      marks.hoop(at.x, at.y, at.z, px / perCu, color, gain, 1, { normal: facing, ...style });
  };
  const isWide = (p: map.PathPoint) => endsIn !== null && p.seconds >= endsIn;
  places.forEach((p, i) => {
    if (i === 0) return;
    const from = places[i - 1]!;
    const alpha = 1 - ((1 - way.left) * i) / places.length;
    const color = isWide(p) ? colors.warns : colors.way;
    const far = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z);
    const dots = Math.min(way.most, Math.max(1, Math.round(far / way.cu)));
    for (let n = 1; n <= dots; n++) {
      const k = n / dots;
      const px = n === dots && i % way.every === 0 ? way.tickPx : way.px;
      const x = from.x + (p.x - from.x) * k;
      const y = from.y + (p.y - from.y) * k;
      const z = from.z + (p.z - from.z) * k;
      faint.glyph(Glyph.Dot, x, y, -z, 0, px, px, color, way.gain, alpha);
    }
  });
  const last = places.find(isWide);
  if (last) {
    const { widthPx, dashes, fill } = end;
    hoop(last, end.px, colors.warns, { widthPx, dashes, fill }, end.gain);
  }
  if (pass) {
    const { px, widthPx, gain, tight, digitPx, beside } = TUNING.pass;
    const color =
      pass.room <= 0 ? GAME_COLORS.loss : pass.room < tight ? colors.warns : GAME_COLORS.gain;
    hoop(pass, px, color, { widthPx }, gain);
    const seen = screen(at.set(pass.x, pass.y, -pass.z));
    const room = String(Math.max(0, Math.round(pass.room)));
    if (seen) marks.screenText(room, seen.x + beside, seen.y, digitPx, color, gain, 1);
  }

  // A star that is held does not drift.
  if (!sling) return;
  const { gas, slip } = sling;
  toward.set(gas[0] + slip[0], gas[1] + slip[1], -(gas[2] + slip[2]));
  if (toward.length() < knot.least) return;
  for (let i = 1; i <= knot.dots; i++) {
    const k = i / (knot.dots + 1);
    at.set(sling.x, sling.y, -sling.z).addScaledVector(toward, k * knot.seconds);
    marks.glyph(Glyph.Dot, at.x, at.y, at.z, 0, knot.px, knot.px, colors.knot, knot.gain, 0.8);
  }
  at.set(sling.x, sling.y, -sling.z).addScaledVector(toward, knot.seconds);
  toward.transformDirection(camera.matrixWorldInverse);
  const lean = Math.atan2(-toward.x, toward.y);
  marks.glyph(
    Glyph.Arrow,
    ...([at.x, at.y, at.z] as const),
    ...([0, knot.arrowPx, knot.arrowPx] as const),
    ...([colors.knot, knot.gain, 1, 0, lean] as const),
  );
}

/** Reference pixels per cu at a point, or 0 behind the camera. */
function pxAt(p: Vector3, camera: PerspectiveCamera): number {
  const depth = -toward.copy(p).applyMatrix4(camera.matrixWorldInverse).z;
  return depth > camera.near ? 540 / (Math.tan((camera.fov * Math.PI) / 360) * depth) : 0;
}
