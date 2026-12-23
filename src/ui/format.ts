/** Number formatting for the interface. Locale-independent so screenshots and tests are stable. */
const MINUS = '\u2212';

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, ',');

/** Speed as a fraction of light speed. Truncated, so it never claims 1.0000. */
export function formatBeta(beta: number): string {
  const units = Math.floor(Math.min(Math.max(beta, 0), 0.9999) * 1e4 + 1e-6);
  return `0.${String(units).padStart(4, '0')}`;
}

export function formatGamma(gamma: number): string {
  return `×${gamma < 100 ? gamma.toFixed(1) : group(String(Math.round(gamma)))}`;
}

/** Whole number with thousands separators: 26700 becomes 26,700. */
/** 3 snacks that were added up as 2.9999999 are still 3. */
const STOCK_SLACK = 1e-6;

export function formatInt(value: number): string {
  const n = Math.round(value);
  return `${n < 0 ? MINUS : ''}${group(String(Math.abs(n)))}`;
}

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

export function formatRations(rations: number): string {
  return Math.max(0, rations).toFixed(1);
}

export type ParState = 'ahead' | 'behind' | 'level';
export function parState(w: number, parW: number): ParState {
  const diff = w - parW;
  if (Math.abs(diff) < 0.01) return 'level';
  return diff > 0 ? 'ahead' : 'behind';
}
export const PAR_LABEL: Record<ParState, string> = {
  ahead: 'ahead of par',
  behind: 'behind par',
  level: 'on par',
};

/** Share of a bar that is filled, 0..1, safe for empty or missing maxima. */
export function fraction(value: number, max: number): number {
  return max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
}
