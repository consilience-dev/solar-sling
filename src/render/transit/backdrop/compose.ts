import type { BackdropSpec } from '@/contracts';
import { cos, sin, TAU } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import { describePlace, type Place, type StarSpot, starPlacer } from './places';

export { isYoungCluster, type SkySubject, skySubject } from './places';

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

/** Where everything goes in the painting. Pure data, derived from the seed alone. */
export interface Composition {
  place: Place;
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

export function composeBackdrop(spec: BackdropSpec): Composition {
  const place = describePlace(spec);
  const rng = makeRng(derive(spec.seed, 'backdrop', 'layout'));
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
  let lightAngle = bankAngle + TAU / 2 + rng.range(-0.5, 0.5);
  const cornerY = rng.range(0.18, 0.26);
  // A dark cloud is lit from the side it grows toward, so its head gets the rim.
  if (place.kind === 'darkCloud' && place.subject) {
    lightAngle = place.subject.angle + TAU / 2 + side * rng.range(0.4, 0.9);
  }
  return {
    place,
    offsets,
    spine: { dirX, dirY, offset: spineOffset, bend },
    knots,
    bank: {
      dirX: cos(bankAngle),
      dirY: sin(bankAngle),
      distance: rng.range(0.6, 0.72),
      amount: place.recipe.bank * (0.25 + 0.75 * Math.min(1, place.nebulaDensity * 1.8)),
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

/** Instanced stars with the value hierarchy of art bible rule 5. */
export function scatterStars(spec: BackdropSpec, layer: 'far' | 'near'): StarField {
  const rng = makeRng(derive(spec.seed, 'backdrop', 'stars', layer));
  const place = describePlace(spec);
  const placer = starPlacer(place, spec.seed, layer, EXTENT.x);
  const brightShare = place.recipe.bright ?? TUNING.brightShare;
  const range = layer === 'far' ? TUNING.farStars : TUNING.nearStars;
  const density = Math.min(Math.max(place.starDensity, 0), 1);
  const field = Math.round(range.min + (range.max - range.min) * density * Math.sqrt(density));
  const count = field + (placer?.extra ?? 0);
  const scale = layer === 'far' ? 1 : TUNING.nearScale;
  const star = new Float32Array(count * 4);
  const light = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const even = {
      x: (rng.float() - 0.5) * EXTENT.x,
      y: (rng.float() - 0.5) * EXTENT.y,
      member: false,
    };
    const {
      x,
      y,
      member,
      light: fade = 1,
    }: StarSpot = placer?.place(even, i < field ? null : i - field) ?? even;
    const rank = member && placer ? placer.memberRank(i - field) : (i + 0.5) / field;
    const memberScale = member && placer ? placer.memberScale(i - field) : 1;
    const kind =
      rank < brightShare ? 'bright' : rank < brightShare + TUNING.mediumShare ? 'medium' : 'dim';
    // Bright stars differ most, so the glints do not look stamped.
    const vary = kind === 'bright' ? 0.5 + 1.3 * rng.float() ** 2 : rng.range(0.65, 1.35);
    const radius = TUNING.coreRadius[kind] * scale * (0.6 + 0.4 * vary) * memberScale;
    const glint = kind === 'bright' ? rng.range(0.45, 1) : 0;
    star.set([x, y, radius, glint], i * 4);
    // Toward the galactic centre the crowd is old and warm.
    const mean = placer?.tint(member) ?? 0.62 - 0.32 * density;
    const t = Math.min(1, Math.max(0, rng.normal(mean, member ? 0.16 : 0.3)));
    const tint = starTint(t);
    const power = TUNING.light[kind] * vary * memberScale * fade;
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
