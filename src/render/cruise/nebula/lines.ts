import { type Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import { wavelengthLinearRGB } from '../../luts/spectrum';

const TUNING = {
  rounds: 160,
  /** Doppler factors at which the mix is judged: evenly spaced in ln D, from well behind to dead ahead. */
  minD: 0.2,
  maxD: 21,
  samples: 44,
  /** The view at rest counts this many times as much as any other. */
  restWeight: 14,
  /** Gas in a cloud moves about, which widens its lines. Standard deviation in ln(wavelength), and samples across it. */
  width: 0.03,
  taps: 9,
  /** Columns of the colour table, and its range of Doppler factors. */
  tableSize: 256,
  tableMinD: 0.03,
  tableMaxD: 40,
  /** Colour strength asked for at speed. Pale colours would settle for mixing every line into khaki. */
  vivid: 1.7,
  /** Compressed beaming multiplies a line by D to this power (05-relativity-spec §4). */
  beamGain: 2.4,
  /** How the painted brightness grows ahead of the ship and falls behind it, as powers of D. */
  ahead: 0.35,
  behind: 1.1,
};

/**
 * Emission features of real nebulae, nm. The ones between 400 and 700 make the colours at rest.
 * The others wait outside the visible band until the Doppler shift brings them in.
 */
export const LINE_NM: readonly number[] = [
  97.7, // carbon III
  102.6, // hydrogen Lyman beta
  121.6, // hydrogen Lyman alpha
  154.9, // carbon IV
  164, // helium II
  175, // nitrogen III
  190.9, // carbon III
  232.6, // carbon II
  279.9, // magnesium II
  342.6, // neon V
  372.7, // oxygen II
  386.9, // neon III
  434, // hydrogen gamma
  468.6, // helium II
  500.7, // oxygen III
  557.7, // oxygen I
  587.6, // helium I
  656.3, // hydrogen alpha
  775.1, // argon III
  906.9, // sulphur III
  1083, // helium I
  1281.8, // hydrogen Paschen beta
  1533.5, // iron II
  1644, // iron II
  1875.1, // hydrogen Paschen alpha
  2058, // helium I
  2166, // hydrogen Brackett gamma
  2406, // molecular hydrogen
  2626, // hydrogen Brackett beta
  3300, // aromatic dust
  4051, // hydrogen Brackett alpha
  4654, // hydrogen Pfund beta
  6200, // aromatic dust
  6985, // argon II
  7700, // aromatic dust
  8991, // argon III
  10510, // sulphur IV
  11300, // aromatic dust
  12814, // neon II
];
export const LINE_COUNT = LINE_NM.length;

/** Colour of one line of unit strength, widened, at the seen wavelength. */
export function wideLine(nm: number): [number, number, number] {
  const { width, taps } = TUNING;
  const out: [number, number, number] = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < taps; i++) {
    const x = (4 * i) / (taps - 1) - 2;
    const w = Math.exp(-0.5 * x * x);
    total += w;
    wavelengthLinearRGB(nm * Math.exp(x * width)).forEach((v, c) => {
      out[c]! += w * v;
    });
  }
  return [out[0] / total, out[1] / total, out[2] / total];
}

interface Basis {
  /** What each line at unit strength adds to every colour channel of every sample. */
  columns: Float64Array[];
  norms: number[];
  weights: number[];
}
let basis: Basis | null = null;

/** Brightness that a painted cloud should have at Doppler factor D, relative to rest. */
const paintedLevel = (D: number) => (D < 1 ? D ** TUNING.behind : D ** TUNING.ahead);

function makeBasis(): Basis {
  const { minD, maxD, samples, restWeight, beamGain } = TUNING;
  const at = Array.from({ length: samples }, (_, i) => minD * (maxD / minD) ** (i / (samples - 1)));
  const weights = [restWeight, ...at.map(() => 1)];
  const columns = LINE_NM.map((nm) => {
    const column = new Float64Array(3 * weights.length);
    [1, ...at].forEach((D, s) => {
      const gain = (weights[s]! * D ** beamGain) / paintedLevel(D);
      wideLine(nm / D).forEach((v, c) => {
        column[3 * s + c] = v * gain;
      });
    });
    return column;
  });
  return { columns, weights, norms: columns.map((c) => c.reduce((sum, v) => sum + v * v, 0)) };
}

