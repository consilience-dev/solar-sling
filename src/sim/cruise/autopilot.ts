import type { CruisePolicy } from '@/contracts/bots';
import type { CruiseState } from '@/contracts/cruise';
import { RingState } from './state';

const TUNING = {
  /** Steering per radian of heading error, before clamping to full deflection. */
  gain: 12,
  /** Start correcting when the predicted miss exceeds this fraction of the ring (or capture) radius. */
  startMiss: 0.6,
  /** Keep correcting until the predicted miss is below this fraction. */
  stopMiss: 0.1,
};

/**
 * Reference pilot: aims at the next pending ring of the target destination, or at the destination once the
 * rings are behind. It coasts while its course is good enough, which is what saves fuel. It does not
 * look at hazards. One instance flies one ship at a time, because it remembers whether it is correcting.
 */
export function createAutopilot(): CruisePolicy {
  let correcting = false;
  return {
    reset() {
      correcting = false;
    },
    act(s, out) {
      out.yaw = 0;
      out.pitch = 0;
      out.boost = false;

      const aim = findAim(s);
      const dx = aim.x - s.x;
      const dy = aim.y - s.y;
      const dz = aim.z - s.z;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (distance === 0) return;

      // Heading error as sines, along the ship's right (yaw) and up (pitch) axes.
      const inv = 1 / Math.sqrt(s.nx * s.nx + s.nz * s.nz);
      const rx = s.nz * inv;
      const rz = -s.nx * inv;
      const yaw = (dx * rx + dz * rz) / distance;
      const pitch = (dx * s.ny * rz + dy * (s.nz * rx - s.nx * rz) - dz * s.ny * rx) / distance;

      const miss = Math.sqrt(yaw * yaw + pitch * pitch) * distance;
      correcting = miss > aim.radius * (correcting ? TUNING.stopMiss : TUNING.startMiss);
      if (!correcting) return;
      out.yaw = yaw * TUNING.gain;
      out.pitch = pitch * TUNING.gain;
      const deflection = Math.sqrt(out.yaw * out.yaw + out.pitch * out.pitch);
      if (deflection > 1) {
        out.yaw /= deflection;
        out.pitch /= deflection;
      }
    },
  };
}

function findAim(s: CruiseState): { x: number; y: number; z: number; radius: number } {
  const { destinations, length, ringRadius } = s.leg;
  let firstRing = 0;
  for (const { nodeId, rings, x, y, captureRadius } of destinations) {
    if (nodeId === s.targetNode) {
      for (let k = 0; k < rings.length; k += 3) {
        if (s.ringState[firstRing + k / 3] !== RingState.Pending) continue;
        return { x: rings[k]!, y: rings[k + 1]!, z: rings[k + 2]!, radius: ringRadius };
      }
      return { x, y, z: length, radius: captureRadius };
    }
    firstRing += rings.length / 3;
  }
  throw new Error(`target node ${s.targetNode} is not a destination of this leg`);
}
