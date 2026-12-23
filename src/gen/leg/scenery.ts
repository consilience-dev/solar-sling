import type { Rng } from '@/contracts/core-api';
import type { CruiseBackdrop, LegDestination, NebulaSpec } from '@/contracts/cruise';
import type { MapNode } from '@/contracts/galaxy';
import { cos, sin, TAU } from '@/core/dmath';
import type { Landmark } from './course';
import { distanceToSegment } from './lines';
import { REGION_COURSE, type RegionCourse } from './tables';

const TUNING = {
  /** A nebula place is a little larger than its field of clouds. */
  placeSpread: 1.2,
  minNebulae: 3,
  maxNebulae: 6,
  radius: [450, 1250] as const,
  /** Least distance from every line, in radii (04-cruise-spec §5 asks for 1.2 off the axis). */
  offAxis: 1.25,
  /** How much further out a nebula may drift, in radii. */
  drift: 1.2,
  planes: [0.25, 1] as const,
  /** Share of nebulae in the accent palette of their region. */
  accentShare: 0.35,
  pushStep: 100,
  /** Turns between consecutive nebulae: the golden angle keeps any number of them spread out. */
  turnStep: 0.382,
  angleJitter: 0.3,
};

/**
 * Nebulae: one around every nebula place, to be flown through, and others in the distance, clear of the
 * direct routes. Consecutive ones land on different sides.
 */
export function placeNebulae(
  rng: Rng,
  destinations: readonly LegDestination[],
  landmarks: readonly Landmark[],
  length: number,
  from: MapNode['region'],
  to: MapNode['region'],
): NebulaSpec[] {
  const near = landmarks
    .filter((l) => l.kind === 'nebula')
    .map(({ centre, radius }): NebulaSpec => {
      const look = lookOf(rng, REGION_COURSE[to]);
      return { ...centre, radius: radius * TUNING.placeSpread, ...look, seed: rng.u32() };
    });
  const count = rng.int(TUNING.minNebulae, TUNING.maxNebulae - near.length);
  return [...near, ...distantNebulae(rng, destinations, length, from, to, count)];
}

function lookOf(rng: Rng, region: RegionCourse): Pick<NebulaSpec, 'kind' | 'palette'> {
  const kinds = Object.keys(region.nebulae) as Array<NebulaSpec['kind']>;
  const kind = kinds[rng.weighted(kinds.map((k) => region.nebulae[k]!))]!;
  return { kind, palette: region.palettes[rng.chance(TUNING.accentShare) ? 1 : 0] };
}

function distantNebulae(
  rng: Rng,
  destinations: readonly LegDestination[],
  length: number,
  from: MapNode['region'],
  to: MapNode['region'],
  count: number,
): NebulaSpec[] {
  const start = { x: 0, y: 0, z: 0 };
  const ends = destinations.map(({ x, y }) => ({ x, y, z: length }));
  const turn = rng.range(0, TAU);
  const [near, far] = TUNING.planes;
  return Array.from({ length: count }, (_, i) => {
    const f = near + ((far - near) * (i + rng.float())) / count;
    const region = REGION_COURSE[f < (near + far) / 2 ? from : to];
    const radius = rng.range(...TUNING.radius);
    const jitter = rng.range(-TUNING.angleJitter, TUNING.angleJitter);
    const angle = turn + i * TAU * TUNING.turnStep + jitter;
    const z = f * length;
    let out = radius * (TUNING.offAxis + rng.range(0, TUNING.drift));
    const at = () => ({ x: out * cos(angle), y: out * sin(angle), z });
    while (ends.some((end) => distanceToSegment(start, end, at()) < radius * TUNING.offAxis)) {
      out += TUNING.pushStep;
    }
    return { ...at(), radius, ...lookOf(rng, region), seed: rng.u32() };
  });
}

export function makeBackdrop(
  rng: Rng,
  from: MapNode,
  targets: readonly MapNode[],
  destinations: readonly LegDestination[],
  landmarks: readonly Landmark[],
  length: number,
): CruiseBackdrop {
  const to = targets[0]!;
  const palettesTo = REGION_COURSE[to.region].palettes;
  return {
    regionFrom: from.region,
    regionTo: to.region,
    radiusLyFrom: from.radiusLy,
    radiusLyTo: to.radiusLy,
    lateralFrom: from.lateral,
    lateralTo: targets.reduce((sum, node) => sum + node.lateral, 0) / targets.length,
    paletteFrom: REGION_COURSE[from.region].palettes[0],
    // A leg inside one region still changes colour along the way.
    paletteTo: palettesTo[from.region === to.region ? 1 : 0],
    starDensity: REGION_COURSE[to.region].starDensity,
    nebulae: placeNebulae(rng, destinations, landmarks, length, from.region, to.region),
    seed: rng.u32(),
  };
}
