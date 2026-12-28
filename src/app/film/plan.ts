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
  at: number;
  dur: number;
  who: string;
  words?: string;
  fx?: string;
}
export interface SoundCue {
  file: string | null;
  at: number;
  gain?: number;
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
