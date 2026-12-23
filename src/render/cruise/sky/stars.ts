import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  GLSL3,
  type IUniform,
  NoBlending,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { CruiseBackdrop, QualityTier, Rng } from '@/contracts';
import { makeRng } from '@/core/prng';
import type { RenderContext } from '../../core/types';
import { PIECE_KIND, type SkyPiece, skyPieces, starDensityAt } from './galaxy';
import frag from './glsl/stars.frag.glsl?raw';
import vert from './glsl/stars.vert.glsl?raw';

/** Stars in the buffer. How many are lit depends on the local density. */
export const STAR_COUNTS: Record<QualityTier, number> = {
  low: 20_000,
  medium: 45_000,
  high: 80_000,
  ultra: 120_000,
};

const TUNING = {
  /** Share of stars near enough to slide past. The rest only turn with the sky. */
  nearShare: 0.45,
  /** Far stars: share spread over the whole sky, along the galactic plane, and around the centre. */
  far: { everywhere: 0.34, plane: 0.44 },
  planeWidth: 0.1,
  /** Angle around the centre, rad, and how much flatter than wide the crowd is. */
  centreSpread: 0.42,
  centreFlatten: 0.5,
  /** Stars around the centre appear late, so the crowd ahead thickens leg by leg. */
  centreFrom: 0.15,
  /** Brightness: N(> F) falls as F to this power. */
  /** Share of all stars that belong to each globular cluster in the sky, and their brightness limit. */
  clusterShare: 0.006,
  clusterBrightest: 0.7,
  slope: 1.08,
  faintest: 0.04,
  brightest: 9,
  /** Density added so that even the emptiest leg has a sky. */
  floor: 0.3,
  /** Share of giants, which are cool and bright, among all stars and among the bright ones. */
  giants: 0.06,
  brightGiants: 0.3,
  /** Brightness from which a star is most likely hot. */
  brightFrom: 0.6,
  hotK: [8500, 27_000],
  warmK: [5200, 8200],
  dwarfK: [2900, 5400],
  giantK: [3200, 4700],
  warmShare: 0.28,
  brightHotShare: 0.5,
  referenceHeight: 1080,
} as const;

const CELLS = 12;
const DEFINES = {
  FAR_DISTANCE: '20000.0',
  CELLS: `${CELLS}.0`,
  CELL_SIZE: '220.0',
  NEAR_REFERENCE: '620.0',
  NEAR_MAX_GAIN: '10.0',
  NEAR_HIDE: 'vec2(12.0, 60.0)',
  DENSITY_FADE: '0.06',
  SIZE_MIN: '4.5',
  SIZE_GAIN: '11.0',
  SIZE_MAX: '58.0',
  /** Smallest sprite, pixels. Its core is then 1.2 px wide. */
  SIZE_FLOOR: '3.0',
  CORE_PX: '1.2',
  HALO: '0.06',
  GLINT: 'vec2(2.6, 7.0)',
  /** Doppler factor from which stars ahead are thinned out, and how fast. */
  CROWD_FROM: '1.4',
  CROWD_POWER: '1.5',
  /** Brightest a star can get, however fast the ship. */
  PEAK_CAP: '14.0',
  CUTOFF: '0.006',
};

export interface StarField {
  star: Float32Array;
  light: Float32Array;
}

function temperature(rng: Rng, flux: number): number {
  const t = TUNING;
  const bright = flux > t.brightFrom;
  if (rng.chance(bright ? t.brightGiants : t.giants)) return rng.range(...t.giantK);
  if (rng.chance(bright ? t.brightHotShare : 0.03))
    return t.hotK[0] * (t.hotK[1] / t.hotK[0]) ** rng.float();
  if (rng.chance(bright ? 1 : t.warmShare)) return rng.range(...t.warmK);
  return rng.range(...t.dwarfK);
}

