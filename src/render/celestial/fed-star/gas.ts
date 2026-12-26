import {
  AddEquation,
  type BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  GLSL3,
  Group,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';
import { map } from '@/sim';
import type { RenderContext } from '../../core/types';
import { makeThreads } from '../hole/threads';
import fieldFrag from './glsl/field.frag.glsl?raw';
import gasFrag from './glsl/gas.frag.glsl?raw';
import vert from './glsl/turned.vert.glsl?raw';
import { type Step, turned } from './shape';

const TUNING = {
  segments: 256,
  /** Rings from the rim to the end, closer together at the rim, and half of those round the rim itself. */
  rings: 44,
  nose: 6,
  /** It is drawn thinner toward its far end, from this share of the way on, or that would be a wall. */
  end: 0.8,
  /** How blunt the rim is: it does not reach far into the bowl, where nothing is to be hit. */
  blunt: 0.3,
  /** Sheets of the thin gas that a ship can fly in, in thicknesses from the middle. The thick gas ends near 2.1. */
  tops: [2.8, 3.4, 4],
  /** Threads drift inward by a factor e in so many seconds, and are this fine: threads for each factor e of the radius. */
  drift: 170,
  threadRows: 256,
  pitch: [2.4, 8, 19, 44, 101, 233, 610, 1650],
  /** Colours of the gas at the rim, a little way out, and far out. Truly it is whiter than that by far. */
  colors: [new Color(1, 0.62, 0.22), new Color(1, 0.33, 0.05), new Color(0.55, 0.07, 0.1)],
  /** The thin gas over it, and what the star adds to all that faces it. */
  thin: new Color(0.85, 0.3, 0.34),
  starlight: new Color(0.5, 0.7, 1),
  /** The gas opens round a ship in it within so long, s. */
  opens: 0.15,
  dome: { steps: 32 },
  /**
   * Half as wide as this, degrees, and so far over the face, cu. Each cap is as bright as this for its light, and its
   * column so many times that. The column is drawn as high as it shines, for it says where the ship starts to be charged.
   */
  caps: { half: 2.4, above: 1.5, bright: 1.3, column: 1.6 },
  /** The light that a cap throws on the face, degrees: far toward its pole, and little toward the plane. */
  glow: { poleward: 15, planeward: 3 },
} as const;

type Kind = 'BODY' | 'TOP' | 'DOME' | 'CAPS' | 'GLOW';

/** From the rim out to the end, in even shares of the distance. */
const widths = ({ rim, outer }: map.Whirlpool): number[] =>
  Array.from({ length: TUNING.rings + 1 }, (_, i) => rim * (outer / rim) ** (i / TUNING.rings));

/** The thick gas: over the top from the end to the rim, round that, and back out below. `along` is ln r, counted on round the rim. */
export function bodyOf(w: map.Whirlpool): Step[] {
  const { nose, blunt } = TUNING;
  const deep = map.thickUpTo(w);
  const half = (wide: number): number => {
    const left = Math.min(1, (w.outer - wide) / (w.outer * (1 - TUNING.end)));
    return deep * map.thicknessOf(w, wide) * Math.sqrt(Math.max(0, left * (2 - left)));
  };
  const side = (sign: number): Step[] =>
    widths(w).map((wide): Step => [wide, sign * half(wide), Math.log(wide / w.rim), sign]);
  const round = half(w.rim);
  const front = Array.from({ length: 2 * nose - 1 }, (_, i): Step => {
    const angle = (Math.PI * (i + 1)) / (2 * nose);
    const high = Math.cos(angle);
    return [
      w.rim - blunt * round * Math.sin(angle),
      round * high,
      (-round * (1 - Math.abs(high))) / w.rim,
      high,
    ];
  });
  return [...side(1).toReversed(), ...front, ...side(-1)];
}

/** How far the threads have come in by then, as ln r. */
export const driftIn = (time: number): number => time / TUNING.drift;

/** Angle of a thread at the rim when the gas began. It drifts inward ever faster, so that each place turns at a steady rate. */
export const lapsOf = (w: map.Whirlpool): number =>
  (2 * Math.PI * TUNING.drift) / (1.5 * map.rimTurn(w));

/**
 * All that lies round a star that is fed and has a strong field: the whirlpool, whose thick middle stops a ship, the
 * thin gas over it, the curtains that lead from its rim to the star, and the two caps where they strike it.
 */
export class FedGas {
  readonly object = new Group();
  private readonly parts: Mesh<BufferGeometry, ShaderMaterial>[] = [];
  private readonly open = { value: 0 };
  private readonly clock = { value: 0 };
  private readonly drift = { value: new Float32Array(TUNING.pitch.length) };
  private readonly threads = makeThreads();

  constructor(
    ctx: RenderContext,
    readonly w: map.Whirlpool,
  ) {
    this.object.name = 'fed-gas';
    const { colors, thin, starlight, tops, dome, caps, glow, segments } = TUNING;
    const uniforms = {
      ...{ uThreads: { value: this.threads }, uDrift: this.drift, uLaps: { value: lapsOf(w) } },
      ...{ uClock: this.clock, uOpen: this.open, uSpin: { value: w.spin } },
      uEdges: { value: new Vector4(w.radius, w.caps.latitude, w.rim, w.outer) },
      uCaps: { value: caps.bright * Math.sqrt(w.caps.light) },
      ...{ uIn: { value: colors[0] }, uMid: { value: colors[1] }, uOut: { value: colors[2] } },
      ...{ uThin: { value: thin }, uStarlight: { value: starlight } },
    };
    const make = (
      kind: Kind,
      order: number,
      fragment: string,
      profiles: readonly (readonly Step[])[],
    ): void => {
      const material = new ShaderMaterial({
        ...{ name: `fed-star-${kind.toLowerCase()}`, glslVersion: GLSL3, side: DoubleSide },
        ...{ vertexShader: vert, fragmentShader: ctx.glsl(fragment), uniforms },
        defines: {
          [kind]: 1,
          OCTAVES: TUNING.pitch.length,
          COLUMN: caps.column.toFixed(2),
          PITCHES: TUNING.pitch.map((p) => p.toFixed(1)).join(', '),
        },
        ...(kind !== 'BODY' && {
          ...{ transparent: true, depthWrite: false },
          ...{ blending: CustomBlending, blendEquation: AddEquation },
          ...{ blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
        }),
      });
      const part = new Mesh(turned(profiles, segments), material);
      part.name = material.name;
      part.frustumCulled = false;
      part.renderOrder = order;
      this.parts.push(part);
      this.object.add(part);
    };
    make('BODY', 0, gasFrag, [bodyOf(w)]);
    const sheet = (up: number, layer: number): Step[] =>
      widths(w).map(
        (wide): Step => [wide, up * map.thicknessOf(w, wide), Math.log(wide / w.rim), layer],
      );
    const layers = tops.flatMap((up, i) => [sheet(up, i), sheet(-up, i + tops.length)]);
    make('TOP', 44, gasFrag, layers);
    // A line of the field: its distance from the middle goes with the square of the cosine of the latitude.
    const { latitude } = w.caps;
    const curtain = (sign: number): Step[] =>
      Array.from({ length: dome.steps + 1 }, (_, i): Step => {
        const share = i / dome.steps;
        const far = w.rim * Math.cos(latitude * share) ** 2;
        const angle = sign * latitude * share;
        return [far * Math.cos(angle), far * Math.sin(angle), share, sign];
      });
    make('DOME', 46, fieldFrag, [curtain(1), curtain(-1)]);
    const onFace = (sign: number, degrees: number, step: (degrees: number) => number): Step => {
      const angle = sign * (latitude + (degrees * Math.PI) / 180);
      const far = w.radius + caps.above;
      return [far * Math.cos(angle), far * Math.sin(angle), 0, step(degrees)];
    };
    const band = (sign: number): Step[] =>
      [-1, -0.5, 0, 0.5, 1].map((s) => onFace(sign, s * caps.half, () => s));
    const stream = (sign: number): Step[] =>
      [0, 0.25, 0.5, 1].map((share): Step => {
        const far = w.radius + Math.max(caps.above, w.caps.column * share);
        return [far * Math.cos(latitude), sign * far * Math.sin(latitude), 1, share];
      });
    make('CAPS', 49, fieldFrag, [band(1), band(-1), stream(1), stream(-1)]);
    const lit = (sign: number): Step[] =>
      Array.from({ length: 13 }, (_, i) => {
        const at = -glow.planeward + ((glow.planeward + glow.poleward) * i) / 12;
        return onFace(sign, at, (d) => d / (d < 0 ? glow.planeward : glow.poleward));
      });
    make('GLOW', 45, fieldFrag, [lit(1), lit(-1)]);
    this.object.position.set(w.x, w.y, -w.z);
    this.object.quaternion.setFromUnitVectors(
      new Vector3(0, 1, 0),
      new Vector3(w.normal[0], w.normal[1], -w.normal[2]),
    );
  }

  /** While the ship is in the thick gas, that opens round it, so that the pilot sees it and the way out. */
  update(isIn: boolean, dt: number, time: number): void {
    const step = dt / TUNING.opens;
    const { open, clock, drift } = this;
    open.value = Math.min(1, Math.max(0, open.value + (isIn ? step : -step)));
    clock.value = time;
    TUNING.pitch.forEach((pitch, i) => {
      drift.value[i] = (pitch * driftIn(time)) % TUNING.threadRows;
    });
  }

  dispose(): void {
    this.object.removeFromParent();
    this.threads.dispose();
    for (const { geometry, material } of this.parts) {
      geometry.dispose();
      material.dispose();
    }
  }
}
