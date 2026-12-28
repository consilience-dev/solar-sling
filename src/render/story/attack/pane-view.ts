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
/** The two pictures: medium close, then tighter. The camera slides slowly toward the bow, which is on the left. */
export const PANES: Record<'1b' | '1d', { long: number; a: PaneView; b: PaneView }> = {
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
};
export function paneView(shot: '1b' | '1d', seconds: number): PaneView {
  const { long, a, b } = PANES[shot];
  const u = Math.min(1, Math.max(0, seconds / long));
  const mix = (p: number, q: number) => p + (q - p) * u;
  const each = (p: PaneView['at'], q: PaneView['at']) =>
    [mix(p[0], q[0]), mix(p[1], q[1]), mix(p[2], q[2])] as const;
  return { at: each(a.at, b.at), to: each(a.to, b.to), fov: mix(a.fov, b.fov) };
}
