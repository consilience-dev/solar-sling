import type { momentum } from '@/sim';

type Opening = NonNullable<momentum.FlightSurface['openings']>[number];

const TUNING = {
  /** The sun is a little wide here, so that shadows have soft edges: its rays, as shares of its height. */
  rays: [0.72, 1, 1.32],
  /** How far apart a ray looks at the rock, cu. */
  step: 34,
  /** Ways round a place in which it looks for the walls, and how far and how finely, cu. */
  round: 6,
  far: 700,
  near: 24,
};

/** What a course says of the ground that it runs through. */
export interface Ground {
  rim: number;
  ledge: number;
  floor: number;
  sun: momentum.Dir;
  low: Opening[];
  high: Opening[];
}

export const groundOf = (leg: momentum.FlightLeg): Ground | null =>
  (leg as { ground?: Ground }).ground ?? null;

/** A place on the plan lies in one of the openings. */
export function isOpen(openings: readonly Opening[], x: number, z: number): boolean {
  for (const { x: ox, z: oz, way, length, width, bend } of openings) {
    const dx = x - ox;
    const dz = z - oz;
    const far = dx * way[0] + dz * way[2];
    const beside = dx * way[2] - dz * way[0];
    if (bend === undefined) {
      if (Math.abs(beside) <= width / 2 && Math.abs(far) <= length / 2) return true;
      continue;
    }
    const away = Math.hypot(far, beside);
    if (Math.abs(away - bend) > width / 2) continue;
    if (Math.abs(Math.atan2(beside, far) * bend) <= length / 2) return true;
  }
  return false;
}

/** The light in a canyon, worked out on its plan: where the sun reaches, and how much of the sky is seen. */
export class CanyonLight {
  constructor(private readonly ground: Ground) {}

  private isAir(x: number, y: number, z: number): boolean {
    const { rim, ledge, floor, low, high } = this.ground;
    if (y >= rim) return true;
    if (y < floor) return false;
    return isOpen(y >= ledge ? high : low, x, z);
  }

  /** The share of the sun that a place sees, 0 to 1. */
  sunAt(x: number, y: number, z: number): number {
    const { rays, step } = TUNING;
    const { sun, rim } = this.ground;
    const flat = Math.hypot(sun[0], sun[2]);
    const [wx, wz] = [sun[0] / flat, sun[2] / flat];
    let seen = 0;
    for (const ray of rays) {
      const climb = (sun[1] / flat) * ray;
      let far = step / 2;
      while (y + far * climb < rim && this.isAir(x + wx * far, y + far * climb, z + wz * far))
        far += step;
      if (y + far * climb >= rim) seen += 1 / rays.length;
    }
    return seen;
  }

  /** The share of the sky that a place sees, 0 to 1. */
  skyAt(x: number, y: number, z: number): number {
    const { round, far, near } = TUNING;
    const { rim } = this.ground;
    if (y >= rim) return 1;
    let seen = 0;
    for (let i = 0; i < round; i++) {
      const angle = (2 * Math.PI * (i + 0.5)) / round;
      const [wx, wz] = [Math.cos(angle), Math.sin(angle)];
      let away = near / 2;
      while (away < far && this.isAir(x + wx * away, y + 1, z + wz * away)) away *= 1.5;
      const up = rim - y;
      seen += (1 - up / Math.hypot(up, away)) / round;
    }
    return seen;
  }
}
