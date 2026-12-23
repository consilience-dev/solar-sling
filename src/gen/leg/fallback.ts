import type { BalanceConfig } from '@/contracts/balance';
import type { LegDestination } from '@/contracts/cruise';
import { TAU } from '@/core/dmath';
import { gapRadius, HAZARD_COUNT, type LegPlan } from './build';
import { Course } from './course';
import { mix, offset } from './lines';

/** The hand-laid course for when no generated one passes: three rings of rocks around a direct route. */
const TUNING = {
  planes: [0.26, 0.42, 0.58],
  depth: 180,
  radius: 300,
  rockRadius: 24,
  /** Rocks stand this far outside the gap, cu. */
  rockGap: 40,
  /** Consecutive rocks of a ring are staggered along the leg, cu. */
  stagger: 60,
  wisps: 5,
  /** Blooms sit between the rocks, this far outside the gap, cu. */
  bloomGap: 50,
};

export function fallbackCourse(
  destinations: readonly LegDestination[],
  plan: LegPlan,
  balance: BalanceConfig,
): Course {
  const course = new Course(balance, plan.parW);
  const { legLengthCu: length, padWispFuel, padBloomFuel } = balance.cruise;
  const d = destinations[destinations.length >> 1]!;
  const at = (z: number) => ({ x: (d.x * z) / length, y: (d.y * z) / length, z });
  const radius = gapRadius(plan.tier, balance);
  const perRing = Math.ceil(HAZARD_COUNT[0] / TUNING.planes.length);
  for (const f of TUNING.planes) {
    const centre = at(f * length);
    const gap = { a: at(centre.z - TUNING.depth), b: at(centre.z + TUNING.depth), radius };
    const { radius: size, depth } = TUNING;
    course.landmarks.push({ kind: 'asteroids', centre, radius: size, depth, gap, route: 0 });
    for (let i = 0; i < TUNING.wisps; i++) {
      course.tryPickup('fuel', padWispFuel, mix(gap.a, gap.b, i / (TUNING.wisps - 1)));
    }
    course.tryPickup('fuel', padBloomFuel, offset(centre, radius + TUNING.bloomGap, 0));
    const reach = radius + TUNING.rockGap + TUNING.rockRadius;
    for (let i = 0; i < perRing; i++) {
      const p = offset(centre, reach, (TAU * (i + 0.5)) / perRing, ((i % 3) - 1) * TUNING.stagger);
      course.tryHazard({ kind: 'debris', ...p, radius: TUNING.rockRadius, damage: 1 });
    }
  }
  return course;
}
