import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { WHEN } from '../../attack/script';
import { ARRIVAL, PARTS } from './shots';

const look = () => ({ at: new Vector3(), to: new Vector3(), fov: 0 });

describe('the shots outside the ships', () => {
  it('have names of their own and a camera that holds from start to end', () => {
    expect(new Set(PARTS.map((p) => p.id)).size).toBe(PARTS.length);
    for (const p of PARTS)
      for (let s = 0; s <= p.dur + 1e-9; s += p.dur / 20) {
        const l = look();
        const { focus, exposure = 1 } = p.camera(s, l);
        for (const x of [...l.at, ...l.to, l.fov, exposure, focus?.at ?? 0, focus?.open ?? 0])
          expect(Number.isFinite(x), `${p.id} at ${s}`).toBe(true);
        expect(l.at.distanceTo(l.to)).toBeGreaterThan(0.3);
      }
  });

  it('never jump: from one picture to the next a camera turns less than a degree', () => {
    for (const p of PARTS) {
      const [a, b, u, w] = [look(), look(), new Vector3(), new Vector3()];
      let last = 0;
      for (let s = 0; s + 1 / 24 <= p.dur; s += 1 / 24) {
        p.camera(s, a);
        p.camera(s + 1 / 24, b);
        u.copy(a.to).sub(a.at).normalize();
        w.copy(b.to).sub(b.at).normalize();
        const turn = (u.angleTo(w) * 180) / Math.PI;
        // One that follows a ship turns as the ship flies. It jumps if all at once it turns faster or slower.
        expect(turn, `${p.id} at ${s}`).toBeLessThan(p.follows ? 6 : 1);
        if (p.follows && s > 0) expect(Math.abs(turn - last), `${p.id} at ${s}`).toBeLessThan(1);
        last = turn;
      }
    }
  });

  it('bend the stars before the enemy is there, and let go of them after', () => {
    const first = ARRIVAL[0]!;
    const bent = (s: number) => first.camera(s, look()).focus!.bend!;
    const comes = Array.from({ length: 60 }, (_, i) => i / 10).find(
      (s) => first.when(s) > WHEN.warp,
    )!;
    expect(bent(0).by).toBe(0);
    expect(bent(comes - 0.3).by).toBeGreaterThan(0.9);
    expect(bent(first.dur).by).toBeCloseTo(0);
    expect(bent(first.dur).wet).toBeCloseTo(0);
  });
});
