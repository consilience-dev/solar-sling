import { PANES } from '@/render/story/attack/pane-view';
import type { Point, ShotInfo } from './engine';

const CM = 100;
const cm = (p: readonly number[]) => p.map((x) => Math.round(x * CM * 10) / 10) as Point;

/** For a shot of her window from outside: its camera, so that Mira stands where the hull and the glass expect her. */
export function windowOf(shot: string): Pick<ShotInfo, 'window'> {
  const pane = Object.entries(PANES).find(([id]) => id === shot)?.[1];
  if (!pane) return {};
  const { a, b } = pane;
  return { window: { from: [cm(a.at), cm(a.to)], to: [cm(b.at), cm(b.to)], fov: a.fov } };
}
