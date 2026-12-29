import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { derive, makeRng } from '@/core/prng';
import { drifters, pose, skinOf } from './people';
import { SHOT, TAKES, WHEN } from './script';

describe('a body', () => {
  const g = skinOf(pose(makeRng(derive(0, 'body')), false));

  it('has a closed skin: each edge is shared by two triangles, once in each direction', () => {
    const edges = new Map<string, number>();
    const index = g.index!.array;
    for (let i = 0; i < index.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const key = `${index[i + k]}-${index[i + ((k + 1) % 3)]}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    let open = 0;
    for (const [key, many] of edges)
      if (edges.get(key.split('-').reverse().join('-')) !== many) open++;
    expect(open).toBe(0);
  });

  it('faces outward and stays light enough to draw many', () => {
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    const at = (k: number) => new Vector3().fromBufferAttribute(p, g.index!.getX(k));
    let same = 0;
    const many = g.index!.count / 3;
    for (let t = 0; t < many; t++) {
      const [a, b, c] = [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)];
      const face = b.sub(a).cross(c.sub(a));
      if (face.dot(new Vector3().fromBufferAttribute(n, g.index!.getX(t * 3))) > 0) same++;
    }
    expect(same / many).toBeGreaterThan(0.95);
    expect(many).toBeLessThan(6000);
  });
});

describe('the crew', () => {
  it('leaves only after the ship is cut open, and nobody drifts there at the end', () => {
    const all = drifters();
    for (const d of all) expect(d.from).toBeGreaterThan(WHEN.pierce);
    // Just before he asks for her, a body out there would be taken for hers.
    expect(all.filter((d) => d.until > SHOT.s62).length).toBe(0);
  });

  it('goes down and away, and nobody is left near the ship while two people look out of its windows', () => {
    const gone = drifters().filter((d) => d.from < WHEN.blast);
    expect(gone.length).toBeGreaterThan(10);
    for (const d of gone) {
      expect(d.at.y).toBeLessThan(-0.7);
      expect(d.go.y).toBeLessThan(0);
      expect(d.until).toBeLessThan(WHEN.spread + 1);
    }
  });

  it('comes no nearer to the camera than 80 m', () => {
    const { keys } = TAKES.find((k) => k.shot === '62')!;
    for (const d of drifters().filter((k) => k.from > WHEN.blast))
      for (const eye of keys.map((k) => k[1])) expect(d.at.distanceTo(eye)).toBeGreaterThan(8);
  });
});
