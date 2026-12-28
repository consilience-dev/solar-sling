import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { KINDS, sheet, sizeOf } from './sheets.js';

describe('the sheets of paper', () => {
  it('are no bigger than a page, creased, and alike each time', () => {
    for (let i = 0; i < 24; i++) {
      const [w, h] = sizeOf(i) as [number, number];
      expect(Math.max(w, h)).toBeLessThan(22);
      const [a, b] = [sheet({ THREE }, i), sheet({ THREE }, i)];
      const at = a.attributes.position;
      expect([...at.array]).toEqual([...(b.attributes.position as THREE.BufferAttribute).array]);
      const z = Array.from({ length: at.count }, (_, j) => at.getZ(j));
      const deep = Math.max(...z) - Math.min(...z);
      expect(deep, `sheet ${i}`).toBeGreaterThan(0.5);
      expect(deep, `sheet ${i}`).toBeLessThan(4);
    }
  });

  it('each show one page of the picture and nothing of the next', () => {
    for (let i = 0; i < KINDS * 2; i++) {
      const page = sheet({ THREE }, i).attributes.page as THREE.BufferAttribute;
      const from = (i % KINDS) / KINDS;
      for (let j = 0; j < page.count; j++) {
        expect(page.getX(j)).toBeGreaterThan(from);
        expect(page.getX(j)).toBeLessThan(from + 1 / KINDS);
      }
    }
  });
});
