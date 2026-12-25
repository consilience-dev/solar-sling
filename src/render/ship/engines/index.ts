import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  Mesh,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import boltsFrag from './glsl/bolts.frag.glsl?raw';
import boltsVert from './glsl/bolts.vert.glsl?raw';
import glowFrag from './glsl/glow.frag.glsl?raw';
import glowVert from './glsl/glow.vert.glsl?raw';
import mouthFrag from './glsl/mouth.frag.glsl?raw';
import mouthVert from './glsl/mouth.vert.glsl?raw';
import plumeFrag from './glsl/plume.frag.glsl?raw';
import plumeVert from './glsl/plume.vert.glsl?raw';
import shared from './glsl/shared.glsl?raw';
import { borrowGrain } from './grain';
import { type EngineStyle, FIRST_STYLE, STYLES, type StyleId } from './styles';

export * from './styles';

/** Everything that shines at the engines of a ship, whatever its hull: it only needs to know where they sit. */

type P3 = readonly [number, number, number];

/** The round mouth of an engine, open toward +z, in the ship's own size. */
export interface Mount {
  at: P3;
  r: number;
}
/** Two places that lightning leaps between, and how often beside others. */
export interface Leap {
  from: P3;
  to: P3;
  share: number;
}

const TUNING = {
  /** Lightning and sparks for each engine, and leaps for each pair of places. */
  many: { leap: 7, rim: 9, lick: 6, spark: 26, thread: 14 },
  /** The share of its beats that each shines in, how wild its way is, and half its width with its glow, in radii. */
  bolts: {
    leap: [0.14, 0.2, 0.2],
    rim: [0.2, 0.5, 0.15],
    lick: [0.17, 0.42, 0.14],
    spark: [0.55, 0, 0.055],
    /** Not lightning: always lit, by its first number. */
    thread: [1, 0, 0.1],
  },
  /** Straight pieces in each. */
  segments: 24,
  /** The least half width of a strip of light, as a share of its distance: about two and a half pixels with its glow. */
  least: 0.0028,
  /** How far the glare reaches, radii. */
  reach: 6,
  steps: 24,
  /** How fast the light follows the thrust, and how fast a boost dies away, 1/s. */
  follow: 9,
  calm: 1.9,
  /** The flicker of all of it: how deep, and how fast, 1/s. */
  flicker: { deep: 0.34, fast: 23, slow: 6.1 },
  /** What falls on the hull and on what is near. */
  light: { power: 0.5, push: 0.9, surge: 2.4, reach: 2.6, behind: 0.16 },
  /** Drawn after the ship's glass. */
  order: 6,
};

const KINDS = ['leap', 'rim', 'lick', 'spark', 'thread'] as const;
const glsl = (x: number) => x.toFixed(5);

/** Chance from a number, the same at every flight. */
const chance = (x: number) => {
  const s = Math.sin(x * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** One shape, drawn once for each of the rows of numbers. */
function instanced(
  shape: BufferGeometry,
  rows: Record<string, readonly (readonly number[])[]>,
): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.index = shape.index;
  g.setAttribute('position', shape.getAttribute('position'));
  for (const [name, values] of Object.entries(rows)) {
    g.setAttribute(
      name,
      new InstancedBufferAttribute(new Float32Array(values.flat()), values[0]?.length ?? 1),
    );
    g.instanceCount = values.length;
  }
  return g;
}

/** A strip from 0 to 1 whose sides are at -1 and 1. */
function strip(segments: number): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= segments; i++) {
    position.push(i / segments, -1, 0, i / segments, 1, 0);
    const k = 2 * i;
    if (i < segments) index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  return g.setIndex(index);
}

/** What the parts of the engines and their trail have in common. */
export type EngineUniforms = Record<'uTime' | 'uPush' | 'uSurge' | 'uFlare', IUniform<number>> &
  Record<'uHot' | 'uNear' | 'uFar', IUniform<Color>> & {
    uGrain: IUniform<unknown>;
  };