/** Per-star data for the shader, in the layout stars.vert.glsl reads. */
export function makeStarField(
  count: number,
  seed: number,
  clusters: readonly SkyPiece[] = [],
): StarField {
  const rng = makeRng(seed).fork('sky-stars');
  const t = TUNING;
  const star = new Float32Array(count * 4);
  const light = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    let appears = rng.float();
    if (rng.chance(t.nearShare)) {
      star.set(
        [rng.int(0, CELLS - 1), rng.int(0, CELLS - 1), rng.int(0, CELLS - 1), rng.float()],
        i * 4,
      );
    } else {
      const kind = rng.float();
      let y: number;
      let angle = rng.range(-Math.PI, Math.PI);
      if (kind < t.far.everywhere) {
        y = rng.range(-1, 1);
      } else if (kind < t.far.everywhere + t.far.plane) {
        y = (rng.chance(0.5) ? 1 : -1) * -Math.log(1 - 0.999 * rng.float()) * t.planeWidth;
      } else {
        angle = rng.normal(0, t.centreSpread);
        y = rng.normal(0, t.centreSpread * t.centreFlatten);
        appears = t.centreFrom + (1 - t.centreFrom) * appears;
      }
      y = Math.min(1, Math.max(-1, y));
      const flat = Math.sqrt(1 - y * y);
      star.set([flat * Math.sin(angle), y, -flat * Math.cos(angle), -1], i * 4);
    }
    const flux = Math.min(t.brightest, t.faintest * (1 - rng.float()) ** (-1 / t.slope));
    light.set([temperature(rng, flux), flux, appears], i * 3);
  }
  // The first few far places are given to the globular clusters, whose stars show one by one.
  const members = Math.round(count * t.clusterShare);
  const at = new Vector3();
  clusters.forEach((cluster, c) => {
    for (let k = 0; k < members; k++) {
      const i = c * members + k;
      const spread = cluster.size * 0.9 * rng.float() ** 1.4;
      at.set(rng.normal(), rng.normal(), rng.normal())
        .projectOnPlane(cluster.direction)
        .normalize();
      at.multiplyScalar(spread).add(cluster.direction).normalize();
      star.set([at.x, at.y, at.z, -1], i * 4);
      const flux = Math.min(t.clusterBrightest, light[i * 3 + 1]!);
      light.set([temperature(rng, 0), flux, 0], i * 3);
    }
  });
  return { star, light };
}

/** Point stars: a far shell that follows the galaxy, and a near field that streams past. One draw call. */
export class SkyStars {
  readonly object: Points<BufferGeometry, ShaderMaterial>;
  private readonly pixelScale: IUniform<number> = { value: 1 };
  private readonly density: IUniform<number> = { value: 1 };

  constructor(
    private readonly ctx: RenderContext,
    private readonly backdrop: CruiseBackdrop,
  ) {
    const count = STAR_COUNTS[ctx.quality.tier];
    const { star, light } = makeStarField(
      count,
      backdrop.seed,
      skyPieces(backdrop.seed).filter((p) => p.kind === PIECE_KIND.cluster),
    );
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aStar', new Float32BufferAttribute(star, 4));
    geometry.setAttribute('aLight', new Float32BufferAttribute(light, 3));
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: ctx.glsl(vert),
      fragmentShader: frag,
      uniforms: { ...ctx.shared, uPixelScale: this.pixelScale, uDensity: this.density },
      defines: DEFINES,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.object = new Points(geometry, material);
    this.object.name = 'sky-stars';
    this.object.frustumCulled = false;
    this.object.renderOrder = -900;
  }

  update(progress: number): void {
    this.pixelScale.value = this.ctx.shared.uResolution.value.y / TUNING.referenceHeight;
    const local = starDensityAt(this.backdrop, progress);
    this.density.value =
      TUNING.floor + (1 + Number.parseFloat(DEFINES.DENSITY_FADE) - TUNING.floor) * local;
  }

  /** A variant of the shader that writes where star i appears into pixel i. For the accuracy check. */
  probe(count: number): Points<BufferGeometry, ShaderMaterial> {
    const { geometry, material } = this.object;
    const variant = material.clone();
    variant.uniforms = material.uniforms;
    variant.defines = { ...material.defines, PROBE: `${count}.0` };
    variant.blending = NoBlending;
    const points = new Points(geometry, variant);
    points.frustumCulled = false;
    return points;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
