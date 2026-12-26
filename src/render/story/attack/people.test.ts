import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { derive, makeRng } from '@/core/prng';
import { drifters, pose, skinOf, wounded } from './people';
import { WHEN } from './script';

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
  it('leaves only after the ship is cut open, and some are there at the end', () => {
    const all = drifters();
    for (const d of all) expect(d.from).toBeGreaterThan(WHEN.pierce);
    expect(all.filter((d) => d.until > WHEN.end).length).toBeGreaterThan(5);
  });

  it('has one who is hurt, with red on the front of the body only', () => {
    expect(drifters().filter((d) => d.isHurt).length).toBe(1);
    const g = wounded(skinOf(pose(makeRng(derive(0, 'body')), false)));
    const [p, c] = [g.getAttribute('position'), g.getAttribute('color')];
    let red = 0;
    for (let i = 0; i < c.count; i++) {
      if (c.getX(i) < 0.25 || c.getY(i) > 0.035) continue;
      red++;
      expect(p.getZ(i)).toBeGreaterThanOrEqual(0);
    }
    expect(red).toBeGreaterThan(20);
  });
});
