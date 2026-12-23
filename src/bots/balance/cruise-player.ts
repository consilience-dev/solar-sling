import type { CruisePolicy, SkillProfile } from '@/contracts/bots';
import type { Rng } from '@/contracts/core-api';
import { DT } from '@/contracts/units';
import { createAutopilot } from '@/sim/cruise';

const TUNING = {
  /** Seconds of full steering the wrong way that make up a lapse. Enough to leave a ring. */
  lapseSeconds: 0.6,
};

/**
 * The reference autopilot with lapses: before each approach ring the player may fail to line up, and then
 * veers off and flies on until that ring is behind. Dodging hazards is left to luck, as the autopilot does.
 */
export function createCruisePlayer(profile: SkillProfile, rng: Rng): CruisePolicy {
  const pilot = createAutopilot();
  let ring = -1;
  let lapse = false;
  let veerLeft = 0;
  let side = 1;
  return {
    reset(s) {
      pilot.reset(s);
      ring = -1;
      lapse = false;
    },
    act(s, out) {
      const target = s.leg.destinations.find((d) => d.nodeId === s.targetNode)!;
      let next = 0;
      while (next * 3 < target.rings.length && target.rings[next * 3 + 2]! <= s.z) next++;
      if (next !== ring) {
        ring = next;
        // The first ring takes the whole leg to line up, and the last stretch is the destination itself.
        const isRing = next > 0 && next * 3 < target.rings.length;
        lapse = isRing && !rng.chance(profile.cruiseSkill);
        veerLeft = Math.round(TUNING.lapseSeconds / DT);
        side = rng.chance(0.5) ? 1 : -1;
      }
      pilot.act(s, out);
      if (!lapse) return;
      out.yaw = veerLeft-- > 0 ? side : 0;
      out.pitch = 0;
    },
  };
}
