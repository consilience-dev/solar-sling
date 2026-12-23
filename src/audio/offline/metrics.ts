/** Measurements that stand in for ears: peak, RMS, loudness (ITU-R BS.1770-4), clipping, DC. */

export interface AudioMetrics {
  peakDb: number;
  rmsDb: number;
  /** Integrated loudness, LUFS. */
  lufs: number;
  /** Samples at or above full scale. */
  clipped: number;
  dc: number;
}

const TUNING = {
  silenceDb: -120,
  clipLevel: 0.999,
  blockSeconds: 0.4,
  hopSeconds: 0.1,
  absoluteGate: -70,
  relativeGate: -10,
};
/** K-weighting biquads for 48 kHz, from the standard. */
const K_RATE = 48000;
const K_FILTERS = [
  {
    b: [1.53512485958697, -2.69169618940638, 1.19839281085285],
    a: [-1.69065929318241, 0.73248077421585],
  },
  { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] },
];

const toDb = (x: number): number => (x > 0 ? 20 * Math.log10(x) : TUNING.silenceDb);
const powerToLufs = (p: number): number => (p > 0 ? -0.691 + 10 * Math.log10(p) : TUNING.silenceDb);
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(xs.length, 1);

function kWeight(input: Float32Array): Float64Array {
  let signal = Float64Array.from(input);
  for (const { b, a } of K_FILTERS) {
    const out = new Float64Array(signal.length);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < signal.length; i++) {
      const x = signal[i]!;
      const y = b[0]! * x + b[1]! * x1 + b[2]! * x2 - a[0]! * y1 - a[1]! * y2;
      out[i] = y;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
    }
    signal = out;
  }
  return signal;
}

export function loudness(channels: Float32Array[], sampleRate: number): number {
  if (sampleRate !== K_RATE) throw new Error(`loudness needs ${K_RATE} Hz audio`);
  const weighted = channels.map(kWeight);
  const block = Math.round(TUNING.blockSeconds * sampleRate);
  const hop = Math.round(TUNING.hopSeconds * sampleRate);
  const length = weighted[0]?.length ?? 0;
  const powers: number[] = [];
  for (let start = 0; start + block <= length; start += hop) {
    let sum = 0;
    for (const ch of weighted) for (let i = start; i < start + block; i++) sum += ch[i]! ** 2;
    powers.push(sum / block);
  }
  const loud = powers.filter((p) => powerToLufs(p) > TUNING.absoluteGate);
  const gate = powerToLufs(mean(loud)) + TUNING.relativeGate;
  return powerToLufs(mean(loud.filter((p) => powerToLufs(p) > gate)));
}

export function measure(channels: Float32Array[], sampleRate: number): AudioMetrics {
  let peak = 0;
  let square = 0;
  let clipped = 0;
  let dc = 0;
  let n = 0;
  for (const ch of channels) {
    let sum = 0;
    for (const x of ch) {
      // A NaN anywhere would poison playback, so make it unmissable.
      if (!Number.isFinite(x)) throw new Error('audio contains a non-finite sample');
      const a = Math.abs(x);
      if (a > peak) peak = a;
      if (a >= TUNING.clipLevel) clipped++;
      square += x * x;
      sum += x;
    }
    n += ch.length;
    dc = Math.max(dc, Math.abs(sum / Math.max(ch.length, 1)));
  }
  return {
    peakDb: toDb(peak),
    rmsDb: toDb(Math.sqrt(square / Math.max(n, 1))),
    lufs: loudness(channels, sampleRate),
    clipped,
    dc,
  };
}