export class Engines {
  readonly object = new Group();
  readonly uniforms: EngineUniforms = {
    ...{ uTime: { value: 0 }, uPush: { value: 1 }, uSurge: { value: 0 }, uFlare: { value: 1 } },
    ...{
      uHot: { value: new Color() },
      uNear: { value: new Color() },
      uFar: { value: new Color() },
    },
    uGrain: { value: borrowGrain() },
  };
  private readonly share = { value: [1, 1, 1, 1, 1] };
  private readonly size = { value: new Vector2() };
  private readonly plume: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly light: PointLight;
  /** A light has to be stronger where the ship is drawn larger than it was made. */
  private larger = 1;
  private look: EngineStyle = STYLES[FIRST_STYLE];

  constructor(
    readonly mounts: readonly Mount[],
    leaps: readonly Leap[] = [],
  ) {
    const { order, reach, segments, least, steps } = TUNING;
    this.object.name = 'engines';
    const discs = mounts.map(({ at: [x, y, z], r }, i) => {
      const g = new CircleGeometry(r * 0.98, 64);
      const p = g.getAttribute('position');
      const place = Array.from({ length: p.count }, (_, k) => [
        ...[p.getX(k) / (r * 0.98), p.getY(k) / (r * 0.98), 3.1 + 5.6 * i],
      ]).flat();
      g.setAttribute('aMount', new Float32BufferAttribute(place, 3));
      return g.translate(x, y, z - 0.12 * r);
    });
    const solid = new Mesh(
      mergeGeometries(discs),
      new ShaderMaterial({
        name: 'engine-mouth',
        glslVersion: GLSL3,
        vertexShader: shared + mouthVert,
        fragmentShader: shared + mouthFrag,
        uniforms: this.uniforms as never,
      }),
    );

    const from: number[][] = [];
    const to: number[][] = [];
    const how: number[][] = [];
    const put = (kind: number, a: P3, b: P3, r: number, share = 1) => {
      const name = KINDS[kind]!;
      const [often, wild, wide] = TUNING.bolts[name];
      for (let i = 0; i < TUNING.many[name]; i++) {
        from.push([...a, kind]);
        to.push([...b, from.length]);
        how.push([often! * share, wild!, wide! * r * (0.6 + 0.8 * chance(from.length))]);
      }
    };
    const usual = mounts.reduce((sum, { r }) => sum + r, 0) / Math.max(1, mounts.length);
    for (const leap of leaps) put(0, leap.from, leap.to, usual, leap.share);
    for (const { at, r } of mounts) for (const kind of [1, 2, 3, 4]) put(kind, at, [r, 0, 0], r);
    const bolts = this.glow(
      'engine-bolts',
      instanced(strip(segments), { aFrom: from, aTo: to, aHow: how }),
      [boltsVert, boltsFrag],
      { uShare: this.share, uSize: this.size },
      { SEGMENTS: segments, LEAST: glsl(least) },
    );

    // A boost throws back one ring for all of them.
    const middle = mounts.reduce(
      (sum, { at }) => sum.map((k, i) => k + at[i]! / mounts.length),
      [0, 0, 0],
    );
    const glare = this.glow(
      'engine-glare',
      instanced(new PlaneGeometry(2, 2), {
        aAt: [...mounts.map((m) => [...m.at, m.r]), [...middle, usual]],
        aKind: [...mounts.map((_, i) => [0, i + 1]), [1, 0]],
      }),
      [glowVert, glowFrag],
      {},
      { REACH: glsl(reach) },
    );

    const box = new CylinderGeometry(1.04, 1.04, 1, 16).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.plume = this.glow(
      'engine-plume',
      instanced(box, { aAt: mounts.map((m) => [...m.at, m.r]) }),
      [plumeVert, plumeFrag],
      { uSize: this.size },
      { STEPS: steps, STYLE: 0 },
    ) as typeof this.plume;
    // The hull lies in front of the glare, the glare in front of the rest.
    [this.plume, bolts, glare].forEach((mesh, i) => {
      mesh.renderOrder = order + i;
    });

    const { light } = TUNING;
    this.light = new PointLight('#ffffff', light.power, light.reach, 2);
    this.light.position.set(middle[0]!, middle[1]!, middle[2]! + light.behind);
    this.object.add(solid, this.plume, bolts, glare, this.light);
    this.setStyle(FIRST_STYLE);
    this.update(0, 1, 0);
  }

