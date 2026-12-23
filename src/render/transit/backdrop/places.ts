import type { BackdropSpec, PlaceKind } from '@/contracts';
import { cos, sin, TAU } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';

type Range = readonly [number, number];

/** How much of each ingredient of the painter a kind of place uses. */
interface Recipe {
  /** The bent river of cloud, 0..1. */
  river: number;
  /** Loose patches of cloud, 0..1. */
  patches: number;
  /** Added to the cloud height: below 0 thins everything out. */
  bias: number;
  /** 0 = glowing gas, 1 = dust that blocks the light behind it. */
  dark: number;
  /** Hot knots inside the cloud. */
  heat: number;
  /** The foreground bank in a lower corner. */
  bank: number;
  /** Ranges that replace the spec's densities. null keeps the spec's own. */
  nebula: Range | null;
  stars: Range | null;
  /** Share of bright stars with glints. null keeps the default. */
  bright: number | null;
  /** Small spirals far away, 0..3. */
  farGalaxies: number;
}

const RECIPES: Record<PlaceKind, Recipe> = {
  nebula: {
    river: 1,
    patches: 1,
    bias: 0,
    dark: 0,
    heat: 1,
    bank: 1,
    nebula: null,
    stars: null,
    bright: null,
    farGalaxies: 0,
  },
  open: {
    river: 0,
    patches: 0.25,
    bias: -0.3,
    dark: 0,
    heat: 0,
    bank: 0,
    nebula: [0.05, 0.2],
    stars: [0.1, 0.24],
    bright: 0.05,
    farGalaxies: 3,
  },
  plane: {
    river: 1,
    patches: 0.2,
    bias: -0.04,
    dark: 1,
    heat: 0,
    bank: 0,
    nebula: [0.2, 0.4],
    stars: [0.3, 0.45],
    bright: 0.007,
    farGalaxies: 0,
  },
  cluster: {
    river: 0.35,
    patches: 0.5,
    bias: -0.2,
    dark: 0,
    heat: 0,
    bank: 0,
    nebula: [0.1, 0.3],
    stars: [0.2, 0.4],
    bright: null,
    farGalaxies: 1,
  },
  halo: {
    river: 0,
    patches: 0.15,
    bias: -0.34,
    dark: 0,
    heat: 0,
    bank: 0,
    nebula: [0.05, 0.15],
    stars: [0.05, 0.14],
    bright: 0.05,
    farGalaxies: 2,
  },
  bulge: {
    river: 1,
    patches: 0,
    bias: -0.06,
    dark: 1,
    heat: 0,
    bank: 0,
    nebula: [0.3, 0.45],
    stars: [0.45, 0.6],
    bright: 0.008,
    farGalaxies: 0,
  },
  darkCloud: {
    river: 1,
    patches: 0,
    bias: -0.02,
    dark: 1,
    heat: 0,
    bank: 0,
    nebula: [0.2, 0.35],
    stars: [0.25, 0.4],
    bright: 0.006,
    farGalaxies: 0,
  },
  remnant: {
    river: 0.25,
    patches: 0.4,
    bias: -0.2,
    dark: 0,
    heat: 0,
    bank: 0,
    nebula: [0.15, 0.3],
    stars: [0.25, 0.45],
    bright: null,
    farGalaxies: 0,
  },
};

/** Order matches the constants in place.glsl. */
export const PLACE_KINDS = Object.keys(RECIPES) as PlaceKind[];

/** Where the subject of the picture sits, in backdrop units (origin at the centre, +y up). */
export interface SkySubject {
  x: number;
  y: number;
  radius: number;
  /** Tilt of a disc, slant of a band, or the direction a dark cloud grows from. */
  angle: number;
  /** How much a round thing is flattened across `angle`, 1 = round. 0 for a dark cloud that floats free. */
  squash: number;
}

