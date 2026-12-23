import type { BackdropSpec } from '@/contracts';
import { cos, sin, TAU } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';

/**
 * Backdrop units: 1 = the height of the view at the reference zoom, origin at the stage centre.
 * The picture is EXTENT units large and the view never leaves it (see `viewWindow`).
 */
export const EXTENT = { x: 2.4, y: 1.5 } as const;

const TUNING = {
  farStars: { min: 260, max: 3400 },
  nearStars: { min: 50, max: 420 },
  /** Share of a layer's stars that are bright with glints, and that are medium. */
  brightShare: 0.02,
  mediumShare: 0.11,
  coreRadius: { dim: 0.0009, medium: 0.0016, bright: 0.0025 },
  light: { dim: 0.75, medium: 2.2, bright: 6 },
  nearScale: 1.25,
} as const;

/** STUDY: the kind of place the picture shows. 'nebula' is what the game paints today. */
export type PlaceKind =
  'nebula' | 'open' | 'plane' | 'cluster' | 'halo' | 'bulge' | 'darkCloud' | 'remnant';
export const KINDS: PlaceKind[] = [
  'nebula',
  'open',
  'plane',
  'cluster',
  'halo',
  'bulge',
  'darkCloud',
  'remnant',
];
export interface StudySpec extends BackdropSpec {
  kind?: PlaceKind;
}

/** Per kind: how much of each ingredient of the painter is used. */
const KIND = {
  //          river patches bias   dark heat bank  nebula        stars
  nebula: { river: 1, patches: 1, bias: 0, dark: 0, heat: 1, bank: 1, nebula: null, stars: null },
  open: {
    river: 0,
    patches: 0.25,
    bias: -0.3,
    dark: 0,
    heat: 0,
    bank: 0,
    nebula: [0.05, 0.2],
    stars: [0.08, 0.2],
  },
  plane: {
    river: 1,
    patches: 0.5,
    bias: -0.06,
    dark: 1,
    heat: 0.35,
    bank: 0,
    nebula: [0.2, 0.4],
    stars: [0.55, 0.8],
  },
  cluster: {
    river: 0.35,
    patches: 0.5,
    bias: -0.2,
    dark: 0,
    heat: 0,
    bank: 0.4,
    nebula: [0.1, 0.3],
    stars: [0.2, 0.4],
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
  },
  bulge: {
    river: 0.9,
    patches: 0.6,
    bias: -0.1,
    dark: 1,
    heat: 0.3,
    bank: 0.6,
    nebula: [0.25, 0.45],
    stars: [0.9, 1],
  },
  darkCloud: {
    river: 1,
    patches: 0.2,
    bias: -0.1,
    dark: 1,
    heat: 0,
    bank: 0.5,
    nebula: [0.12, 0.3],
    stars: [0.45, 0.7],
  },
  remnant: {
    river: 0.25,
    patches: 0.4,
    bias: -0.2,
    dark: 0,
    heat: 0,
    bank: 0.5,
    nebula: [0.15, 0.3],
    stars: [0.25, 0.45],
  },
} as const;

/** Where everything goes in the painting. Pure data, derived from the seed alone. */
export interface Composition {
  kind: number;
  nebula: number;
  stars: number;
  cloud: { river: number; patches: number; bias: number; dark: number; heat: number };
  /** The subject of the picture for kinds that have one: x, y, radius, angle. */
  hero: { x: number; y: number; radius: number; angle: number; squash: number; variant: number };
  /** Small far galaxies: x, y, radius, angle, squash. */
  far: Array<{ x: number; y: number; radius: number; angle: number; squash: number }>;
  offsets: [number, number, number, number, number, number, number, number];
  spine: { dirX: number; dirY: number; offset: number; bend: number };
  knots: Array<{ x: number; y: number; radius: number }>;
  bank: { dirX: number; dirY: number; distance: number; amount: number };
  light: { x: number; y: number };
  galaxy: { x: number; y: number; radius: number; angle: number };
  remnant: { x: number; y: number; radius: number };
  band: { dirX: number; dirY: number; offset: number };
  lane: { dirX: number; dirY: number; offset: number };
}

