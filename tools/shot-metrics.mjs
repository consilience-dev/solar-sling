/** Sanity metrics for a rendered shot. All values are 0..1. */

const BLACK_LUMA = 0.02;
const CLIP_LEVEL = 254;
/** Share of exact #ff00ff pixels above which the shot counts as showing the error colour. */
const MAX_ERROR_SHARE = 1e-4;

/** `data` is RGBA, 8 bits per channel. */
export function measure(data) {
  const n = data.length / 4;
  let sum = 0;
  let sq = 0;
  let lit = 0;
  let clipped = 0;
  let error = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    sum += luma;
    sq += luma * luma;
    if (Math.max(r, g, b) / 255 > BLACK_LUMA) lit++;
    if (r >= CLIP_LEVEL && g >= CLIP_LEVEL && b >= CLIP_LEVEL) clipped++;
    if (r === 255 && g === 0 && b === 255) error++;
  }
  const luma = sum / n;
  return {
    luma,
    lumaStd: Math.sqrt(Math.max(0, sq / n - luma * luma)),
    coverage: lit / n,
    clipped: clipped / n,
    errorColor: error / n,
  };
}

const LIMITS = {
  minLuma: ['luma', 'min'],
  maxLuma: ['luma', 'max'],
  minCoverage: ['coverage', 'min'],
  maxClipped: ['clipped', 'max'],
};

/** Returns a list of human-readable failures, empty when the shot is fine. */
export function judge(metrics, expect = {}) {
  const failures = [];
  if (metrics.errorColor > MAX_ERROR_SHARE) {
    failures.push(`error colour #ff00ff covers ${(metrics.errorColor * 100).toFixed(2)}%`);
  }
  for (const [key, limit] of Object.entries(expect)) {
    if (limit === undefined) continue;
    const rule = LIMITS[key];
    if (!rule) {
      failures.push(`unknown expectation '${key}'`);
      continue;
    }
    const [name, kind] = rule;
    const value = metrics[name];
    if (kind === 'min' ? value < limit : value > limit) {
      failures.push(`${key} ${limit}, got ${value.toFixed(4)}`);
    }
  }
  return failures;
}
