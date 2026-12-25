import { Vector4 } from 'three';
import { map, type momentum } from '@/sim';

const TUNING = {
  /** The skin of a rock has dents, so its ground lies below the ball that is hit, by up to this share of its radius. */
  dent: 0.25,
  /** On a flat hull the mark reaches so many of its own radii to either side of the face. */
  flat: 1,
};

/**
 * The marks of hits, for the shaders of what can carry them: `#include <scars>`, these `uniforms` and `defines`. They are
 * worked out anew for every picture from what the run says, so a jump in time shows the right ones.
 */
export class Scars {
  readonly defines = { SCARS: map.MOST_SCARS };
  private readonly at: momentum.Dir = [0, 0, 0];
  readonly uniforms = {
    uScars: { value: 0 },
    uScarPlace: { value: Array.from({ length: map.MOST_SCARS }, () => new Vector4()) },
    uScarOut: { value: Array.from({ length: map.MOST_SCARS }, () => new Vector4(0, 1, 0, 0)) },
    uScarDeep: { value: new Array<number>(map.MOST_SCARS).fill(0) },
  };

  /** `now` is the clock of the map. */
  update(leg: momentum.FlightLeg, scars: readonly map.Scar[], now: number): void {
    const { uScars, uScarPlace, uScarOut, uScarDeep } = this.uniforms;
    uScars.value = scars.length;
    scars.forEach((scar, i) => {
      const rock = scar.rock === undefined ? null : leg.rocks[scar.rock]!;
      const [x, y, z] = rock ? map.rockAt(rock, now, this.at) : [0, 0, 0];
      const radius = map.scarRadius(scar);
      const [ox, oy, oz] = scar.out;
      uScarPlace.value[i]!.set(x + scar.x, y + scar.y, -(z + scar.z), radius);
      uScarOut.value[i]!.set(ox, oy, -oz, map.scarHeat(scar, now));
      uScarDeep.value[i] = Math.max(TUNING.flat * radius, rock ? TUNING.dent * rock.radius : 0);
    });
  }
}
