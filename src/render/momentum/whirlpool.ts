import {
  AddEquation,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  Group,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';
import { map, type momentum } from '@/sim';
import type { LightInfo, RenderContext } from '../core/types';
import frag from './glsl/whirlpool.frag.glsl?raw';
import vert from './glsl/whirlpool.vert.glsl?raw';

/**
 * What lies round a star that is fed and has a strong field: the whirlpool, whose thick middle stops a ship, the thin
 * gas over it that a ship can fly in, the clear bowl inside its rim under a dome of curtains, and the two bright caps
 * where those strike the star. In the bowl faint marks show the plane where the star can hold a ship.
 */
const TUNING = {
  segments: 192,
  /** The thick gas opens round a ship in it within so long, s. */
  opens: 0.15,
  /** Rings from the rim to the end, closer together at the rim, and round the rim itself. */
  rings: 44,
  rim: 7,
  /** Sheets of thin gas on each side, in thicknesses from the middle. */
  tops: [3.1, 3.8],
  dome: { steps: 28 },
  /**
   * Half as wide as this, degrees, and so far over the face, cu. Over each stands a thin column of struck gas that is the first
   * to rise over the limb, drawn as high as it shines, so that it is seen where it starts to charge a ship. A cap is as bright
   * as this for its light, and its column so many times that.
   */
  caps: { half: 2.4, above: 1.5, bright: 1.3, column: 1.6 },
  /** Their light on the ship: up to so many times as strong as before, from so much light on, in units of the star's at its face. */
  shine: { color: new Color(0.8, 0.45, 1), most: 1.8, full: 2.5 },
  /** How far the hold reaches to either side of the plane, and how far inside the rim it ends, cu. */
  groove: { high: 20, inside: 38 },
  /** How fast the gas at the rim goes round, rad/s, and after how long the picture of it starts anew, s. */
  rate: 0.18,
  wind: 24,
} as const;

type Part = Mesh<BufferGeometry, ShaderMaterial>;
/** A place of a profile: how far from the axis, how high, and the two numbers that the shader reads. */
type Step = readonly [wide: number, high: number, along: number, layer: number];

/** Turns profiles round the axis. */
function turned(profiles: readonly (readonly Step[])[], segments: number): BufferGeometry {
  const [position, at, index]: [number[], number[], number[]] = [[], [], []];
  for (const profile of profiles) {
    const first = position.length / 3;
    for (const [wide, high, along, layer] of profile)
      for (let i = 0; i <= segments; i++) {
        const angle = (2 * Math.PI * i) / segments;
        position.push(wide * Math.cos(angle), high, wide * Math.sin(angle));
        at.push(along, layer);
      }
    for (let k = 0; k + 1 < profile.length; k++)
      for (let i = 0; i < segments; i++) {
        const a = first + k * (segments + 1) + i;
        const b = a + segments + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
  }
  const made = new BufferGeometry();
  made.setAttribute('position', new Float32BufferAttribute(position, 3));
  made.setAttribute('aAt', new Float32BufferAttribute(at, 2));
  made.setIndex(index);
  made.computeVertexNormals();
  return made;
}

/** From the rim out to the end, in even shares of the distance. */
const widths = ({ rim, outer }: map.Whirlpool): number[] =>
  Array.from({ length: TUNING.rings + 1 }, (_, i) => rim * (outer / rim) ** (i / TUNING.rings));

/** The thick gas: over the top from the end to the rim, round that, and back out below. */
function bodyOf(w: map.Whirlpool): Step[] {
  const deep = map.thickUpTo(w);
  const half = (wide: number): number => deep * map.thicknessOf(w, wide);
  const side = (sign: number): Step[] =>
    widths(w).map((wide): Step => [wide, sign * half(wide), 0, 0]);
  const round = half(w.rim);
  const nose = Array.from({ length: TUNING.rim }, (_, i): Step => {
    const angle = (Math.PI * (i + 1)) / (TUNING.rim + 1);
    // Blunt: it does not reach far into the bowl, where nothing is to be hit.
    return [w.rim - 0.3 * round * Math.sin(angle), round * Math.cos(angle), 0, 0];
  });
  return [...side(1).toReversed(), ...nose, ...side(-1)];
}

/** Where the caps of a fed star shine on the ship, the light on it is stronger and turns to their colour. */
export function shineOfCaps(light: LightInfo, caps: number): void {
  const { color, most, full } = TUNING.shine;
  const share = Math.min(1, caps / full);
  light.color = light.color.clone().lerp(color, 0.8 * share);
  light.intensity *= 1 + (most - 1) * share;
}

export class WhirlpoolView {
  readonly object = new Group();
  private readonly parts: Part[] = [];
  private readonly open = { value: 0 };

  constructor(ctx: RenderContext, { whirlpool: w }: momentum.FlightLeg) {
    this.object.name = 'whirlpool';
    if (!w) return;
    const { groove, segments, dome, tops, rate, wind } = TUNING;
    const end = w.rim - groove.inside;
    const edges = { value: new Vector4(w.radius, end, w.rim, w.outer) };
    const rise = { value: w.radius + map.capsRiseAt(w) };
    const caps = { value: TUNING.caps.bright * Math.sqrt(w.caps.light) };
    const make = (
      kind: 'BODY' | 'TOP' | 'DOME' | 'CAPS' | 'GROOVE',
      order: number,
      profiles: readonly (readonly Step[])[],
    ): void => {
      const isBody = kind === 'BODY';
      const material = new ShaderMaterial({
        ...{ name: `whirlpool-${kind.toLowerCase()}`, glslVersion: GLSL3 },
        ...{ vertexShader: vert, fragmentShader: ctx.glsl(frag), side: DoubleSide },
        defines: {
          [kind]: 1,
          HIGH: groove.high.toFixed(1),
          RATE: rate.toFixed(4),
          WIND: wind.toFixed(1),
          COLUMN: TUNING.caps.column.toFixed(2),
        },
        uniforms: {
          uTime: ctx.shared.uTime,
          uEdges: edges,
          uOpen: this.open,
          uCaps: caps,
          uRise: rise,
        },
        ...(!isBody && {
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
    make('BODY', 0, [bodyOf(w)]);
    const sheet = (up: number, layer: number): Step[] =>
      widths(w).map((wide): Step => [wide, up * map.thicknessOf(w, wide), 0, layer]);
    make(
      'TOP',
      44,
      tops.flatMap((up, i) => [sheet(up, i), sheet(-up, i + tops.length)]),
    );
    // A line of the field: its distance from the middle goes with the square of the cosine of the latitude.
    const top = Math.acos(Math.sqrt(w.radius / w.rim));
    const curtain = (sign: number): Step[] =>
      Array.from({ length: dome.steps + 1 }, (_, i): Step => {
        const share = i / dome.steps;
        const far = w.rim * Math.cos(top * share) ** 2;
        const angle = sign * top * share;
        return [far * Math.cos(angle), far * Math.sin(angle), share, 0];
      });
    make('DOME', 46, [curtain(1), curtain(-1)]);
    const { half, above } = TUNING.caps;
    const middle = w.caps.latitude;
    const band = (sign: number): Step[] =>
      [-1, -0.5, 0, 0.5, 1].map((share): Step => {
        const angle = sign * (middle + (share * half * Math.PI) / 180);
        const far = w.radius + above;
        return [far * Math.cos(angle), far * Math.sin(angle), 0, share];
      });
    const stream = (sign: number): Step[] =>
      [0, 0.25, 0.5, 1].map((share): Step => {
        const far = w.radius + Math.max(above, w.caps.column * share);
        return [far * Math.cos(middle), sign * far * Math.sin(middle), 1, share];
      });
    make('CAPS', 49, [band(1), band(-1), stream(1), stream(-1)]);
    const plane = Array.from({ length: 13 }, (_, i): Step => {
      return [w.radius + ((end - w.radius) * i) / 12, 0, 0, 0];
    });
    const wall = [-groove.high, 0, groove.high].map((high): Step => [end, high, 0, 1]);
    make('GROOVE', 48, [plane, wall]);
    this.object.position.set(w.x, w.y, -w.z);
    this.object.quaternion.setFromUnitVectors(
      new Vector3(0, 1, 0),
      new Vector3(w.normal[0], w.normal[1], -w.normal[2]),
    );
  }

  /** While the ship is in the thick gas, that opens round it, so that the pilot sees it and the way out. */
  update(isIn: boolean, dt: number): void {
    const step = dt / TUNING.opens;
    const { open } = this;
    open.value = Math.min(1, Math.max(0, open.value + (isIn ? step : -step)));
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const { geometry, material } of this.parts) {
      geometry.dispose();
      material.dispose();
    }
  }
}
