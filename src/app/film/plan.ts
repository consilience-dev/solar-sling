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
}
export interface Plan {
  length: number;
  shots: Shot[];
  voice: Voice[];
  /** The film's whole sound in one file, from its first second on. */
  mix?: string;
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

/** Engines that hold only one shot at a time. Getting the next one ready throws away the one in the picture. */
const HOLDS_ONE = ['mira'];
/** Which engines may get the next shot ready while this one still plays. */
export const readied = (now: Shot, next: Shot): string[] =>
  layersOf(next).filter((name) => !HOLDS_ONE.includes(name) || !layersOf(now).includes(name));

const BREATH = 0.3;
/** Whose lips move in the pictures of an engine. Everybody else is only heard. */
const SPEAKS: Record<string, string> = { inside: 'HIM', mira: 'MIRA' };
/** The line at a time that somebody says whom this engine draws. A breath before it and after it belongs to it. */
export function lineOf(voice: readonly Voice[], engine: string, time: number): Voice | undefined {
  const who = SPEAKS[engine];
  return voice.find((v) => v.who === who && time >= v.at - BREATH && time < v.at + v.dur + BREATH);
}

/** All that the person of an engine says during a shot. */
export function linesIn(voice: readonly Voice[], engine: string, shot: Shot): Voice[] {
  const who = SPEAKS[engine];
  return voice.filter((v) => v.who === who && v.at < shot.at + shot.dur && v.at + v.dur > shot.at);
}
