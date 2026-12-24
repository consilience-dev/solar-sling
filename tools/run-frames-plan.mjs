/** What run-frames.mjs flies and when it takes a picture, apart from the browser. */

const TUNING = {
  /** The finer steps begin so long before the gate and the arrival, and end so long after them, s. */
  before: 3,
  after: 4,
  /** The computer has the last word before the result comes up, so the pictures go on for so long, s. */
  result: 8,
};

const NAMES = {
  ...{ SPACE: 'Space', SHIFT: 'ShiftLeft', ENTER: 'Enter' },
  ...{ UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight' },
};

/** `w`, `7`, `space` or `left` as the browser calls the key. Anything else is taken as its code already. */
export function codeOf(key) {
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
  if (/^\d$/.test(key)) return `Digit${key}`;
  return NAMES[key.toUpperCase()] ?? key;
}

/** `keys:seconds[:name]`, one after another with spaces between them. */
export function stepsOf(text) {
  return text
    .trim()
    .split(/\s+/)
    .map((step) => {
      const [keys, time, name = null] = step.split(':');
      const seconds = Number(time);
      if (!keys || !time || !(seconds >= 0)) throw new Error(`Not a step: ${step}`);
      return { keys: keys === '-' ? [] : keys.split('+'), seconds, name };
    });
}

/** When to take a picture, s: every `every`, and every `close` round the gate and round the arrival. */
export function momentsOf({ gate, aboard, every, close }) {
  if (!(every > 0 && close > 0)) throw new Error('--every and --close are seconds, above 0.');
  const { before, after, result } = TUNING;
  const end = gate + aboard + result;
  const times = new Set();
  const add = (seconds) => times.add(Number(seconds.toFixed(3)));
  for (let i = 1; i * every <= end; i++) add(i * every);
  for (const join of [gate, gate + aboard])
    for (let i = -Math.floor(before / close); i * close <= after + 1e-9; i++)
      if (join + i * close > 0) add(join + i * close);
  add(end);
  return [...times].sort((a, b) => a - b);
}
