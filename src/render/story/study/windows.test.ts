import type { InstancedMesh } from 'three';
import { expect, it } from 'vitest';
import { weld } from '../attack/weld';
import { warship } from './warship';

it('keeps the strips of a window and its frame together, with one lot', () => {
  const lots = weld(warship('home'), true)
    .filter((w) => w.isLight)
    .flatMap(({ geometry }) => {
      const bit = geometry.getAttribute('aBit');
      return Array.from({ length: bit.count / 36 }, (_, i) => bit.getW(i * 36));
    });
  const ship = warship('home');
  let windows = 0;
  ship.traverse((o) => {
    if (o.userData.partOf && o.userData.isLight) windows = (o as InstancedMesh).count;
  });
  expect(windows).toBeGreaterThan(100);
  // Three strips each: as many lots three times over as there are windows.
  const times = new Map<number, number>();
  for (const l of lots) times.set(l, (times.get(l) ?? 0) + 1);
  expect([...times.values()].filter((n) => n % 3 === 0).length).toBeGreaterThan(windows * 0.95);
});
