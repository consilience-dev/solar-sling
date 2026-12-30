import { GROUND_LOOKS, type GroundLook } from '@/render/voyage/looks';
import { groundLookOf } from '@/render/voyage/made';
import type { voyage } from '@/sim';

/** How the planet of this test is drawn, where that is more than its numbers say. */
const TUNING = {
  /** Shares of the usual gas and haze in its air. A clear day: far mountains keep their colours. */
  gas: 0.55,
  haze: 0.3,
  grain: [0.5, 0.8] as const,
  wall: [0.45, 0.95, 0.6] as const,
};

export function dress(body: voyage.Body, more: Partial<GroundLook> = {}): void {
  const look = body.world && groundLookOf(body.world);
  if (!look?.air) throw new Error('The planet of this test has no air');
  const { gas, haze, grain, wall } = TUNING;
  const times = (v: readonly [number, number, number], k: number) =>
    [v[0] * k, v[1] * k, v[2] * k] as const;
  const fine: GroundLook = {
    ...{ ...look, grain, wall, isFine: true, ...more },
    air: { ...look.air, gas: times(look.air.gas, gas), dust: times(look.air.dust, haze) },
  };
  (GROUND_LOOKS as Record<string, GroundLook>)[body.id] = fine;
}
