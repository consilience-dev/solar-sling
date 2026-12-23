import { expect, it } from 'vitest';
import { ARCHETYPE_IDS } from '@/contracts';
import { PATHS } from './swing';

it('ends every flight path with the arrow pointing the way the ship flies out', () => {
  for (const id of ARCHETYPE_IDS) {
    const n = PATHS[id].match(/-?(?:\d+\.?\d*|\.\d+)/g)!.map(Number);
    const [handleX, , x] = n.slice(-4) as [number, number, number, number];
    // The rest circle to a stop: at a kiosk, in a disc, round a pair.
    if (x > 1.3) expect(x - handleX, id).toBeGreaterThan(0.05);
    expect(Math.max(-n[0]!, x), id).toBeLessThanOrEqual(1.45);
  }
});
