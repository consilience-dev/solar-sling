/** film.json, which the film's lead keeps: what is seen and heard when. */
export interface Shot {
  id: string;
  at: number;
  dur: number;
  /** One engine, or two with a plus between them: the one at the back first. */
  engine: string;
}
export interface Voice {
  id: string;
  file: string | null;
  /** Where in its file it starts, in seconds. */
  from?: number;
  at: number;
  dur: number;
  who: string;
  words?: string;
  fx?: string;
}
export interface SoundCue {
  id: string;
  file: string | null;
  at: number;
  /** When it ends, or null if it plays to its own end. */
  until?: number | null;
  level?: number;
  fadeIn?: number;
  fadeOut?: number;
  loop?: boolean;
}
export interface Plan {
  length: number;
  shots: Shot[];
  voice: Voice[];
  sounds: SoundCue[];
}

/** The number of the shot that shows at a time. */
export function shotAt(shots: readonly Shot[], time: number): number {
  return Math.max(
    0,
    shots.findLastIndex((s) => time >= s.at),
  );
}

/** Which canvases show, the lowest first. In the shots through her window the hull with its hole lies over Mira. */
export function layersOf(shot: Shot): string[] {
  const names = shot.engine.split('+');
  return names[0] === 'outside' && names.length > 1 ? names.reverse() : names;
}

const BREATH = 0.3;
/** Whose lips move in the pictures of an engine. Everybody else is only heard. */
const SPEAKS: Record<string, string> = { inside: 'HIM', mira: 'MIRA' };
/** The line at a time that somebody says whom this engine draws. A breath before it and after it belongs to it. */
export function lineOf(voice: readonly Voice[], engine: string, time: number): Voice | undefined {
  const who = SPEAKS[engine];
  return voice.find((v) => v.who === who && time >= v.at - BREATH && time < v.at + v.dur + BREATH);
}

/** How a sound of `length` seconds plays when the film starts at `now`: null if it is over. */
export function placeSound(cue: SoundCue, length: number, now: number) {
  const { at, until, level = 1, fadeIn = 0, fadeOut = 0, loop = false } = cue;
  const end = until ?? (loop ? Number.POSITIVE_INFINITY : at + length);
  const last = loop ? end : Math.min(end, at + length);
  if (last <= now) return null;
  const start = Math.max(at, now);
  const into = start - at;
  /** How loud it is at a time of the film. */
  const loud = (t: number) =>
    level * Math.min(1, fadeIn > 0 ? (t - at) / fadeIn : 1, fadeOut > 0 ? (last - t) / fadeOut : 1);
  const turns = [at + fadeIn, last - fadeOut].filter(
    (t) => Number.isFinite(t) && t > start && t < last,
  );
  const times = [start, ...turns.sort((a, b) => a - b), ...(Number.isFinite(last) ? [last] : [])];
  const points = times.map((t) => ({ at: t, gain: Math.max(0, loud(t)) }));
  return { start, offset: loop ? into % length : into, end: last, points };
}