export function composeBackdrop(spec: StudySpec): Composition {
  const rng = makeRng(derive(spec.seed, 'backdrop', 'layout'));
  const kindName = spec.kind ?? 'nebula';
  const k = KIND[kindName];
  const krng = makeRng(derive(spec.seed, 'backdrop', 'kind', kindName));
  const nebula = k.nebula ? krng.range(k.nebula[0], k.nebula[1]) : spec.nebulaDensity;
  const stars = k.stars ? krng.range(k.stars[0], k.stars[1]) : spec.starDensity;
  const heroSide = krng.chance(0.5) ? 1 : -1;
  const hero = heroFor(kindName, krng, heroSide);
  const far: Composition['far'] = [];
  const farCount =
    kindName === 'open' ? 3 : kindName === 'halo' ? 2 : kindName === 'cluster' ? 1 : 0;
  for (let i = 0; i < 3; i++) {
    const g = {
      x: krng.range(-0.75, 0.75),
      y: krng.range(-0.38, 0.38),
      radius: krng.range(0.03, 0.075),
      angle: krng.range(-1.5, 1.5),
      squash: [1.5, 4.5, 2.4][i]! * krng.range(0.85, 1.2),
    };
    // Keep them off the subject.
    const dx = g.x - hero.x;
    const dy = g.y - hero.y;
    const clear = kindName === 'open' || dx * dx + dy * dy > (hero.radius + 0.2) ** 2;
    far.push(i < farCount && clear ? g : { ...g, radius: 0 });
  }
  const side = rng.chance(0.5) ? 1 : -1;
  const offset = () => rng.range(-60, 60);
  const offsets: Composition['offsets'] = [
    offset(),
    offset(),
    offset(),
    offset(),
    offset(),
    offset(),
    offset(),
    offset(),
  ];

  // The river of cloud runs diagonally, off centre, so open sky stays on one side.
  const tilt = side * rng.range(0.25, 0.95);
  const dirX = cos(tilt);
  const dirY = sin(tilt);
  const spineOffset = rng.range(-0.16, 0.16);
  const bend = rng.range(-0.45, 0.45);
  const onSpine = (along: number, drift: number) => {
    const across = spineOffset + bend * (along * along - 0.25) + drift;
    return { x: along * dirX - across * dirY, y: along * dirY + across * dirX };
  };
  const first = rng.range(-0.55, -0.2);
  const knots = [
    { ...onSpine(first, rng.range(-0.05, 0.05)), radius: rng.range(0.13, 0.2) },
    {
      ...onSpine(first + rng.range(0.5, 0.75), rng.range(-0.08, 0.08)),
      radius: rng.range(0.09, 0.15),
    },
    { ...onSpine(rng.range(0.75, 1.0), 0), radius: rng.range(0.1, 0.16) },
  ];

  // The dark foreground bank rises from a lower corner, opposite the light.
  const bankAngle = -TAU / 4 + side * rng.range(0.35, 0.85);
  const lightAngle = bankAngle + TAU / 2 + rng.range(-0.5, 0.5);
  const cornerY = rng.range(0.18, 0.26);
  const comp: Composition = {
    kind: KINDS.indexOf(kindName),
    nebula,
    stars,
    cloud: { river: k.river, patches: k.patches, bias: k.bias, dark: k.dark, heat: k.heat },
    hero,
    far,
    offsets,
    spine: { dirX, dirY, offset: spineOffset, bend },
    knots,
    bank: {
      dirX: cos(bankAngle),
      dirY: sin(bankAngle),
      distance: rng.range(0.6, 0.72),
      amount: k.bank * (0.25 + 0.75 * Math.min(1, nebula * 1.8)),
    },
    light: { x: 1.4 * cos(lightAngle), y: 1.4 * sin(lightAngle) },
    galaxy: {
      x: -side * rng.range(0.42, 0.6),
      y: cornerY,
      radius: rng.range(0.26, 0.33),
      angle: rng.range(-0.9, 0.9),
    },
    remnant: {
      x: side * rng.range(0.05, 0.3),
      y: rng.range(-0.08, 0.1),
      radius: rng.range(0.4, 0.52),
    },
    band: { dirX: cos(-tilt), dirY: sin(-tilt), offset: rng.range(-0.12, 0.12) },
    lane: { dirX: cos(tilt * 0.6), dirY: sin(tilt * 0.6), offset: rng.range(-0.18, 0.05) },
  };
  if (kindName === 'remnant') {
    comp.remnant = {
      x: heroSide * krng.range(0.05, 0.5),
      y: krng.range(-0.18, 0.18),
      radius: krng.range(0.26, 0.5),
    };
  }
  if (kindName === 'plane') {
    // The band of the galaxy crosses the frame at a gentle slant; its dust and its knots lie on it.
    const slant = krng.range(-0.45, 0.45);
    const b = { dirX: cos(slant), dirY: sin(slant), offset: krng.range(-0.14, 0.14) };
    comp.band = b;
    comp.spine = { dirX: b.dirX, dirY: b.dirY, offset: b.offset, bend: 0 };
    comp.knots = [-0.55, 0.1, 0.62].map((along) => {
      const a = along + krng.range(-0.12, 0.12);
      const across = b.offset + krng.range(-0.07, 0.07);
      return {
        x: a * b.dirX - across * b.dirY,
        y: a * b.dirY + across * b.dirX,
        radius: krng.range(0.035, 0.07),
      };
    });
  }
  return comp;
}

