import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseHazard } from '@/contracts/cruise';
import type { RegionId } from '@/contracts/galaxy';
import { hazardRange } from './build';
import type { Course } from './course';
import { pointOn } from './lines';

/**
 * The hand-laid course for when no generated one passes. Lines never climb above `shelf`, so
 * everything sits on two shelves, one above and one below them, whatever the bearings are.
 */
const TUNING = {
  wispGap: 120,
  /** First wisp of each true line, as a fraction of the leg. */
  chainFrom: 0.5,
  /** Total number of wisps, on the true lines and in one more chain. */
  wisps: { perLine: 5, perLineCrowded: 4, crowdedFrom: 4, total: 18 },
  bloomPlanes: [0.36, 0.6],
  /** Blooms and rocks keep this height above or below the highest line at their plane, cu. */
  shelf: 180,
  linkPlane: 0.2,
  linkHeight: 70,
  rockRadius: 14,
  /** Each bloom hides behind a rock this far in front of it, cu. */
  guardGap: 45,
  rockPlanes: [0.2, 0.66] as const,
  rockShelf: 330,
};

export function fallbackCourse(course: Course, region: RegionId, balance: BalanceConfig): Course {
  const { destinations, length, trueLines, levelRoom } = course;
  const { padWispFuel, padBloomFuel } = balance.cruise;
  const { wisps, wispGap } = TUNING;
  const top = Math.max(...destinations.map((d) => Math.abs(d.y)));
  const rock = (x: number, y: number, z: number): CruiseHazard => {
    return { kind: 'debris', x, y, z, radius: TUNING.rockRadius, damage: 1 };
  };

  const crowded = trueLines.length >= wisps.crowdedFrom;
  const perLine = crowded ? wisps.perLineCrowded : wisps.perLine;
  for (const line of trueLines) {
    for (let i = 0; i < perLine; i++) {
      const p = pointOn(line, TUNING.chainFrom * length + i * wispGap, length);
      const height = Math.max(Math.abs(p.y), levelRoom + 1);
      course.addPickup('fuel', padWispFuel, { ...p, y: line.y < 0 ? -height : height });
    }
  }
  const middle = trueLines[trueLines.length >> 1]!;
  for (let i = trueLines.length * perLine; i < wisps.total; i++) {
    const row = i - trueLines.length * perLine;
    const p = pointOn(middle, TUNING.linkPlane * length + row * wispGap, length);
    course.addPickup('fuel', padWispFuel, {
      ...p,
      y: p.y + Math.sign(middle.y || 1) * TUNING.linkHeight,
    });
  }
  TUNING.bloomPlanes.forEach((f, i) => {
    const p = pointOn(middle, f * length, length);
    const y = (i % 2 === 0 ? 1 : -1) * (top * f + TUNING.shelf);
    course.addPickup('fuel', padBloomFuel, { ...p, y });
    course.hazards.push(rock(p.x, y, p.z - TUNING.guardGap));
  });
  const [first, last] = TUNING.rockPlanes;
  const count = hazardRange(region)[0] - course.hazards.length;
  for (let i = 0; i < count; i++) {
    const p = pointOn(middle, length * (first + ((last - first) * i) / (count - 1)), length);
    course.hazards.push(rock(p.x, i % 2 === 0 ? TUNING.rockShelf : -TUNING.rockShelf, p.z));
  }
  return course;
}