/** Dark clouds: how many float free, how far a rooted one reaches past the middle, and head sizes. */
const DARK = {
  floating: 0.3,
  past: [0, 0.16] as Range,
  head: [0.12, 0.19] as Range,
  globule: [0.155, 0.2] as Range,
};

/** The subject of a sky, or null for kinds without a single one. Also used by the flight sky. */
export function skySubject(kind: PlaceKind, seed: number): SkySubject | null {
  const rng = makeRng(derive(seed, 'backdrop', 'subject', kind));
  const side = rng.chance(0.5) ? 1 : -1;
  switch (kind) {
    case 'nebula':
    case 'open':
      return null;
    case 'plane':
      return {
        x: 0,
        y: rng.range(-0.16, 0.16),
        radius: rng.range(0.16, 0.22),
        angle: side * rng.range(0.08, 0.5),
        squash: 1,
      };
    case 'cluster':
      return {
        x: side * rng.range(0.3, 0.6),
        y: rng.range(-0.2, 0.25),
        // Mostly far and small, now and then one that fills a third of the height.
        radius: 0.024 + 0.081 * rng.float() ** 1.7,
        angle: 0,
        squash: 1,
      };
    case 'halo':
      return {
        x: side * rng.range(0.05, 0.35),
        y: rng.range(-0.12, 0.14),
        radius: rng.range(0.46, 0.66),
        angle: rng.range(-0.7, 0.7),
        squash: rng.range(1.5, 3.4),
      };
    case 'bulge':
      return {
        x: side * rng.range(0.05, 0.7),
        y: rng.range(-0.32, 0.32),
        radius: rng.range(0.55, 1.05),
        angle: rng.range(-0.6, 0.6),
        squash: rng.range(1.3, 1.8),
      };
    case 'darkCloud': {
      // It grows in from any edge and its head reaches past the middle, or it floats free.
      const floating = rng.chance(DARK.floating);
      const angle = rng.range(0, TAU);
      const past = floating ? 0 : rng.range(...DARK.past);
      return {
        x: side * rng.range(0.02, 0.28) - past * cos(angle),
        y: rng.range(-0.12, 0.12) - past * sin(angle),
        radius: rng.range(...(floating ? DARK.globule : DARK.head)),
        angle,
        // Not flattening here: 0 marks a cloud that floats free.
        squash: floating ? 0 : 1,
      };
    }
    case 'remnant':
      return {
        x: side * rng.range(0.05, 0.5),
        y: rng.range(-0.16, 0.16),
        radius: rng.range(0.28, 0.5),
        angle: rng.range(-1.5, 1.5),
        squash: rng.range(1.05, 1.45),
      };
  }
}

export interface FarGalaxy extends SkySubject {}

/** Everything about the picture that depends on the kind of place. */
export interface Place {
  /** Index into PLACE_KINDS, for the shaders. */
  index: number;
  kind: PlaceKind;
  recipe: Recipe;
  nebulaDensity: number;
  starDensity: number;
  /** Extras of a nebula sky. The other kinds have a subject of their own and take none. */
  features: BackdropSpec['features'];
  subject: SkySubject | null;
  /** 0..1, picks between looks of one kind, such as an old or a young cluster. */
  variant: number;
  /** Always three; a radius of 0 means absent. */
  farGalaxies: [FarGalaxy, FarGalaxy, FarGalaxy];
}

/** One near face-on, one edge-on, one tilted, dealt out by seed, so the smudges never look stamped. */
const FAR_SQUASH = [1.15, 4.5, 2.2] as const;
const FAR_RADIUS = [0.085, 0.045, 0.022] as const;
/** Each keeps to its own third of the width, so they never pile up. */
const FAR_COLUMN = 0.5;