function heroFor(
  kind: PlaceKind,
  rng: ReturnType<typeof makeRng>,
  side: number,
): Composition['hero'] {
  switch (kind) {
    case 'halo':
      return {
        x: side * rng.range(0.05, 0.3),
        y: rng.range(-0.1, 0.12),
        radius: rng.range(0.5, 0.85),
        angle: rng.range(-0.6, 0.6),
        squash: rng.range(1.7, 3.4),
        variant: rng.float(),
      };
    case 'cluster':
      return {
        x: side * rng.range(0.15, 0.45),
        y: rng.range(-0.15, 0.2),
        radius: rng.range(0.045, 0.075),
        angle: 0,
        squash: 1,
        variant: rng.float(),
      };
    case 'bulge':
      return {
        x: side * rng.range(0.35, 0.8),
        y: rng.range(0.1, 0.45) * (rng.chance(0.7) ? 1 : -1),
        radius: rng.range(0.5, 0.7),
        angle: rng.range(-0.5, 0.5),
        squash: rng.range(1.2, 1.6),
        variant: rng.float(),
      };
    default:
      return { x: 0, y: 0, radius: 0, angle: 0, squash: 1, variant: rng.float() };
  }
}

/** Approximate star tint in linear light. t = 0 is orange (3000 K), 1 is blue-white (15000 K). */
function starTint(t: number): [number, number, number] {
  const stops = [
    [1, 0.5, 0.24],
    [1, 0.74, 0.5],
    [1, 0.93, 0.85],
    [0.72, 0.83, 1],
    [0.48, 0.65, 1],
  ] as const;
  const x = Math.min(Math.max(t, 0), 0.9999) * (stops.length - 1);
  const i = Math.floor(x);
  const a = stops[i]!;
  const b = stops[i + 1]!;
  const f = x - i;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export interface StarField {
  count: number;
  /** x, y, core radius, glint 0..1 */
  star: Float32Array;
  /** linear r, g, b, twinkle phase 0..1 */
  light: Float32Array;
}

/** Instanced stars with the value hierarchy of art bible rule 5. STUDY: placed by kind of place. */
export function scatterStars(spec: StudySpec, layer: 'far' | 'near'): StarField {
  const rng = makeRng(derive(spec.seed, 'backdrop', 'stars', layer));
  const c = composeBackdrop(spec);
  const kind = spec.kind ?? 'nebula';
  const range = layer === 'far' ? TUNING.farStars : TUNING.nearStars;
  const density = Math.min(Math.max(c.stars, 0), 1);
  const base = Math.round(range.min + (range.max - range.min) * density * Math.sqrt(density));
  const extra =
    kind === 'cluster'
      ? layer === 'far'
        ? 2600
        : 420
      : kind === 'halo'
        ? layer === 'far'
          ? 240
          : 0
        : 0;
  const count = base + extra;
  const scale = layer === 'far' ? 1 : TUNING.nearScale;
  const star = new Float32Array(count * 4);
  const light = new Float32Array(count * 4);
  const young = c.hero.variant > 0.55;
  // Halo: three tiny globular clusters, far away.
  const globs = [0, 1, 2].map(() => ({
    x: rng.range(-0.8, 0.8),
    y: rng.range(-0.42, 0.42),
    r: rng.range(0.006, 0.012),
  }));
  const brightShare = kind === 'open' || kind === 'halo' ? 0.06 : TUNING.brightShare;
  for (let i = 0; i < count; i++) {
    let x = (rng.float() - 0.5) * EXTENT.x;
    let y = (rng.float() - 0.5) * EXTENT.y;
    let member = false;
    if (i >= base) {
      if (kind === 'cluster') {
        // Plummer sphere, seen in projection.
        const u = Math.max(rng.float(), 1e-4);
        const r =
          Math.min(c.hero.radius / Math.sqrt(u ** (-2 / 3) - 1 + 1e-6), 0.9) * (young ? 1.9 : 1);
        const a = rng.float() * TAU;
        x = c.hero.x + r * cos(a);
        y = c.hero.y + r * sin(a);
        member = true;
      } else if (kind === 'halo') {
        const g = globs[i % 3]!;
        const u = Math.max(rng.float(), 1e-3);
        const r = Math.min(g.r / Math.sqrt(u ** (-2 / 3) - 1 + 1e-6), 0.06);
        const a = rng.float() * TAU;
        x = g.x + r * cos(a);
        y = g.y + r * sin(a);
        member = true;
      }
    } else if (kind === 'plane' && rng.chance(0.7)) {
      // Crowd toward the band, thinner on the dusty midline.
      const along = (rng.float() - 0.5) * 2.9;
      let across = rng.normal(0, 0.2);
      if (Math.abs(across) < 0.05 && rng.chance(0.6)) across = rng.normal(0, 0.24);
      x = along * c.band.dirX - (across + c.band.offset) * c.band.dirY;
      y = along * c.band.dirY + (across + c.band.offset) * c.band.dirX;
    } else if (kind === 'bulge' && rng.chance(0.55)) {
      x = c.hero.x + rng.normal(0, 0.55);
      y = c.hero.y + rng.normal(0, 0.4);
    }
    const rank = member
      ? rng.float() * (kind === 'halo' ? 4 : young ? 0.9 : 1.6) + 0.004
      : (i + 0.5) / base;
    const starKind =
      rank < brightShare ? 'bright' : rank < brightShare + TUNING.mediumShare ? 'medium' : 'dim';
    // Bright stars differ most, so the glints do not look stamped.
    const vary = starKind === 'bright' ? 0.5 + 1.3 * rng.float() ** 2 : rng.range(0.65, 1.35);
    const radius =
      TUNING.coreRadius[starKind] *
      scale *
      (0.6 + 0.4 * vary) *
      (member && kind === 'halo' ? 0.6 : 1);
    const glint = starKind === 'bright' ? rng.range(0.45, 1) : 0;
    star.set([x, y, radius, glint], i * 4);
    // Toward the galactic centre the crowd is old and warm.
    let mean = 0.62 - 0.32 * density;
    if (member) mean = kind === 'cluster' && young ? 0.86 : 0.24;
    if (kind === 'bulge') mean = 0.22;
    const t = Math.min(1, Math.max(0, rng.normal(mean, member ? 0.16 : 0.3)));
    const tint = starTint(t);
    const power = TUNING.light[starKind] * vary * (member && kind === 'halo' ? 0.5 : 1);
    light.set([tint[0] * power, tint[1] * power, tint[2] * power, rng.float()], i * 4);
  }
  return { count, star, light };
}

export interface ParallaxLayer {
  /** Backdrop units of shift per world unit of camera travel. */
  shift: number;
  /** 0 = ignores zoom, 1 = zooms like the gameplay plane. */
  zoom: number;
}

export const LAYERS = {
  sky: { shift: 0.0001, zoom: 0.1 },
  farStars: { shift: 0.00016, zoom: 0.14 },
  veil: { shift: 0.00024, zoom: 0.18 },
  nearStars: { shift: 0.00042, zoom: 0.28 },
} as const satisfies Record<string, ParallaxLayer>;

const VIEW = { referenceHeight: 600, minSpan: 0.6, maxSpan: 1.35, guard: 0.012 } as const;

/**
 * The part of the painting a layer shows. The span is limited so that the window stays inside the
 * painting for any camera position within `STAGE_RADIUS`, on any screen shape.
 */
export function viewWindow(
  layer: ParallaxLayer,
  camX: number,
  camY: number,
  viewHeight: number,
  aspect: number,
): { shiftX: number; shiftY: number; spanX: number; spanY: number } {
  const zoomed = (Math.max(viewHeight, 1) / VIEW.referenceHeight) ** layer.zoom;
  const reach = 2 * (STAGE_RADIUS * layer.shift + VIEW.guard);
  const fit = Math.min(EXTENT.y - reach, (EXTENT.x - reach) / aspect);
  const spanY = Math.min(Math.max(zoomed, VIEW.minSpan), VIEW.maxSpan, fit);
  return {
    shiftX: camX * layer.shift,
    shiftY: camY * layer.shift,
    spanX: spanY * aspect,
    spanY,
  };
}

/** Largest camera distance from the stage centre, in world units. */
export const STAGE_RADIUS = 800;