/**
 * Strengths of real lines, none negative, that give `rgb` at rest and stay as close to it as they can
 * at other speeds. Lines are few, so the hue still drifts as each one crosses the visible band.
 */
export function fitLines(rgb: readonly [number, number, number]): number[] {
  basis ??= makeBasis();
  const { columns, norms, weights } = basis;
  const grey = (rgb[0] + rgb[1] + rgb[2]) / 3;
  const rest = new Float64Array(3 * weights.length);
  weights.forEach((w, s) => {
    const vivid = s === 0 ? 1 : TUNING.vivid;
    for (let c = 0; c < 3; c++) rest[3 * s + c] = w * Math.max(0, grey + vivid * (rgb[c]! - grey));
  });
  const strength = columns.map(() => 0);
  for (let round = 0; round < TUNING.rounds; round++) {
    columns.forEach((column, i) => {
      let along = 0;
      for (let k = 0; k < column.length; k++) along += column[k]! * rest[k]!;
      const next = Math.max(0, strength[i]! + along / norms[i]!);
      const change = next - strength[i]!;
      if (change === 0) return;
      for (let k = 0; k < column.length; k++) rest[k]! -= change * column[k]!;
      strength[i] = next;
    });
  }
  return strength;
}

const fits = new Map<string, number[]>();
let shifted: Float32Array | null = null;

const tableD = (i: number) =>
  TUNING.tableMinD * (TUNING.tableMaxD / TUNING.tableMinD) ** (i / (TUNING.tableSize - 1));

/** Seen colour of every line at every Doppler factor of the table, without the D gain. */
function shiftedLines(): Float32Array {
  if (shifted) return shifted;
  const { tableSize } = TUNING;
  const all = new Float32Array(LINE_COUNT * tableSize * 3);
  LINE_NM.forEach((nm, l) => {
    for (let i = 0; i < tableSize; i++) all.set(wideLine(nm / tableD(i)), (l * tableSize + i) * 3);
  });
  shifted = all;
  return all;
}

/** `#define`s for reading the table. */
export const LINE_TABLE_DEFINES = {
  TABLE_MIN_LN: Math.log(TUNING.tableMinD).toFixed(6),
  TABLE_MAX_LN: Math.log(TUNING.tableMaxD).toFixed(6),
  TABLE_SIZE: TUNING.tableSize.toFixed(1),
  TABLE_GAIN: TUNING.beamGain.toFixed(2),
};

/**
 * What `relLine` summed over all lines gives, for each gas and Doppler factor: rows hot, skin, body, columns ln D.
 * It holds the compressed gain D^2.4; the shader adds the rest when exact beaming is on.
 */
export function makeLineTable(colors: readonly [Color, Color, Color]): DataTexture {
  const { tableSize, beamGain } = TUNING;
  const lines = shiftedLines();
  const data = new Uint16Array(tableSize * 3 * 4);
  colors.forEach((color, gas) => {
    const key = color.toArray().join();
    let fit = fits.get(key);
    if (!fit) {
      fit = fitLines([color.r, color.g, color.b]);
      fits.set(key, fit);
    }
    for (let i = 0; i < tableSize; i++) {
      const gain = tableD(i) ** beamGain;
      const k = (gas * tableSize + i) * 4;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let l = 0; l < LINE_COUNT; l++) sum += fit[l]! * lines[(l * tableSize + i) * 3 + c]!;
        data[k + c] = DataUtils.toHalfFloat(sum * gain);
      }
      data[k + 3] = DataUtils.toHalfFloat(1);
    }
  });
  const texture = new DataTexture(data, tableSize, 3, RGBAFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