export function describePlace(spec: BackdropSpec): Place {
  const kind = spec.kind ?? 'nebula';
  const recipe = RECIPES[kind];
  const rng = makeRng(derive(spec.seed, 'backdrop', 'place', kind));
  const subject = skySubject(kind, spec.seed);
  const column = rng.int(0, 2);
  const tilt = rng.int(0, 2);
  const galaxy = (i: 0 | 1 | 2): FarGalaxy => {
    const g = {
      x: FAR_COLUMN * (((i + column) % 3) - 1) + rng.range(-0.2, 0.2),
      y: rng.range(-0.4, 0.4),
      radius: FAR_RADIUS[i] * rng.range(0.7, 1.3),
      angle: rng.range(-1.5, 1.5),
      squash: FAR_SQUASH[(i + tilt) % 3]! * rng.range(0.87, 1.2),
    };
    const clear =
      !subject || (g.x - subject.x) ** 2 + (g.y - subject.y) ** 2 > (subject.radius + 0.2) ** 2;
    return i < recipe.farGalaxies && clear ? g : { ...g, radius: 0 };
  };
  return {
    index: PLACE_KINDS.indexOf(kind),
    kind,
    recipe,
    nebulaDensity: recipe.nebula ? rng.range(...recipe.nebula) : spec.nebulaDensity,
    starDensity: recipe.stars ? rng.range(...recipe.stars) : spec.starDensity,
    features: kind === 'nebula' ? spec.features : [],
    subject,
    variant: rng.float(),
    farGalaxies: [galaxy(0), galaxy(1), galaxy(2)],
  };
}

const STARS = {
  /** Share of its light a star keeps in the very heart of a cluster. */
  heart: 0.16,
  /** Extra stars that belong to the subject. */
  cluster: { far: 2600, near: 420, reach: 0.9, scale: 0.8 },
  /** A young cluster is a handful of brilliant stars in a loose crowd of small ones. */
  young: {
    /** The first two outshine the rest. */
    dominant: 2,
    dominantScale: 1.6,
    far: 520,
    near: 0,
    spread: 1.7,
    brilliant: 9,
    brilliantReach: 0.17,
    brilliantScale: 1.75,
    scale: 0.75,
  },
  /** Small globular clusters around a far spiral. */
  globulars: { count: 3, stars: 240, radius: [0.006, 0.012] as Range, reach: 0.06 },
  plane: { share: 0.75, spread: 0.17 },
  bulge: { share: 0.6, spread: [0.5, 0.34] as Range },
} as const;

/** A cluster is young and blue above this `variant`, old and golden below. place.glsl has the same. */
export const YOUNG_CLUSTER = 0.55;

export interface StarSpot {
  x: number;
  y: number;
  /** True for a star that belongs to the subject, not to the field. */
  member: boolean;
  /** Scales its light, 1 when absent. */
  light?: number;
}

export interface StarPlacer {
  /** Stars added on top of the field. They come after the field's own. */
  extra: number;
  /** Moves field star `i` from its even spot, or places member star `i - fieldCount`. */
  place(spot: StarSpot, member: number | null): StarSpot;
  /** Mean of the star tint, 0 orange to 1 blue, or null for the default. */
  tint(member: boolean): number | null;
  /** Rank 0..1 of member star `i`: low ranks are the bright ones. */
  memberRank(i: number): number;
  /** Scales size and light of member star `i`. */
  memberScale(i: number): number;
}

