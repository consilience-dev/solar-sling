/** Number formatting for the interface. Locale-independent so screenshots and tests are stable. */
const MINUS = '\u2212';
/** Keeps sums such as 0.1 + 0.2 from falling a step when rounded down. */
const EPSILON = 1e-6;

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, ',');

/** Speed as a fraction of light speed. Truncated, so it never claims 1.0000. */
export function formatBeta(beta: number): string {
  const units = Math.floor(Math.min(Math.max(beta, 0), 0.9999) * 1e4 + 1e-6);
  return `0.${String(units).padStart(4, '0')}`;
}

/** Speed as a share of light speed, with more digits the closer it gets. Truncated: it never claims 100%. */
export function formatPercent(beta: number): string {
  const digits = beta < 0.9 ? 0 : beta < 0.99 ? 1 : beta < 0.999 ? 2 : 3;
  const steps = 10 ** digits;
  const top = 100 * steps - 1;
  const n = Math.min(Math.floor(Math.max(beta, 0) * 100 * steps + EPSILON), top);
  return `${(n / steps).toFixed(digits)}%`;
}

export function formatGamma(gamma: number): string {
  return `×${gamma < 100 ? gamma.toFixed(1) : group(String(Math.round(gamma)))}`;
}

/** Whole number with thousands separators: 26700 becomes 26,700. */
export function formatInt(value: number): string {
  const n = Math.round(value);
  return `${n < 0 ? MINUS : ''}${group(String(Math.abs(n)))}`;
}

/** 3 snacks that were added up as 2.9999999 are still 3. */
const STOCK_SLACK = 1e-6;

/** Stock on board, in whole units. Rounded down, so the ship never seems to hold more than it can spend. */
export function formatStock(value: number): string {
  return formatInt(Math.floor(value + STOCK_SLACK));
}

/** Light-years: whole numbers far out, one decimal in the last ten. */
export function formatLy(ly: number): string {
  return ly > 0 && ly < 9.95 ? ly.toFixed(1) : formatInt(ly);
}

/** Signed rapidity change: +0.082, −0.140, 0.000. */
export function formatDw(dw: number): string {
  const digits = Math.abs(dw).toFixed(3);
  if (Number(digits) === 0) return digits;
  return `${dw > 0 ? '+' : MINUS}${digits}`;
}

/** Whole pieces the player can spend. Rounded down: 0.9 of a piece buys nothing. */
export function formatPieces(value: number): string {
  return formatInt(Math.floor(value + EPSILON));
}

/** Snacks with one decimal, rounded down: a snack only repairs the hull once it is whole. */
export function formatRations(rations: number): string {
  return (Math.floor(Math.max(0, rations) * 10 + EPSILON) / 10).toFixed(1);
}

/** Share of a bar that is filled, 0..1, safe for empty or missing maxima. */
export function fraction(value: number, max: number): number {
  return max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
}
