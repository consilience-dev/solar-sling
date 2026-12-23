import type { Rng } from '@/contracts/core-api';
import type { CruiseBackdrop, LegDestination, NebulaSpec } from '@/contracts/cruise';
import type { MapNode } from '@/contracts/galaxy';
import { cos, sin, TAU } from '@/core/dmath';
import { distanceToLine, linesOf } from './lines';
import { REGION_COURSE } from './tables';

const TUNING = {
  minNebulae: 3,
  maxNebulae: 7,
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

/** Nebulae spread around the course, never across it. Consecutive ones land on different sides. */
export function placeNebulae(
  rng: Rng,
  destinations: readonly LegDestination[],
  length: number,
  from: MapNode['region'],
  to: MapNode['region'],
): NebulaSpec[] {
  const lines = linesOf(destinations);
  const count = rng.int(TUNING.minNebulae, TUNING.maxNebulae);
  const turn = rng.range(0, TAU);
  const [near, far] = TUNING.planes;
  return Array.from({ length: count }, (_, i) => {
    const f = near + ((far - near) * (i + rng.float())) / count;
    const region = REGION_COURSE[f < (near + far) / 2 ? from : to];
    const kinds = Object.keys(region.nebulae) as Array<NebulaSpec['kind']>;
    const kind = kinds[rng.weighted(kinds.map((k) => region.nebulae[k]!))]!;
    const radius = rng.range(...TUNING.radius);
    const jitter = rng.range(-TUNING.angleJitter, TUNING.angleJitter);
    const angle = turn + i * TAU * TUNING.turnStep + jitter;
    const z = f * length;
    let out = radius * (TUNING.offAxis + rng.range(0, TUNING.drift));
    const at = () => ({ x: out * cos(angle), y: out * sin(angle), z });
    while (lines.some((l) => distanceToLine(l, at(), length) < radius * TUNING.offAxis)) {
      out += TUNING.pushStep;
    }
    const palette = region.palettes[rng.chance(TUNING.accentShare) ? 1 : 0];
    return { ...at(), radius, kind, palette, seed: rng.u32() };
  });
}

export function makeBackdrop(
  rng: Rng,
  from: MapNode,
  targets: readonly MapNode[],
  destinations: readonly LegDestination[],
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
    nebulae: placeNebulae(rng, destinations, length, from.region, to.region),
    seed: rng.u32(),
  };
}
