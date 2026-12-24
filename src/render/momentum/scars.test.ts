import { describe, expect, it } from 'vitest';
import { type map, momentum } from '@/sim';
import { Scars } from './scars';
import { drawnRocks } from './stand-in';

const rock = { x: 10, y: 20, z: 300, radius: 80, vx: 0, vy: 0, vz: 0 };
const base = momentum.makeLeg(3);
const scar: map.Scar = { rock: 0, x: 0, y: 0, z: -80, out: [0, 0, -1], t: 2, speed: 300 };

describe('the marks of hits in the picture', () => {
  it('go with the rock that was hit, in the axes of the world', () => {
    const scars = new Scars();
    const leg = { ...base, rocks: [{ ...rock, vx: 5 }] };
    const { uScars, uScarPlace, uScarOut } = scars.uniforms;
    for (const now of [2, 12]) {
      scars.update(leg, [scar], now);
      expect(uScars.value).toBe(1);
      expect(uScarPlace.value[0]!.toArray().slice(0, 3)).toEqual([10 + 5 * now, 20, -220]);
      expect(uScarOut.value[0]!.z).toBe(1);
    }
  });

  it('are the same whenever the same moment is shown, and gone before the hit', () => {
    const scars = new Scars();
    const leg = { ...base, rocks: [rock] };
    const { uScars, uScarOut } = scars.uniforms;
    scars.update(leg, [scar], 3);
    const heat = uScarOut.value[0]!.w;
    scars.update(leg, [scar], 30);
    expect(uScarOut.value[0]!.w).toBeLessThan(heat);
    scars.update(leg, [scar], 3);
    expect(uScarOut.value[0]!.w).toBe(heat);
    scars.update(leg, [], 1);
    expect(uScars.value).toBe(0);
  });

  it('stay on what has a picture of its own, while a plain rock flies apart', () => {
    const giants = [{ kind: 'long', rocks: [1, 2] }];
    const leg = { ...base, rocks: [rock, rock, rock, rock], giants };
    const landmark = { ...rock, kind: 'station', rock: 3 };
    expect([...drawnRocks({ ...leg, landmark } as momentum.FlightLeg)].sort()).toEqual([1, 2, 3]);
  });
});
