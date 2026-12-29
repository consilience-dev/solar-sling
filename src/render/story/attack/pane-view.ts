/**
 * Where the camera stands before Mira's window, in metres, seen from the middle of the pane. Outside is +z. The hull, the
 * reflection and Mira are drawn by different engines, and all of them follow these numbers.
 */
export interface PaneView {
  /** Where the camera stands and what it looks at, in metres, and its angle of view. */
  at: readonly [number, number, number];
  to: readonly [number, number, number];
  fov: number;
}
/** The pictures of her: medium close, then tighter, and that one again after his answer. */
export type PaneShot = '1b' | '1d' | '1d2';
/** The camera slides slowly toward the bow, which is on the left. `1d2` goes on from where `1d` ended. */
export const PANES: Record<PaneShot, { long: number; a: PaneView; b: PaneView }> = {
  '1b': {
    long: 2.4,
    a: { at: [0.26, 0.06, 1.6], to: [0.035, 0, -0.3], fov: 28 },
    b: { at: [0.15, 0.06, 1.58], to: [0.02, 0, -0.3], fov: 28 },
  },
  '1d': {
    long: 2.8,
    a: { at: [0.12, 0.05, 1.56], to: [-0.1, -0.03, -0.3], fov: 17 },
    b: { at: [0.01, 0.05, 1.51], to: [-0.11, -0.03, -0.3], fov: 17 },
  },
  '1d2': {
    long: 1.4,
    a: { at: [0.01, 0.05, 1.51], to: [-0.11, -0.03, -0.3], fov: 17 },
    b: { at: [-0.1, 0.05, 1.46], to: [-0.12, -0.03, -0.3], fov: 17 },
  },
};
export function paneView(shot: PaneShot, seconds: number): PaneView {
  const { long, a, b } = PANES[shot];
  const u = Math.min(1, Math.max(0, seconds / long));
  const mix = (p: number, q: number) => p + (q - p) * u;
  const each = (p: PaneView['at'], q: PaneView['at']) =>
    [mix(p[0], q[0]), mix(p[1], q[1]), mix(p[2], q[2])] as const;
  return { at: each(a.at, b.at), to: each(a.to, b.to), fov: mix(a.fov, b.fov) };
}