/** Where stars gather in this kind of place. Returns null when they are spread evenly. */
export function starPlacer(
  place: Place,
  seed: number,
  layer: 'far' | 'near',
  extentX: number,
): StarPlacer | null {
  const { kind, subject } = place;
  if (!subject || kind === 'darkCloud' || kind === 'remnant') return null;
  const rng = makeRng(derive(seed, 'backdrop', 'gather', layer));

  /** Projected Plummer sphere: a dense heart with a long thin skirt. */
  const plummer = (x: number, y: number, core: number, reach: number): StarSpot => {
    const u = Math.max(rng.float(), 1e-4);
    const r = Math.min(core / Math.sqrt(u ** (-2 / 3) - 1 + 1e-6), reach);
    const a = rng.float() * TAU;
    // Dimmer toward the heart, or a ship in front of it drowns.
    const light = STARS.heart + (1 - STARS.heart) * Math.min(1, (r / (1.5 * core)) ** 2);
    return { x: x + r * cos(a), y: y + r * sin(a), member: true, light };
  };

  if (kind === 'cluster') {
    if (place.variant > YOUNG_CLUSTER) {
      const y = STARS.young;
      const lead = layer === 'far' ? y.brilliant : 0;
      return {
        extra: y[layer],
        place: (spot, member) => {
          if (member === null) return spot;
          if (member >= lead)
            return plummer(subject.x, subject.y, subject.radius * y.spread, STARS.cluster.reach);
          // Golden-angle steps keep the brilliant ones apart without a pattern.
          const a = place.variant * 40 + member * 2.4 + rng.range(-1.1, 1.1);
          const r = y.brilliantReach * Math.sqrt((member + rng.float()) / lead);
          return { x: subject.x + r * cos(a), y: subject.y + 0.8 * r * sin(a), member: true };
        },
        tint: (member) => (member ? 0.92 : null),
        memberRank: (i) => (i < lead ? 0 : 0.03 + rng.float()),
        memberScale: (i) => {
          if (i >= lead) return y.scale;
          return i < y.dominant ? y.dominantScale : y.brilliantScale * rng.range(0.35, 0.7);
        },
      };
    }
    return {
      extra: STARS.cluster[layer],
      place: (spot, member) =>
        member === null ? spot : plummer(subject.x, subject.y, subject.radius, STARS.cluster.reach),
      // From amber to pale gold.
      tint: (member) => (member ? 0.14 + 0.5 * place.variant : null),
      memberRank: () => 0.004 + rng.float() * 1.6,
      memberScale: () => STARS.cluster.scale * Math.min(1.15, 0.45 + 9 * subject.radius),
    };
  }
  if (kind === 'halo') {
    const g = STARS.globulars;
    const globs = Array.from({ length: g.count }, () => ({
      x: rng.range(-0.8, 0.8),
      y: rng.range(-0.42, 0.42),
      core: rng.range(...g.radius),
    }));
    return {
      extra: layer === 'far' ? g.stars : 0,
      place: (spot, member) => {
        if (member === null) return spot;
        const glob = globs[member % g.count]!;
        return plummer(glob.x, glob.y, glob.core, g.reach);
      },
      tint: (member) => (member ? 0.24 : null),
      memberRank: () => 0.004 + rng.float() * 4,
      memberScale: () => 0.55,
    };
  }
  const c = cos(subject.angle);
  const s = sin(subject.angle);
  const crowd = kind === 'bulge' ? STARS.bulge : STARS.plane;
  return {
    extra: 0,
    place: (spot) => {
      if (!rng.chance(crowd.share)) return spot;
      if (kind === 'bulge') {
        const [wide, tall] = STARS.bulge.spread;
        const along = rng.normal(0, wide);
        const across = rng.normal(0, tall);
        return {
          x: subject.x + along * c - across * s,
          y: subject.y + along * s + across * c,
          member: false,
        };
      }
      const along = (rng.float() - 0.5) * extentX * 1.2;
      const across = subject.y + rng.normal(0, STARS.plane.spread);
      return { x: along * c - across * s, y: along * s + across * c, member: false };
    },
    tint: () => (kind === 'bulge' ? 0.22 : null),
    memberRank: () => 1,
    memberScale: () => 1,
  };
}

/** Whether the star cluster of this sky is young and blue, or old and golden. Also for the flight sky. */
export const isYoungCluster = (seed: number): boolean =>
  describePlace({
    kind: 'cluster',
    seed,
    palette: 'indigo',
    accent: null,
    nebulaDensity: 0,
    starDensity: 0,
    features: [],
  }).variant > YOUNG_CLUSTER;
