import { blackbodyLinearRGB, visibleRadiance } from '../luts/blackbody';
import type { RGB } from '../luts/cmf';

/**
 * How bright the few things are that a fast ship sees, in units of the Sun as seen from the Earth. Worked out from
 * their temperatures, so nothing here is painted. How a picture shows them is in `glareOf`.
 */
const TUNING = {
  /** The Big Bang's afterglow, K, and the Sun: its surface, K, and the sky that its disc fills, sr. */
  afterglowK: 2.7255,
  sun: { tempK: 5772, sr: 6.794e-5 },
  /** All stars of the sky together: magnitude at rest, and a temperature that stands for them. */
  stars: { magnitude: -6.6, tempK: 5200 },
  sunMagnitude: -26.74,
  /** From where the stars have become a knot to above the top of any crossing. */
  table: { from: 3, to: 46, step: 0.125 },
  /** The sum over the patch ahead: steps, and how far out, in angles of 2 / boost. */
  patch: { steps: 48, reach: 6 },
  /**
   * The galaxy's dust and its radio glow, from the physics rulebook, "The sky through a crossing": level, then Suns.
   * Dust is as cold as `dustK`. Of the radio glow only the colour is known, that of a star of `radioK`.
   */
  dust: [
    [5, 1e-14],
    [6, 1.3e-9],
    [7, 2.5e-6],
    [8, 1e-4],
    [9, 3.1e-4],
    [10, 1.6e-4],
    [11, 8e-5],
    [21, 8e-8],
    [46, 1e-14],
  ],
  dustK: 20,
  radio: [
    [15, 1e-5],
    [20, 2.5e-3],
    [22, 0.02],
    [24, 0.12],
    [26, 1],
    [28.5, 10],
    [33, 1],
    [36.5, 0.1],
    [41, 0.008],
    [46, 5e-4],
  ],
  radioK: 9900,
  /** From the faintest star that is drawn to the radio glow at its brightest, magnitudes. */
  glare: { faint: 3, bright: -29.2 },
};

export interface Light {
  /** 1 is the Sun as seen from the Earth. */
  suns: number;
  /** Linear, brightest channel 1. */
  color: RGB;
}

const eye = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Linear light of a glowing surface, on the scale of `visibleRadiance`. */
const glow = (tempK: number): RGB => {
  const size = visibleRadiance(tempK);
  return blackbodyLinearRGB(tempK).map((c) => c * size) as RGB;
};
const SUN = eye(glow(TUNING.sun.tempK)) * TUNING.sun.sr;

const lightFrom = (sum: RGB): Light => {
  const most = Math.max(...sum, Number.MIN_VALUE);
  return { suns: eye(sum) / SUN, color: sum.map((c) => c / most) as RGB };
};

/** The afterglow at a level, added up over the patch of sky that it shines from. */
export function afterglowAt(level: number): Light {
  const { steps, reach } = TUNING.patch;
  const boost = 2 ** level;
  const sum: RGB = [0, 0, 0];
  const dx = reach / steps;
  for (let i = 0; i < steps; i++) {
    // x is the seen angle in units of 2 / boost, and the light from there is shifted by boost / (1 + x²).
    const x = (i + 0.5) * dx;
    const tempK = (TUNING.afterglowK * boost) / (1 + x * x);
    // Colder than this nothing is seen, and its light is too small a number to divide by.
    if (tempK < 300) break;
    const sr = (8 * Math.PI * x * dx) / (boost * boost);
    glow(tempK).forEach((c, k) => {
      sum[k]! += c * sr;
    });
  }
  return lightFrom(sum);
}

/** A star so far away that it is a point: `sr` is the sky that its disc fills at rest, `shift` its Doppler factor. */
export function pointStar(tempK: number, sr: number, shift: number): Light {
  return lightFrom(glow(tempK * shift).map((c) => (c * sr) / (shift * shift)) as RGB);
}

/** All stars of the sky as the one knot that they become. Their light comes from ahead, shifted by most of `boost`. */
export function starKnot(level: number): Light {
  const { magnitude, tempK } = TUNING.stars;
  const shift = 2 ** level;
  const { suns, color } = pointStar(tempK, 1, shift);
  const share = suns / pointStar(tempK, 1, 1).suns;
  return { suns: share * 10 ** ((TUNING.sunMagnitude - magnitude) / 2.5), color };
}

/** Suns at a level from one of the rulebook's tables, in even steps of magnitude between its rows. */
function fromRows(rows: readonly (readonly number[])[], level: number): number {
  const i = rows.findIndex(([l]) => l! > level);
  if (i <= 0) return 0;
  const [l0, a] = rows[i - 1] as [number, number];
  const [l1, b] = rows[i] as [number, number];
  return a * (b / a) ** ((level - l0) / (l1 - l0));
}

/** Several lights at one place. */
function together(...lights: Light[]): Light {
  const sum: RGB = [0, 0, 0];
  for (const { suns, color } of lights) {
    const size = suns / Math.max(eye(color), 1e-6);
    color.forEach((c, k) => {
      sum[k]! += c * size;
    });
  }
  const most = Math.max(...sum, Number.MIN_VALUE);
  return { suns: eye(sum), color: sum.map((c) => c / most) as RGB };
}

/** All light from dead ahead: the sky's stars, the galaxy's dust, the Big Bang's afterglow, the galaxy's radio glow. */
export function lightAhead(level: number): Light {
  const { dust, dustK, radio, radioK } = TUNING;
  return together(
    starKnot(level),
    { suns: fromRows(dust, level), color: blackbodyLinearRGB(dustK * 2 ** level) },
    afterglowAt(level),
    { suns: fromRows(radio, level), color: blackbodyLinearRGB(radioK) },
  );
}

/** `lightAhead` from a table: it is asked every frame. */
export class LightAhead {
  private readonly rows: Light[] = [];
  constructor() {
    const { from, to, step } = TUNING.table;
    for (let level = from; level <= to; level += step) this.rows.push(lightAhead(level));
  }
  at(level: number): Light {
    const { from, step } = TUNING.table;
    const x = Math.min(this.rows.length - 1.001, Math.max(0, (level - from) / step));
    const [a, b] = [this.rows[Math.floor(x)]!, this.rows[Math.floor(x) + 1]!];
    const f = x - Math.floor(x);
    // Even steps in magnitude, because the light spans many powers of ten.
    const suns = a.suns * (b.suns / a.suns) ** f;
    return { suns, color: a.color.map((c, k) => c + (b.color[k]! - c) * f) as RGB };
  }
}

export const magnitudeOf = (suns: number): number =>
  suns > 0 ? TUNING.sunMagnitude - 2.5 * Math.log10(suns) : 99;

/**
 * How strongly a picture shows a point of light, 0 to 1: even steps in magnitude, as the eye sees them. No
 * screen can show ten Suns, so the canopy darkens: the point keeps its colour and the order of events.
 */
export function glareOf(suns: number): number {
  const { faint, bright } = TUNING.glare;
  return Math.min(1, Math.max(0, (faint - magnitudeOf(suns)) / (faint - bright)));
}
