import type { ArchetypeId, MapNode, RegionId } from '@/contracts/galaxy';
import type { BackdropSpec, PaletteId } from '@/contracts/system';
import { derive, lerp, makeRng } from '@/core';
import { type Range, TABLES } from './tables';

// PlaceKind, SkyPlace and BackdropSpec.kind are accepted for the contracts (CCR SKY-1). Use those once they land.
const KINDS = [
  'nebula',
  'open',
  'cluster',
  'halo',
  'remnant',
  'plane',
  'darkCloud',
  'bulge',
] as const;
export type PlaceKind = (typeof KINDS)[number];

/** What the sky of a system shows. The painted 2D sky and the 3D flight sky draw the same one. */
export interface SkyPlace {
  kind: PlaceKind;
  seed: number;
  palette: PaletteId;
  accent: PaletteId | null;
}

type Shares = Partial<Record<PlaceKind, number>>;

const SKY = {
  /** Chance that a nebula shows each of its region's own extras, such as the core's glow. */
  regionExtraChance: 0.55,
  /** The small far spiral is rare in a nebula, so that a sky with a whole spiral stays an event. */
  farSpiralChance: 0.1,
  /**
   * How often each kind shows, by region. Shares, not percentages. Clusters and remnants also come from
   * systems of that type (below), so their shares here are small.
   */
  byRegion: {
    localArm: { nebula: 28, open: 28, cluster: 6, halo: 14, remnant: 3, plane: 11, darkCloud: 7 },
    sagittariusArm: {
      nebula: 36,
      open: 14,
      cluster: 5,
      halo: 8,
      remnant: 5,
      plane: 16,
      darkCloud: 14,
    },
    scutumArm: { nebula: 34, open: 13, cluster: 5, halo: 8, remnant: 5, plane: 17, darkCloud: 16 },
    normaArm: { nebula: 32, open: 10, cluster: 5, halo: 6, remnant: 6, plane: 20, darkCloud: 18 },
    bulge: { nebula: 22, cluster: 10, remnant: 5, plane: 13, darkCloud: 14, bulge: 34 },
    cmz: { nebula: 34, cluster: 5, remnant: 7, darkCloud: 24, bulge: 28 },
    nuclearCluster: { nebula: 40, cluster: 10, darkCloud: 12, bulge: 38 },
    sgrA: { nebula: 1 },
  } as Record<RegionId, Shares>,
  /** Systems that say something about where they are: with this chance the kind is one of `kinds`. */
  byArchetype: {
    supernovaRemnant: { chance: 1, kinds: ['remnant'] },
    pulsar: { chance: 0.25, kinds: ['remnant'] },
    cluster: { chance: 1, kinds: ['cluster'] },
    protoDisk: { chance: 0.7, kinds: ['nebula'] },
    blueGiant: { chance: 0.7, kinds: ['nebula'] },
    sgrA: { chance: 1, kinds: ['nebula'] },
  } as Partial<Record<ArchetypeId, { chance: number; kinds: PlaceKind[] }>>,
  /** The main colour of systems that keep one in every region. */
  palettes: {
    supernovaRemnant: 'emerald',
    pulsar: 'violet',
    blackHole: 'abyss',
    xrayBinary: 'rose',
    binaryBlackHole: 'abyss',
    sgrA: 'abyss',
  } as Partial<Record<ArchetypeId, PaletteId>>,
};

/** Sky facts of a node: all that the place may depend on. */
export type SkyNode = Pick<MapNode, 'seed' | 'region' | 'archetype' | 'layer'>;

/**
 * The place a system sits in. It depends on the map node alone, never on which layout the generator
 * settled on, so a system has the same sky in the stage, in the flight there and on a return visit.
 */
export function skyPlaceFor(node: SkyNode): SkyPlace {
  const rng = makeRng(derive(node.seed, 'sky'));
  const t = TABLES.backdrop;
  const r = t.regions[node.region];
  const fixed = SKY.palettes[node.archetype];
  let palette = fixed ?? r.main;
  let accent = rng.chance(t.altAccentChance) ? r.alt : r.accent;
  if (rng.chance(t.swapChance) && !fixed) [palette, accent] = [accent, palette];
  if (accent === palette) accent = r.main === palette ? r.alt : r.main;
  return { kind: kindFor(node), seed: rng.u32(), palette, accent };
}

function kindFor({ seed, region, archetype, layer }: SkyNode): PlaceKind {
  // A run opens on the richest kind of sky.
  if (layer === 0) return 'nebula';
  const rng = makeRng(derive(seed, 'sky', 'kind'));
  const own = SKY.byArchetype[archetype];
  if (own && rng.chance(own.chance)) return rng.pick(own.kinds);
  const shares = SKY.byRegion[region];
  return KINDS[rng.weighted(KINDS.map((kind) => shares[kind] ?? 0))]!;
}

/** The backdrop of a node's stage: its place, plus how thick the clouds and stars are. */
export function backdropFor(node: SkyNode): BackdropSpec & { kind: PlaceKind } {
  const t = TABLES.backdrop;
  const place = skyPlaceFor(node);
  const rng = makeRng(derive(place.seed, 'density'));
  const depth = TABLES.regionOrder.indexOf(node.region) / (TABLES.regionOrder.length - 1);
  // Always the same extra would make the nebulae of a region look alike. None of them is a shell:
  // a ring in the sky means that a star blew up here.
  const features = t.regions[node.region].features.filter(() => rng.chance(SKY.regionExtraChance));
  const farSpiral = rng.chance(SKY.farSpiralChance);
  for (const extra of t.extras)
    if (rng.chance(t.extraChance) && !features.includes(extra)) features.push(extra);
  const plain = features.filter((f) => f !== 'distantCluster');
  return {
    ...place,
    nebulaDensity: rng.range(...(t.nebulaDensity as Range)),
    starDensity: lerp(...(t.starDensity as Range), depth),
    features: farSpiral ? [...plain, 'distantCluster'] : plain,
  };
}