  private glow(
    name: string,
    geometry: BufferGeometry,
    [vertex, fragment]: readonly [string, string],
    more: Record<string, IUniform>,
    defines: Record<string, unknown>,
  ): Mesh {
    const mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        ...{ name, glslVersion: GLSL3, defines },
        vertexShader: shared + vertex,
        fragmentShader: shared + fragment,
        uniforms: { ...(this.uniforms as unknown as Record<string, IUniform>), ...more },
        ...{ transparent: true, depthWrite: false, blending: AdditiveBlending },
        premultipliedAlpha: true,
        // A strip that faces the camera can show either side. The round box shows only its near one.
        side: name === 'engine-plume' ? FrontSide : DoubleSide,
      }),
    );
    mesh.name = name;
    mesh.frustumCulled = false;
    return mesh;
  }

  /** The ship is drawn so many times as large as it was made. */
  setScale(k: number): void {
    this.light.distance = TUNING.light.reach * k;
    this.larger = k * k;
  }

  get style(): EngineStyle {
    return this.look;
  }

  setStyle(id: StyleId): void {
    this.look = STYLES[id];
    const { hot, near, far, power, crackle, plume } = this.look;
    const { uHot, uNear, uFar } = this.uniforms;
    uHot.value.set(hot);
    uNear.value.set(near).multiplyScalar(power[0]);
    uFar.value.set(far).multiplyScalar(power[1]);
    this.share.value = [...crackle];
    this.light.color.set(near).lerp(uHot.value, 0.3);
    const { material } = this.plume;
    if (material.defines.STYLE !== plume) {
      material.defines.STYLE = plume;
      material.needsUpdate = true;
    }
    this.settle();
  }

  /** The ship was kicked forward: everything flares up at once. */
  boost(): void {
    this.uniforms.uSurge.value = 1;
  }

  /** `push` is 0 adrift and 1 under thrust. It is followed, not jumped to, unless no time has passed. */
  update(time: number, push: number, dt: number): void {
    const { uTime, uPush, uSurge, uFlare } = this.uniforms;
    const { follow, calm, flicker } = TUNING;
    uTime.value = time;
    uPush.value += (push - uPush.value) * (dt > 0 ? 1 - Math.exp(-follow * dt) : 0);
    uSurge.value *= Math.exp(-calm * dt);
    if (uSurge.value < 0.01) uSurge.value = 0;
    // A quick shiver on a slow breath. Between two beats it slides, so that it does not blink.
    const at = time * flicker.fast;
    const [i, f] = [Math.floor(at), at - Math.floor(at)];
    const quick = chance(i % 4096) * (1 - f) + chance((i + 1) % 4096) * f - 0.5;
    const slow = 0.25 * Math.sin(time * flicker.slow) * Math.sin(time * flicker.slow * 0.37);
    uFlare.value = 1 + flicker.deep * (1.4 * quick + slow);
    this.settle();
  }

  private settle(): void {
    const { uPush, uSurge, uFlare } = this.uniforms;
    const { wide, long } = this.look;
    const [adrift, thrust, boost] = long;
    this.size.value.set(
      wide,
      (adrift + (thrust - adrift) * uPush.value + boost * uSurge.value) *
        (0.97 + 0.03 * uFlare.value),
    );
    const { power, push, surge } = TUNING.light;
    this.light.intensity =
      (power + push * uPush.value + surge * uSurge.value) * uFlare.value * this.larger;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      (o.material as ShaderMaterial).dispose();
    });
  }
}
