/** The ladder of light speed: how a rapidity reads as a percentage, and where it sits on the bar. */

/** Rapidity of 90%, 99%, 99.9% and 99.99% of light speed. */
export const RUNGS = [1.47, 2.65, 3.8, 4.95] as const;
export const RUNG_NAMES = ['90%', '99%', '99.9%', '99.99%'] as const;
const RUNG_PERCENT = [90, 99, 99.9, 99.99] as const;

/** Rungs at or below this rapidity. */
export function rungsCrossed(w: number): number {
  return RUNGS.filter((r) => w >= r).length;
}

/** Percent of light speed, cut off after one more decimal per rung, so it never claims a rung too early. */
export function percent(w: number, decimals = rungsCrossed(w)): number {
  const crossed = rungsCrossed(w);
  const exact = 100 * Math.tanh(Math.max(0, w));
  const k = 10 ** decimals;
  // The rungs are rounded rapidities, a hair below the percentage they stand for.
  const least = crossed > 0 ? RUNG_PERCENT[crossed - 1]! : 0;
  const cut = Math.floor(Math.max(exact, least) * k + 1e-6) / k;
  const ceiling = RUNG_PERCENT[crossed] ?? 100;
  return cut >= ceiling ? ceiling - 1 / k : cut;
}

export function formatPercent(w: number): string {
  const decimals = rungsCrossed(w);
  return `${percent(w, decimals).toFixed(decimals)}%`;
}

/** How much was missing to the next rung. Never nothing: it was not reached. */
export function formatShort(w: number): string {
  const crossed = rungsCrossed(w);
  const wanted = RUNG_PERCENT[crossed] ?? 100;
  const short = wanted - 100 * Math.tanh(w);
  const digits = short >= 10 ? 0 : Math.max(1, crossed);
  return `${Math.max(short, 10 ** -digits).toFixed(digits)}%`;
}

/** "+24%" or "−9%": the change of the readout, in the finer of the two readings' digits. */
export function formatChange(from: number, to: number): string {
  const decimals = Math.max(rungsCrossed(from), rungsCrossed(to));
  const exact = (w: number) => 100 * Math.tanh(w);
  const both = rungsCrossed(from) === rungsCrossed(to);
  const change = both ? percent(to, decimals) - percent(from, decimals) : exact(to) - exact(from);
  const digits = both ? decimals : Math.max(0, decimals - 1);
  const size = Math.abs(change).toFixed(digits);
  return `${change < 0 ? '−' : '+'}${size}%`;
}

export interface Bar {
  /** Rapidity at the left and right ends. */
  from: number;
  to: number;
  fromName: string;
  toName: string;
}

/** The stretch of the ladder this rapidity is on: from the last rung crossed to the next one. */
export function barAt(w: number): Bar {
  const i = Math.min(rungsCrossed(w), RUNGS.length - 1);
  return {
    from: i === 0 ? 0 : RUNGS[i - 1]!,
    to: RUNGS[i]!,
    fromName: i === 0 ? '0%' : RUNG_NAMES[i - 1]!,
    toName: RUNG_NAMES[i]!,
  };
}

/** Place on the bar, 0..1, in equal steps of rapidity. */
export function placeOn(bar: Bar, w: number): number {
  return Math.min(1, Math.max(0, (w - bar.from) / (bar.to - bar.from)));
}
