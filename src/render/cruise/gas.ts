import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import { wavelengthLinearRGB } from '../luts/spectrum';

const TUNING = {
  size: 256,
  minD: 0.04,
  maxD: 25,
  /** Real gas has many faint lines beside the strong ones. This widens each line, in ln(wavelength). */
  width: 0.05,
  taps: 9,
  /** Brightness of the gas goes as D to this power with compressed beaming (05-relativity-spec §4). */
  gain: 2.4,
  /** How the painted brightness falls behind the ship and grows ahead, as powers of D. */
  behind: 1.1,
  ahead: 0.35,
};
/** Centre of the visible band, nm. */
const VISIBLE_NM = 560;

/**
 * Emission features of real nebulae: wavelength in nm, then painted strength in hydrogen ribbons,
 * hot oxygen hollows and dusty regions. The strength is what the crew sees when the feature is
 * shifted into the visible band, so some colour is in view at every speed.
 */
const FEATURES: ReadonlyArray<readonly [nm: number, h: number, o: number, dust: number]> = [
  [121.6, 0.6, 0.3, 0], // hydrogen Lyman alpha
  [190.9, 0.1, 0.5, 0], // carbon III
  [279.9, 0.3, 0.5, 0], // magnesium II
  [372.7, 0.2, 0.4, 0], // oxygen II
  [486.1, 0.3, 0.1, 0], // hydrogen beta
  [500.7, 0.05, 1, 0], // oxygen III
  [656.3, 1, 0.1, 0.05], // hydrogen alpha
  [775.1, 0.1, 0.75, 0.05], // argon III
  [906.9, 0.25, 0.9, 0.05], // sulphur III
  [1083, 0.55, 0.15, 0.05], // helium I
  [1281.8, 0.6, 0.1, 0.05], // hydrogen Paschen beta
  [1875.1, 0.75, 0.2, 0.05], // hydrogen Paschen alpha
  [2166, 0.2, 0.7, 0.05], // hydrogen Brackett gamma
  [3300, 0.2, 0.5, 0.2], // aromatic dust
  [4051, 0.8, 0.2, 0.05], // hydrogen Brackett alpha
  [6200, 0.5, 0.4, 0.2], // aromatic dust
  [7700, 0.5, 0.6, 0.25], // aromatic dust
  [11300, 0.6, 0.3, 0.2], // aromatic dust
];

/** Colour of one gas species (0 hydrogen, 1 oxygen, 2 dust) at Doppler factor D, before the D gain. */
export function gasColor(species: 0 | 1 | 2, D: number): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (const feature of FEATURES) {
    const nm = feature[0];
    const strength = feature[species + 1]!;
    if (strength === 0) continue;
    const inView = nm / VISIBLE_NM;
    const painted = inView < 1 ? inView ** TUNING.behind : inView ** TUNING.ahead;
    const weight = strength * painted * inView ** -TUNING.gain;
    let total = 0;
    const sum = [0, 0, 0];
    for (let i = 0; i < TUNING.taps; i++) {
      const t = (4 * i) / (TUNING.taps - 1) - 2;
      const w = Math.exp(-0.5 * t * t);
      const rgb = wavelengthLinearRGB((nm / D) * Math.exp(t * TUNING.width));
      total += w;
      for (let c = 0; c < 3; c++) sum[c]! += w * rgb[c]!;
    }
    for (let c = 0; c < 3; c++) out[c]! += (weight * sum[c]!) / total;
  }
  return out;
}

export const GAS_LUT_DEFINES = {
  GAS_MIN_LN: Math.log(TUNING.minD).toFixed(6),
  GAS_MAX_LN: Math.log(TUNING.maxD).toFixed(6),
};

/** Rows: hydrogen, oxygen, dust. Columns: ln D. Includes the compressed gain D^2.4; the shader adds the rest for exact beaming. */
export function makeGasLUT(): DataTexture {
  const { size, minD, maxD } = TUNING;
  const data = new Uint16Array(size * 3 * 4);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < size; i++) {
      const D = minD * (maxD / minD) ** (i / (size - 1));
      const rgb = gasColor(row as 0 | 1 | 2, D);
      // Stored with the compressed gain, so that the numbers stay inside half-float range.
      const gain = D ** TUNING.gain;
      const k = (row * size + i) * 4;
      for (let c = 0; c < 3; c++) data[k + c] = DataUtils.toHalfFloat(rgb[c]! * gain);
      data[k + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const texture = new DataTexture(data, size, 3, RGBAFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
