import { Matrix4, Quaternion, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { apart, BROKE, PIECE_GO, STRUCK } from './apart';
import { APART, PIECES, piecePose, WHEN } from './script';

const pose = (piece: number, since: number | null) => {
  APART.since = since;
  const m = piecePose(piece, BROKE + (since ?? 0), new Matrix4());
  const [at, turn] = [new Vector3(), new Quaternion()];
  m.decompose(at, turn, new Vector3());
  return { at, turn };
};
afterEach(() => {
  APART.since = null;
});

describe('the end of the Titan in the newer film', () => {
  it('turns every part as fast in the first second as in the last', () => {
    for (const piece of PIECES.keys()) {
      const turns = [0, 1, 7, 8].map((s) => pose(piece, s).turn);
      const first = turns[0]!.angleTo(turns[1]!);
      expect(first).toBeGreaterThan(0.02);
      expect(turns[2]!.angleTo(turns[3]!)).toBeCloseTo(first, 4);
    }
  });
  it('keeps all but the nose and the right hull in one piece', () => {
    const same = ['middle', 'stern', 'left', 'engines'].map((name) =>
      pose(PIECES.indexOf(name as (typeof PIECES)[number]), 6),
    );
    for (const p of same) expect(p.at.distanceTo(same[0]!.at)).toBeCloseTo(0);
    expect(pose(0, 6).at.distanceTo(same[0]!.at)).toBeGreaterThan(5);
    expect(pose(4, 6).at.distanceTo(same[0]!.at)).toBeGreaterThan(5);
  });
  it('leaves the older film as it was', () => {
    const before = pose(0, null).at;
    pose(0, 5);
    expect(pose(0, null).at.distanceTo(before)).toBe(0);
  });
  it('has no fire left after little more than a second, and is over before the older blast', () => {
    const { balls, jets } = apart();
    for (const b of balls) expect(b.from + b.life).toBeLessThan(BROKE + 1.2);
    for (const j of jets) expect(j.from + j.life).toBeLessThan(WHEN.blast);
  });
  it('sends the piece that strikes his ship straight from the break', () => {
    const at = APART.at.clone().addScaledVector(PIECE_GO, STRUCK.after);
    expect(at.distanceTo(STRUCK.at)).toBeCloseTo(0);
  });
});
