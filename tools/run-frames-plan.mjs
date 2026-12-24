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

/** Two moments closer than this are one, s. */
const SAME = 1e-6;

/**
 * Keys on the clock of a flight, with commas between them: `Space 0-2.56, D 3.38+0.48, V 5.04+0.28`. From one moment to
 * another, or from a moment on for so long. They may overlap. A key that is held twice at once would be let go by the
 * first of the two, so that is a mistake.
 */
export function holdsOf(text) {
  const holds = text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [, key, from, sign, to] = /^(\S+)\s+([\d.]+)\s*([-+])\s*([\d.]+)$/.exec(part) ?? [];
      const start = Number(from);
      const end = sign === '+' ? start + Number(to) : Number(to);
      if (!key || !(end > start)) throw new Error(`Not a key on the clock: ${part}`);
      return { code: codeOf(key), from: start, to: end };
    });
  for (const a of holds)
    for (const b of holds)
      if (a !== b && a.code === b.code && a.from <= b.from && b.from < a.to - SAME)
        throw new Error(`${a.code} is held twice at ${b.from} s.`);
  return holds;
}

/** What happens on the way to `end`, by the frame: keys let go before others go down, then a line or a picture. */
export function eventsOf({ holds, shots, every, end, frame }) {
  if (!(every > 0)) throw new Error('--every is in seconds, above 0.');
  const events = new Map();
  const at = (seconds) => {
    const n = Math.round(seconds / frame);
    if (!events.has(n)) events.set(n, { frame: n, up: [], down: [], isLine: false, isShot: false });
    return events.get(n);
  };
  for (const { code, from, to } of holds) {
    at(from).down.push(code);
    at(to).up.push(code);
  }
  for (let i = 1; i * every <= end + SAME; i++) at(i * every).isLine = true;
  for (const seconds of shots) Object.assign(at(seconds), { isLine: true, isShot: true });
  at(end).isLine = true;
  const last = Math.round(end / frame);
  return [...events.values()].filter((e) => e.frame <= last).sort((a, b) => a.frame - b.frame);
}
